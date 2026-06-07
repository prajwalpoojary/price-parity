# Search Flow Report — Single vs Multiple Hotel Check

## Bug Fix: `TypeError: Cannot set properties of null (setting 'innerHTML')`

### Root Cause
In `index.html`, line 595:
```javascript
resultsSection.innerHTML = '';
```
This wipes out the **entire** `#resultsSection` DOM node's children — including the `#resultsOutput` div.  
When `renderResults()` runs on line 880:
```javascript
const output = document.getElementById('resultsOutput');  // ← returns null!
output.innerHTML = `...`;                                 // ← TypeError
```
It tries to write to an element that no longer exists.

### Fix Applied
Replaced `resultsSection.innerHTML = ''` with:
```javascript
const outputEl = document.getElementById('resultsOutput');
if (outputEl) outputEl.innerHTML = '';
```
This clears only the results content while keeping the section structure intact.

---

## What Happens When User Hits "Initiate Check"

### Case A: Single Hotel Search

```
User → Clicks "Initiate Check"
  │
  ├── 1. Frontend reads: hotelName, entityUrl (optional), checkIn, checkOut
  │
  ├── 2. Validation:
  │     • At least one of hotelName or entityUrl is required
  │     • If entityUrl given, must contain `/travel/hotels/entity/`
  │
  ├── 3. Frontend sends POST /check
  │     Body: { hotelName, entityUrl, checkIn, checkOut }
  │
  ├── 4. Server (parity-google-only.js) receives request
  │     • Calls runParityCheck(hotel, checkIn, checkOut)
  │
  ├── 5. runParityCheck calls ScrapingDog API
  │     • scrapingdog-scraper.js builds URL:
  │       api.scrapingdog.com/google_hotels?query=<name>&check_in_date=...
  │       &adults=2&currency=INR&language=en&country=in
  │     • Makes a single HTTP fetch to ScrapingDog
  │     • Normalizes providers from prices[] + ads[]
  │
  ├── 6. comparer.analyzeParity() identifies:
  │     • Official (direct) price
  │     • Lowest OTA competitor price
  │     • Status: PARITY_OK / PARITY_BREACH / DIRECT_CHEAPER
  │
  ├── 7. Result saved to DB (audit_history table)
  │
  └── 8. JSON response sent back to frontend
        • renderResults(data) displays the result cards
```

**Key**: This is a **synchronous, blocking** request. The frontend waits for the full response.

---

### Case B: Multiple Hotel Search (Batch)

```
User → Clicks "Initiate Check"
  │
  ├── 1. Frontend reads: hotelList[] (from textarea), checkIn, checkOut
  │     • List must be "Confirmed" first (click "Confirm List")
  │     • Each line must contain a valid entity URL (format: URL | Name)
  │
  ├── 2. Frontend sends POST /api/jobs
  │     Body: { hotels: [{ name, entityUrl }], checkIn, checkOut }
  │
  ├── 3. Server creates a Job (UUID) in the database
  │     • Status: PENDING
  │     • Returns immediately with jobId
  │
  ├── 4. Background Queue (queue.js) picks up the job
  │     • Concurrency: 1 (one hotel at a time)
  │     • For each hotel:
  │         ├── Calls runParityCheck(hotel, checkIn, checkOut)
  │         ├── Saves result to DB
  │         ├── Updates job progress (completed/failed count)
  │         └── Sleeps 3–7 seconds (random jitter) before next hotel
  │
  ├── 5. Frontend polls GET /api/jobs/:id every 2 seconds
  │     • Updates progress bar (% complete, X/Y hotels)
  │     • Fetches new results via GET /api/jobs/:id/results
  │     • Renders results incrementally as they arrive
  │
  └── 6. When job.status === "COMPLETED", polling stops
```

**Key**: This is **asynchronous**. The server returns immediately, and the frontend polls for progress.

---

## Time Per Search

| Component | Single Search | Multiple Search (per hotel) |
|:---|:---|:---|
| **ScrapingDog API call** | ~2–5 seconds | ~2–5 seconds |
| **Server processing** (compare, DB write) | ~10–50ms | ~10–50ms |
| **Inter-hotel jitter delay** | N/A | 3–7 seconds (random) |
| **Frontend polling overhead** | N/A | 2 seconds per poll |
| **CAPTCHA cooldown** (if triggered) | N/A | 10–15 minutes |

### Estimated Total Times

| Scenario | Time |
|:---|:---|
| **1 hotel (single search)** | **~3–6 seconds** |
| **3 hotels (batch)** | **~15–30 seconds** (includes jitter delays) |
| **10 hotels (batch)** | **~50–100 seconds** |
| **50 hotels (batch)** | **~5–10 minutes** |

### Why Batch Is Slower Per Hotel
1. **Jitter delay**: 3–7 second random sleep between each hotel to avoid rate-limiting by Google/ScrapingDog
2. **Sequential processing**: Concurrency is set to 1 (one hotel at a time) for safety
3. **Polling latency**: Frontend checks for new results every 2 seconds, adding slight display delay

---

## Architecture Summary

```
┌─────────────┐     POST /check        ┌──────────────────┐
│  Frontend   │ ──────────────────────> │  Express Server  │
│ (index.html)│ <────── JSON ────────── │  (parity-google  │
│             │                         │    -only.js)      │
│             │     POST /api/jobs      │                  │
│             │ ──────────────────────> │  Creates Job     │
│             │ <── { jobId } ───────── │  Returns 201     │
│             │                         │                  │
│             │     GET /api/jobs/:id   │                  │
│             │ ────── (poll) ────────> │  Returns status  │
│             │ <────── JSON ────────── │                  │
└─────────────┘                         └────────┬─────────┘
                                                 │
                                        ┌────────▼─────────┐
                                        │   Queue (queue.js)│
                                        │  concurrency: 1   │
                                        │  jitter: 3-7s     │
                                        └────────┬─────────┘
                                                 │
                                        ┌────────▼─────────┐
                                        │  ScrapingDog API  │
                                        │  google_hotels    │
                                        │  country=in       │
                                        │  language=en      │
                                        └──────────────────┘
```
