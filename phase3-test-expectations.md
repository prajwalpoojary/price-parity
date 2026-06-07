# Phase 3 — Stealth Hardening Test Expectations

> All Phase 1 + existing functionality MUST continue to work. These tests cover **regression** and **new stealth features**.

---

## Section A: Regression Tests

| # | Test Case | Expected Result |
|---|---|---|
| A1 | `POST /check` single hotel | Same response as before, correct status and prices |
| A2 | `POST /api/jobs` batch job | Job created, processes in background, COMPLETED |
| A3 | `GET /api/jobs/:id` progress | Progress tracking works |
| A4 | `GET /api/reports/export/:id` | CSV downloads correctly |
| A5 | `GET /api/history` | History persisted in SQLite |
| A6 | `GET /health` | `{ status: "ok" }` |
| A7 | Frontend dashboard loads | `GET /` returns index.html |

---

## Section B: Stealth Hardening Tests

### B1. Playwright-Extra Integration
| # | Test Case | How to Verify | Expected Result |
|---|---|---|---|
| B1.1 | Server starts with stealth | Start server, check logs | `[Stealth] Stealth plugin loaded` in console |
| B1.2 | Browser launches via playwright-extra | Run a scrape, check logs | No errors, scrape completes |
| B1.3 | `navigator.webdriver` is hidden | Evaluate in page context | Returns `undefined` or `false` |
| B1.4 | Chrome runtime present | Evaluate `window.chrome` | Returns truthy object |
| B1.5 | Plugin array not empty | Evaluate `navigator.plugins.length` | Returns > 0 |

### B2. Smart Jitter
| # | Test Case | How to Verify | Expected Result |
|---|---|---|---|
| B2.1 | Randomized page load delay | Check logs for timing | Delays vary between 2000–6000ms (not fixed) |
| B2.2 | Randomized inter-hotel delay | Watch queue logs | Delays vary between 3000–7000ms |
| B2.3 | No two consecutive delays are identical | Compare 5+ log entries | All different values |

### B3. Adaptive Rate Limiting
| # | Test Case | How to Verify | Expected Result |
|---|---|---|---|
| B3.1 | CAPTCHA detection | If Google shows CAPTCHA page | Queue pauses, logs `[Stealth] CAPTCHA detected` |
| B3.2 | Auto-pause duration | After CAPTCHA detection | Worker sleeps 10–15 min before resuming |
| B3.3 | 429 error handling | If Google returns 429 | Same pause behavior as CAPTCHA |
| B3.4 | Normal resume after pause | After cooldown period | Processing continues from where it stopped |

### B4. User-Agent Rotation
| # | Test Case | How to Verify | Expected Result |
|---|---|---|---|
| B4.1 | Different UA per session | Check logs across 3 scrapes | At least 2 different user agents used |
| B4.2 | All UAs are realistic | Inspect UA strings in logs | Match real Chrome/Firefox patterns |

### B5. Fingerprint Evasion
| # | Test Case | How to Verify | Expected Result |
|---|---|---|---|
| B5.1 | WebGL vendor spoofed | Evaluate WebGL renderer | Not "Google SwiftShader" (headless giveaway) |
| B5.2 | Canvas fingerprint masked | Evaluate canvas toDataURL | Returns modified (non-default) hash |
| B5.3 | Languages match context | Evaluate `navigator.languages` | Returns `["en-IN", "en"]` |

---

## Section C: Edge Cases

| # | Test Case | Expected Result |
|---|---|---|
| C1 | Stealth plugin load failure | Server starts without stealth, logs warning, falls back to vanilla Playwright |
| C2 | 100 hotels batch with stealth | All process without Google blocking |
| C3 | Mixed success/failure batch | Failed hotels logged, successful ones saved, job completes |
