# Price Parity Arena: Q&A Repository

This file is a dedicated space for questions, doubts, and technical explanations regarding the application's implementation and strategies.

---

## 1. Scraping Technique & Data Acquisition

### Q: How do we get the data from Google? What is the technique?
**A:** We use **Browser Automation** via **Playwright**.
- We don't hit an official Google API (as they are often restricted or don't provide the raw OTA comparison data needed).
- Instead, the server launches a "Stealth" Chromium browser instance.
- It navigates to a specific Google Travel search URL: `https://www.google.com/travel/search?q=[HotelName]&checkin=[Date]&checkout=[Date]`.
- Once the page loads, we use JavaScript to "sculpt" or parse the **DOM (HTML structure)** to find price rows, provider names (Agoda, Booking.com, etc.), and the "Official site" label.

### Q: Are we hitting the Google Business Center or an API?
**A:** We are **scraping the public Google Travel/Search front-end**.
- We are NOT hitting the Google Business Center (which would require owner authentication).
- We are NOT hitting a structured API.
- We act as a "smart visitor" that knows exactly which HTML elements contain the prices.

---

## 2. Optimization & Caching Strategies

### Q: If we hit many hotels for the same date range, can we get all results at once?
**A:** **Technically challenging but possible for broad checks.**
- When you search for "Hotels in Chennai" on Google Travel, you get a list of 20+ hotels with their "lowest" price.
- **However**, for a "Price Parity" check, we specifically need the **Official Site Provider** price. This is often only visible in the "All Options" or "Detail View" of a specific hotel.
- If we scrape a broad list, we might miss the "Mine" (Official) price for some hotels because Google only highlights the absolute cheapest OTA in the summary list.

### Q: Can we cache the results to avoid repeated hits?
**A:** **Yes, but with trade-offs.**
- **Current Logic:** Every time you click "Initiate Scrape", it performs a fresh live check to ensure "Real-time Intelligence".
- **Proposed Optimization (Smart Caching):**
    - We can check the `audit_history` table before scraping.
    - If a result for `Hotel A` on `Dates X-Y` exists and was scraped within the last **N hours** (e.g., 4 hours), we could return that result instead of starting a new browser session.
    - This would save resources and reduce the risk of being blocked/rate-limited by Google.

---

## 3. Bot Detection & Stealth

### Q: How do we avoid being blocked by Google?
**A:** We use several "Stealth" techniques:
1. **User-Agent Rotation:** We rotate between 10+ different realistic browser signatures.
2. **Stealth Plugin:** We use `puppeteer-extra-plugin-stealth` to mask automation signatures (like `navigator.webdriver`).
3. **Smart Jitter:** We add randomized "human-like" delays (2-6 seconds) between page loads and clicks.
4. **Headless Mode:** We run in headless mode but with a realistic window size (1366x768).

---

## 4. Window Size & Viewport Configuration

### Q: Why do we fix the window size? Should we randomize it?
**A:** We have implemented **Randomized Viewport Jitter** to enhance stealth.
- **Implementation:** The bot now picks a random width from a pool of common desktop widths (`1366`, `1440`, `1536`, `1600`, `1920`) and calculates a proportional height with a small random jitter.
- **Stealth Benefit:** This avoids a fixed "browser signature" that could easily be flagged by Google as a bot.
- **Layout Stability:** By staying within the "Desktop" range, we ensure that the scraper correctly finds elements without hitting mobile-specific layouts.
