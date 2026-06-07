# Phase 1 — Test Expectations

> All existing v1 functionality MUST continue to work. These tests cover both **regression** (what must not break) and **new functionality** (Phase 1 additions).

---

## Section A: Regression Tests (Existing Functionality Must Still Work)

### A1. Single Hotel — Direct `/check` Endpoint
| # | Test Case | Input | Expected Result |
|---|---|---|---|
| A1.1 | Single hotel parity breach | `POST /check` with valid hotel + dates | `status: "PARITY_BREACH"`, valid `officialPrice`, `lowestCompetitorPrice`, `providers[]` |
| A1.2 | Single hotel parity OK | Hotel where official ≤ all OTAs | `status: "PARITY_OK"` or `"DIRECT_CHEAPER"` |
| A1.3 | Hotel not found | Gibberish hotel name | `status: "HOTEL_NOT_FOUND"` |
| A1.4 | No provider data | Hotel with no live pricing | `status: "NO_PROVIDER_DATA"`, `providers: []` |
| A1.5 | Missing fields | `POST /check` with no `hotelName` | HTTP 400, `error` message |
| A1.6 | Health endpoint | `GET /health` | `{ status: "ok", timestamp: "..." }` |

### A2. Frontend Dashboard (Browser Tests)
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| A2.1 | Single hotel search | Enter hotel → click Initiate Scrape | Summary card + provider table renders correctly |
| A2.2 | Error state rendering | Search gibberish hotel | "Hotel Not Found" card renders (rose theme) |
| A2.3 | No pricing state | Search hotel with no feeds | "No Live Pricing" card renders (sky theme) |
| A2.4 | Multi-hotel toggle | Switch to Multi mode → enter 3 hotels | Textarea appears, confirmation UI works |
| A2.5 | Multi-hotel pagination | Process 3 hotels → paginate | Prev/Next buttons navigate between results |

### A3. Static File Serving
| # | Test Case | Expected Result |
|---|---|---|
| A3.1 | `GET /` | Returns `index.html` with HTTP 200 |
| A3.2 | `GET /health` | Returns JSON health status |

---

## Section B: New Functionality Tests (Phase 1 Features)

### B1. SQLite Database
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| B1.1 | Database auto-creation | Start server for first time | `parity.db` file created in project root |
| B1.2 | Tables exist | Query `sqlite_master` | Tables `jobs`, `results`, `audit_history` exist |
| B1.3 | Schema correctness | Describe each table | All columns from schema present with correct types |

### B2. Job Creation API — `POST /api/jobs`
| # | Test Case | Input | Expected Result |
|---|---|---|---|
| B2.1 | Create job with hotel list | `{ hotels: ["Hotel A", "Hotel B"], checkIn, checkOut }` | HTTP 201, returns `{ jobId, status: "PENDING", total: 2 }` |
| B2.2 | Create job with CSV body | CSV text with hotel names | HTTP 201, returns `{ jobId, total: N }` |
| B2.3 | Empty hotel list | `{ hotels: [] }` | HTTP 400, error message |
| B2.4 | Missing dates | `{ hotels: ["A"] }` (no dates) | HTTP 400, error message |
| B2.5 | Single hotel job | `{ hotels: ["Hotel A"], checkIn, checkOut }` | HTTP 201, job starts processing |

### B3. Job Status API — `GET /api/jobs/:id`
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| B3.1 | Pending job status | Create job → immediately query | `{ status: "PENDING" or "PROCESSING", completed: 0, total: N }` |
| B3.2 | Completed job status | Wait for job to finish → query | `{ status: "COMPLETED", completed: N, failed: 0, total: N }` |
| B3.3 | Invalid job ID | Query non-existent UUID | HTTP 404, error message |
| B3.4 | Progress tracking | Query mid-processing | `completed` increments as hotels are processed |

### B4. Job Results API — `GET /api/jobs/:id/results`
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| B4.1 | Full results | Query completed job | Array of result objects with all fields |
| B4.2 | Result shape | Check single result object | Has `hotel_name`, `status`, `official_price`, `lowest_price`, `lowest_provider`, `difference`, `providers_json` |
| B4.3 | Empty results | Query just-created job | Empty array `[]` |
| B4.4 | Partial results | Query mid-processing job | Array with only completed hotels |

### B5. Export API — `GET /api/reports/export/:id`
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| B5.1 | CSV export | Request with `?format=csv` | Returns CSV file with headers and data rows |
| B5.2 | CSV content | Open exported file | Contains hotel name, dates, status, prices, provider info |
| B5.3 | Export incomplete job | Request export for in-progress job | Returns partial data with warning header |

### B6. Job Queue Processing
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| B6.1 | Sequential processing | Submit 3 hotels | Hotels processed one at a time with jitter delays |
| B6.2 | Error resilience | Include 1 invalid hotel in batch of 3 | Invalid hotel marked FAILED, other 2 still process |
| B6.3 | Job completion | Submit 3 valid hotels → wait | Job status becomes "COMPLETED" when all finish |
| B6.4 | Progress updates | Poll job status during processing | `completed` count increases over time |
| B6.5 | Jitter timing | Observe processing logs | Delays between hotels are randomized (not fixed) |

### B7. Audit History API — `GET /api/history`
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| B7.1 | List history | Process hotels → query history | Returns array of past results |
| B7.2 | History ordering | Multiple jobs → query | Most recent results first |
| B7.3 | Clear history | `DELETE /api/history` | History emptied, subsequent GET returns `[]` |

### B8. Backward Compatibility
| # | Test Case | Steps | Expected Result |
|---|---|---|---|
| B8.1 | Old `/check` still works | `POST /check` with single hotel | Same response format as v1 |
| B8.2 | Frontend still works | Open `http://localhost:3000` | Dashboard loads, single/multi mode works |
| B8.3 | Health endpoint unchanged | `GET /health` | Same JSON response as v1 |

---

## Section C: Edge Cases & Error Handling

| # | Test Case | Input | Expected Result |
|---|---|---|---|
| C1 | Duplicate hotel names in batch | 3 identical hotel names | All 3 processed (no dedup at job level) |
| C2 | Very long hotel name | 500-character string | Handled gracefully, no crash |
| C3 | Special characters in name | `Hotel & Spa (Deluxe) — étoile` | URL-encoded correctly, no errors |
| C4 | Past dates | `checkIn: "2020-01-01"` | Server processes (Google may return no data) |
| C5 | Concurrent job creation | Submit 2 jobs simultaneously | Both jobs created, processed sequentially |
| C6 | Server restart mid-job | Kill server while processing → restart | Pending jobs can be re-queued or marked FAILED |
| C7 | SQLite file permissions | Read-only filesystem | Graceful error, server still starts |

---

## How to Run Tests

```bash
# 1. Start the server
node parity-google-only.js

# 2. Section A — Regression (manual curl)
curl http://localhost:3000/health
curl -X POST http://localhost:3000/check \
  -H "Content-Type: application/json" \
  -d '{"hotelName":"Taj Mahal Palace","checkIn":"2026-03-10","checkOut":"2026-03-11"}'

# 3. Section B — New APIs (manual curl)
# Create a job
curl -X POST http://localhost:3000/api/jobs \
  -H "Content-Type: application/json" \
  -d '{"hotels":["Hotel A","Hotel B"],"checkIn":"2026-03-10","checkOut":"2026-03-11"}'

# Check job status (replace JOB_ID)
curl http://localhost:3000/api/jobs/JOB_ID

# Get results
curl http://localhost:3000/api/jobs/JOB_ID/results

# Export CSV
curl http://localhost:3000/api/reports/export/JOB_ID?format=csv -o report.csv

# Get history
curl http://localhost:3000/api/history

# Clear history
curl -X DELETE http://localhost:3000/api/history
```
