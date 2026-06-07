# 🚀 Price Parity Arena — Production Development Plan

> **Objective**: Scale the Price Parity Checker from a single-session tool to a production-grade system capable of processing **1,200+ hotels per day** reliably, without detection, and with full data persistence.

---

## 📊 Current State vs Target State

| Dimension | Current (v1) | Target (v2 — Production) |
|---|---|---|
| **Daily Capacity** | ~50–100 hotels (manual) | 1,200+ hotels (automated) |
| **Processing** | Frontend `for` loop (browser tab must stay open) | Backend Job Queue (runs in background) |
| **IP Strategy** | Single IP (office/home) | Residential Proxy Rotation (thousands of IPs) |
| **Data Storage** | `localStorage` (~5MB limit) | SQLite database (unlimited) |
| **Concurrency** | 1 browser at a time | 3–5 parallel workers |
| **Stealth** | Basic UA + anti-automation flag | Full stealth plugin + jitter + fingerprint masking |
| **Monitoring** | Manual observation | Health dashboard + alert system |
| **Output** | On-screen cards only | CSV/Excel export + historical trends |

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND (Dashboard)                      │
│  ┌──────────┐  ┌──────────────┐  ┌────────────────────────────┐ │
│  │ CSV/Bulk │  │ Job Progress │  │ Download Reports (CSV/XLSX)│ │
│  │ Upload   │  │ Tracker      │  │ + Historical Trends        │ │
│  └──────────┘  └──────────────┘  └────────────────────────────┘ │
└────────────────────────────┬────────────────────────────────────┘
                             │ REST API
┌────────────────────────────▼────────────────────────────────────┐
│                     BACKEND (Express + Node.js)                  │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────────────┐ │
│  │ /api/jobs     │  │ /api/reports │  │ /api/health           │ │
│  │ (CRUD + CSV)  │  │ (Query DB)   │  │ (System Status)       │ │
│  └──────┬───────┘  └──────────────┘  └───────────────────────┘ │
│         │                                                        │
│  ┌──────▼───────────────────────────────────────────────────┐   │
│  │              JOB QUEUE (BullMQ + Redis)                   │   │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐    │   │
│  │  │Worker 1 │  │Worker 2 │  │Worker 3 │  │Worker N │    │   │
│  │  │(Browser)│  │(Browser)│  │(Browser)│  │(Browser)│    │   │
│  │  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘    │   │
│  └───────┼────────────┼────────────┼────────────┼──────────┘   │
│          │            │            │            │                │
│  ┌───────▼────────────▼────────────▼────────────▼──────────┐   │
│  │              PROXY LAYER (Residential Rotation)          │   │
│  │         Each worker gets a unique IP per request          │   │
│  └──────────────────────────┬───────────────────────────────┘   │
│                              │                                   │
│  ┌───────────────────────────▼──────────────────────────────┐   │
│  │              SQLite DATABASE                              │   │
│  │  jobs | hotels | results | audit_history | settings       │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
                             │
                    Google Travel
```

---

## 📋 Development Phases

### Phase 1: Backend Job Queue + Database (Priority: Critical)

**Goal**: Move the multi-hotel processing logic from the frontend to the backend, so the user can close their browser and come back later.

#### 1.1 SQLite Database Schema

```sql
-- Jobs table: tracks each batch upload
CREATE TABLE jobs (
    id          TEXT PRIMARY KEY,        -- UUID
    status      TEXT DEFAULT 'PENDING',  -- PENDING | PROCESSING | COMPLETED | FAILED
    total       INTEGER,                 -- Total hotels in this job
    completed   INTEGER DEFAULT 0,       -- Hotels processed so far
    failed      INTEGER DEFAULT 0,       -- Hotels that errored
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Results table: one row per hotel per job
CREATE TABLE results (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id          TEXT REFERENCES jobs(id),
    hotel_name      TEXT,
    check_in        TEXT,
    check_out       TEXT,
    status          TEXT,                -- PARITY_OK | PARITY_BREACH | HOTEL_NOT_FOUND | etc.
    official_price  REAL,
    lowest_price    REAL,
    lowest_provider TEXT,
    difference      REAL,
    providers_json  TEXT,               -- Full provider array as JSON
    scraped_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Audit history: aggregated view for the dashboard
CREATE TABLE audit_history (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    hotel_name      TEXT,
    check_in        TEXT,
    check_out       TEXT,
    status          TEXT,
    official_price  REAL,
    lowest_price    REAL,
    lowest_provider TEXT,
    difference      REAL,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### 1.2 New API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/jobs` | Upload a CSV or JSON list of hotels → returns `jobId` |
| `GET` | `/api/jobs/:id` | Get job progress (total, completed, failed, status) |
| `GET` | `/api/jobs/:id/results` | Get all results for a job (paginated) |
| `GET` | `/api/reports/export/:id` | Download results as CSV/Excel |
| `GET` | `/api/history` | Get aggregated audit history (paginated) |
| `DELETE` | `/api/history` | Clear audit history |

#### 1.3 Queue Implementation (BullMQ)

```
Dependencies: bullmq, ioredis (or use a simpler in-memory queue if Redis is not available)
```

**Worker Logic (per hotel)**:
1. Dequeue next hotel from the job.
2. Launch Playwright browser (with proxy).
3. Run `runParityCheck()`.
4. Save result to SQLite.
5. Update job progress (`completed++`).
6. If error → increment `failed`, log the error, continue to next hotel.
7. Wait `random(3000, 7000)ms` before next hotel (Jitter).

**Fallback (No Redis)**: If Redis is not installed, use a simple **in-memory queue** with `async-mutex` for locking. This works for single-server deployments.

---

### Phase 2: Proxy Integration (Priority: Critical)

**Goal**: Distribute requests across hundreds of IPs to avoid Google rate-limiting.

#### 2.1 Proxy Provider Selection

| Provider | Residential IPs | Price (approx.) | Best For |
|---|---|---|---|
| **Bright Data** | 72M+ | $15/GB | Enterprise, highest reliability |
| **SmartProxy** | 55M+ | $12/GB | Mid-scale, good dashboard |
| **Oxylabs** | 100M+ | $15/GB | Large scale, API-first |
| **ScraperAPI** | Managed | $49/mo (100K calls) | Easiest integration |

**Recommendation**: Start with **ScraperAPI** or **SmartProxy** for simplicity. Upgrade to Bright Data if volume exceeds 5,000/day.

#### 2.2 Integration Pattern

```javascript
// Current (no proxy)
browser = await chromium.launch({ headless: true });

// Production (with proxy)
browser = await chromium.launch({
    headless: true,
    proxy: {
        server: 'http://gate.smartproxy.com:7777',
        username: 'user-SESSION_ID',      // Rotating session
        password: 'your_password'
    }
});
```

**Session Rotation**: Each hotel gets a unique `SESSION_ID` (random UUID), which tells the proxy to assign a fresh IP. This ensures Google sees a different "person" for every single hotel.

#### 2.3 Cost Estimation

| Hotels/Day | Avg Page Size | Daily Data | Monthly Cost (SmartProxy) |
|---|---|---|---|
| 500 | ~2MB | ~1GB | ~$12 |
| 1,200 | ~2MB | ~2.4GB | ~$29 |
| 3,000 | ~2MB | ~6GB | ~$72 |

---

### Phase 3: Stealth Hardening (Priority: High)

**Goal**: Make the scraper indistinguishable from a real human browsing Google Travel.

#### 3.1 Playwright-Extra Stealth Plugin

```
Dependencies: playwright-extra, puppeteer-extra-plugin-stealth
```

**What it handles automatically**:
- Canvas fingerprint masking
- WebGL vendor/renderer spoofing
- Chrome runtime (`window.chrome`) injection
- Plugin array simulation
- Hardware concurrency randomization
- Language and platform consistency

#### 3.2 Smart Jitter (Randomized Delays)

```javascript
// Instead of fixed delays:
await page.waitForTimeout(3000);

// Use randomized "human" delays:
const jitter = (min, max) => min + Math.random() * (max - min);
await page.waitForTimeout(jitter(2000, 6000));
```

#### 3.3 Adaptive Rate Limiting

If Google returns a CAPTCHA or a 429:
1. **Pause** all workers for 10–15 minutes.
2. **Log** the incident with timestamp and hotel name.
3. **Switch** proxy pool (if available).
4. **Resume** processing from where it stopped.

---

### Phase 4: Frontend Dashboard Upgrade (Priority: Medium)

**Goal**: Build a production-ready dashboard that supports batch uploads, live progress tracking, and report downloads.

#### 4.1 New UI Components

| Component | Description |
|---|---|
| **CSV Upload** | Drag-and-drop CSV file with hotel names, check-in, check-out columns |
| **Job Progress Bar** | Real-time progress: "Processing 347/1200 — ETA: 45 min" |
| **Live Results Feed** | New results appear at the top as they complete (WebSocket or polling) |
| **Export Button** | Download full results as CSV or Excel with all provider details |
| **History Dashboard** | Searchable, filterable table of all past audits from SQLite |
| **Health Monitor** | Shows proxy status, queue depth, worker count, error rate |

#### 4.2 Dynamic Audit Table

Replace the current hardcoded date columns with a **dynamic column system**:
- Columns are generated based on the actual dates searched.
- Each row shows the hotel name, the date range searched, Official Price, Lowest OTA, Difference, and Status.
- Supports sorting and filtering by date, status, or price difference.

---

### Phase 5: Monitoring & Alerting (Priority: Medium)

**Goal**: Know immediately if something breaks at scale.

#### 5.1 Health Dashboard Metrics

| Metric | Description |
|---|---|
| `jobs_pending` | Number of jobs waiting to be processed |
| `jobs_processing` | Number of jobs currently being processed |
| `hotels_per_minute` | Processing throughput |
| `error_rate` | % of hotels that failed (target: < 5%) |
| `captcha_count` | Number of CAPTCHAs encountered today |
| `proxy_health` | Current proxy pool status |

#### 5.2 Alert Conditions

| Condition | Action |
|---|---|
| Error rate > 15% | Pause queue, notify via console log |
| CAPTCHA detected | Auto-pause 15 min, rotate proxy pool |
| Worker crash | Auto-restart worker, log stack trace |
| Job stuck > 30 min | Mark as FAILED, alert |

---

## 🗓️ Implementation Timeline

| Phase | Scope | Estimated Effort | Priority |
|---|---|---|---|
| **Phase 1** | Job Queue + SQLite | 2–3 days | 🔴 Critical |
| **Phase 2** | Proxy Integration | 1 day | 🔴 Critical |
| **Phase 3** | Stealth Hardening | 1 day | 🟡 High |
| **Phase 4** | Dashboard Upgrade | 2–3 days | 🟠 Medium |
| **Phase 5** | Monitoring & Alerts | 1 day | 🟠 Medium |
| **Total** | | **7–9 days** | |

---

## 📦 New Dependencies

```json
{
  "dependencies": {
    "express": "^4.x",
    "playwright": "^1.x",
    "playwright-extra": "^4.x",
    "puppeteer-extra-plugin-stealth": "^2.x",
    "better-sqlite3": "^11.x",
    "bullmq": "^5.x",
    "ioredis": "^5.x",
    "csv-parser": "^3.x",
    "json2csv": "^6.x",
    "uuid": "^9.x"
  }
}
```

**Fallback (No Redis)**: If Redis is unavailable, replace `bullmq` with a simple in-memory queue using `p-queue` (zero dependencies, works out of the box).

---

## 🔐 Security Considerations

| Area | Recommendation |
|---|---|
| **Proxy Credentials** | Store in `.env` file, never commit to Git |
| **Rate Limiting** | Add rate limiting to our own API endpoints |
| **Input Validation** | Sanitize hotel names and date inputs |
| **Database** | SQLite file should be in `.gitignore` |
| **CORS** | Restrict to known origins in production |

---

## 📈 Success Metrics

| Metric | Target |
|---|---|
| Daily throughput | 1,200+ hotels processed |
| Success rate | > 95% of hotels return valid data |
| Processing time | < 2 hours for 1,200 hotels (with 3 workers) |
| CAPTCHA rate | < 1% of requests |
| Data freshness | Results available within 2 hours of job submission |
| Uptime | 99%+ server availability |

---

## 🧪 Testing Strategy

| Test Type | Scope |
|---|---|
| **Unit Tests** | `normalizePrice()`, `buildGoogleTravelUrl()`, date validation |
| **Integration Tests** | Full scrape cycle for 5 known hotels with expected prices |
| **Load Tests** | Queue 100 hotels and verify all complete without crashes |
| **Proxy Tests** | Verify IP rotation by logging the IP seen per request |
| **Failover Tests** | Kill a worker mid-job and verify it resumes |

---

> **Next Step**: Begin with **Phase 1** (Job Queue + SQLite) to move the processing off the browser and into the backend. This is the foundation everything else builds on.
