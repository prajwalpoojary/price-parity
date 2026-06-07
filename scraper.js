// ============================================================
// scraper.js — Browser Automation Layer for Price Parity Arena
// Stack: Playwright + Stealth Plugin
// ============================================================

"use strict";

const { chromium } = require("playwright-extra");
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
chromium.use(StealthPlugin());

// ─── Constants ────────────────────────────────────────────────
const GOOGLE_TRAVEL_BASE = "https://www.google.com/travel/search";

// User-Agent rotation pool
const UA_POOL = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0",
];

// ─── Helpers ──────────────────────────────────────────────────

function getRandomUA() {
    return UA_POOL[Math.floor(Math.random() * UA_POOL.length)];
}

function jitter(min = 2000, max = 6000) {
    return Math.floor(min + Math.random() * (max - min));
}

function getRandomViewport() {
    const widths = [1366, 1440, 1536, 1600, 1920];
    const width = widths[Math.floor(Math.random() * widths.length)];
    const height = Math.floor(width * (768 / 1366)) + Math.floor(Math.random() * 100);
    return { width, height };
}

function buildGoogleTravelUrl(hotelName, checkIn, checkOut) {
    const params = new URLSearchParams({
        q: hotelName,
        checkin: checkIn,
        checkout: checkOut,
        hl: "en-IN",
        gl: "in",
    });
    return `${GOOGLE_TRAVEL_BASE}?${params.toString()}`;
}

// ─── Core Scraper ─────────────────────────────────────────────

async function scrapeGooglePrices(hotelName, checkIn, checkOut) {
    const url = buildGoogleTravelUrl(hotelName, checkIn, checkOut);
    console.log(`[Scraper] Starting: ${hotelName} (${checkIn} -> ${checkOut})`);

    let browser = null;
    let page = null;

    try {
        const selectedUA = getRandomUA();
        const { width, height } = getRandomViewport();
        console.log(`[Stealth] Using UA: ${selectedUA.substring(0, 50)}...`);
        console.log(`[Stealth] Window Size: ${width}x${height}`);

        browser = await chromium.launch({
            headless: true,
            args: [
                "--disable-blink-features=AutomationControlled",
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-infobars",
                `--window-size=${width},${height}`,
            ],
        });

        const context = await browser.newContext({
            locale: "en-IN",
            timezoneId: "Asia/Kolkata",
            viewport: { width, height },
            userAgent: selectedUA,
            extraHTTPHeaders: { "Accept-Language": "en-IN,en;q=0.9" },
        });

        page = await context.newPage();

        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
            Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
            Object.defineProperty(navigator, 'languages', { get: () => ['en-IN', 'en', 'hi'] });
            const getParameter = WebGLRenderingContext.prototype.getParameter;
            WebGLRenderingContext.prototype.getParameter = function (parameter) {
                if (parameter === 37445) return 'Intel Inc.';
                if (parameter === 37446) return 'Intel Iris OpenGL Engine';
                return getParameter.call(this, parameter);
            };
        });

        try {
            await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
        } catch (navErr) {
            console.error("[Scraper] Navigation failed:", navErr.message);
            return { status: "GOOGLE_LOAD_FAILED", error: navErr.message };
        }

        const loadDelay = jitter(2000, 5000);
        await page.waitForTimeout(loadDelay);

        const pageContent = await page.content();
        if (pageContent.includes('captcha') || pageContent.includes('unusual traffic') || pageContent.includes('are not a robot')) {
            console.warn('[Stealth] ⚠️ CAPTCHA detected!');
            return { status: 'CAPTCHA_DETECTED', hotelName, checkIn, checkOut, providers: [] };
        }

        const hotelWords = hotelName.toLowerCase()
            .replace(/[&,]/g, " ")
            .split(/\s+/)
            .map(w => w.replace(/[^a-z0-9]/g, ""))
            .filter(w => w.length > 2);

        const isHotelPage = await page.evaluate(() => {
            return !!document.querySelector("h1.vW7pZc, h1.K70pS, [role='main'] h1");
        });

        if (!isHotelPage) {
            console.log("[Scraper] On search results page. Looking for hotel card...");
            let clicked = await page.evaluate((words) => {
                const candidates = Array.from(
                    document.querySelectorAll("a.PVOOXe, a.kCsGce, a.AdWm1c, .pRaZ8c [data-hveid], div.AdWm1c, div.BgYkof, h2.BgYkof, .S9U56")
                );
                for (const el of candidates) {
                    const text = (el.innerText || el.textContent || "").toLowerCase();
                    const matchCount = words.filter(w => text.includes(w)).length;
                    if (matchCount >= Math.min(2, words.length)) {
                        const clickTarget = el.closest("a") || el;
                        clickTarget.click();
                        return (el.innerText || el.textContent || "").trim().substring(0, 100);
                    }
                }
                return null;
            }, hotelWords);

            if (clicked) {
                console.log(`[Scraper] Clicked hotel card: "${clicked}"`);
                await page.waitForTimeout(jitter(3000, 6000));
            } else {
                console.warn("[Scraper] Could not find a matching hotel card.");
                return { status: "HOTEL_NOT_FOUND", hotelName, checkIn, checkOut };
            }
        }

        const providers = await page.evaluate(() => {
            const rows = [];
            const rowEls = Array.from(document.querySelectorAll(".zIL9xf.xIAdxb, .lUblwd.kFOiFc, .NiGhzc, .K70pS, .S9U56"));
            const seen = new Set();
            for (const row of rowEls) {
                const outerKey = (row.innerText || "").trim().substring(0, 60);
                if (seen.has(outerKey)) continue;
                seen.add(outerKey);

                let providerEl = row.querySelector(".FjC1We:not(.uhWwJd)");
                let isOfficial = !!row.querySelector(".Dwqcqd");
                let name = isOfficial ? "Official website" : (providerEl ? providerEl.innerText.trim() : null);

                if (!name || name.length > 80 || /^\d+[–-]/.test(name)) continue;

                const cleanPrice = (raw) => {
                    const cleaned = (raw || "").replace(/[₹$€£,\s·]/g, "").trim();
                    const num = Number(cleaned);
                    return isNaN(num) ? null : num;
                };

                const prices = Array.from(row.querySelectorAll(".A6Q78d"))
                    .map(el => cleanPrice(el.innerText.trim()))
                    .filter(p => p !== null && p > 0);

                if (prices.length === 0) {
                    const match = (row.innerText || "").match(/₹([\d,]+)/g);
                    if (match) match.forEach(m => { const p = cleanPrice(m); if (p) prices.push(p); });
                }

                if (prices.length > 0) rows.push({ name, price: Math.min(...prices) });
            }
            return rows;
        });

        return { status: "OK", hotelName, checkIn, checkOut, providers };

    } finally {
        if (page) await page.close().catch(() => { });
        if (browser) await browser.close().catch(() => { });
        console.log("[Scraper] Browser closed.");
    }
}

module.exports = { scrapeGooglePrices };
