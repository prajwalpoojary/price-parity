// ============================================================
// brightdata-scraper.js — BrightData Google Hotels Dataset API
// Production scraper module for Price Parity Arena
// ============================================================

"use strict";

require("dotenv").config();

const DATASET_ID = "gd_mg3gjfmg12tc2n5d4d";
const API_KEY = process.env.BRIGHTDATA_API_KEY;
const API_BASE = "https://api.brightdata.com/datasets/v3/scrape";

const MAX_RETRIES = 2;
const RETRY_DELAYS = [3000, 10000]; // 3s, then 10s

// ─── Helpers ──────────────────────────────────────────────────

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Validate that a URL looks like a Google Hotels entity URL.
 * Expected format: https://www.google.com/travel/hotels/entity/XXXX/overview
 */
function isValidEntityUrl(url) {
    return typeof url === "string" && url.includes("/travel/hotels/entity/");
}

/**
 * Convert an entity overview URL into a prices URL with dates.
 * Input:  https://www.google.com/travel/hotels/entity/CgoI.../overview
 * Output: https://www.google.com/travel/hotels/entity/CgoI.../prices?checkin=...&checkout=...
 */
function buildPriceUrl(entityUrl, checkIn, checkOut) {
    const base = entityUrl.replace(/\/overview\s*$/, "");
    return `${base}/prices?checkin=${checkIn}&checkout=${checkOut}`;
}

/**
 * Check whether a BrightData response date matches the requested date.
 * responseDate is ISO-8601 like "2026-03-08T00:00:00.000Z", requestedDate is "2026-03-08".
 * Returns true if they match or if responseDate is missing (can't validate).
 */
function datesMatch(responseDate, requestedDate) {
    if (!responseDate) return true; // can't validate if field is absent
    const responseDay = typeof responseDate === "string"
        ? responseDate.slice(0, 10)   // "2026-03-08T00:00:00.000Z" → "2026-03-08"
        : "";
    return responseDay === requestedDate;
}

/**
 * Normalize BrightData booking_options into our standard providers[] format.
 * Maps to the same shape the comparer expects: { name, price, isSponsored }
 */
function normalizeProviders(options = []) {
    return options
        .filter((o) => o && o.price_value != null && o.price_value > 0)
        .map((o) => ({
            name: o.platform || "Unknown",
            price: o.price_value,
            isSponsored: o.is_sponsored || false,
        }));
}

// ─── Core Scraper ─────────────────────────────────────────────

/**
 * Fetch hotel prices from BrightData Google Hotels dataset.
 *
 * @param {string} entityUrl  - Google Hotels entity URL
 * @param {string} checkIn    - YYYY-MM-DD
 * @param {string} checkOut   - YYYY-MM-DD
 * @returns {Object} { status, hotelName, providers, entityUrl, checkIn, checkOut }
 */
async function scrapeGooglePrices(entityUrl, checkIn, checkOut) {
    console.log(`\n[BrightData] ─────────────────────────────────────────`);
    console.log(`[BrightData] Entity : ${entityUrl}`);
    console.log(`[BrightData] Dates  : ${checkIn} → ${checkOut}`);

    // ── Pre-flight checks ─────────────────────────────────────
    if (!API_KEY) {
        console.error("[BrightData] ❌ BRIGHTDATA_API_KEY not set in .env");
        return {
            status: "CONFIG_ERROR",
            error: "BRIGHTDATA_API_KEY is not configured. Add it to your .env file.",
            entityUrl, checkIn, checkOut,
        };
    }

    if (!isValidEntityUrl(entityUrl)) {
        console.error("[BrightData] ❌ Invalid entity URL:", entityUrl);
        return {
            status: "INVALID_URL",
            error: "URL must contain /travel/hotels/entity/",
            entityUrl, checkIn, checkOut,
        };
    }

    const priceUrl = buildPriceUrl(entityUrl, checkIn, checkOut);
    console.log(`[BrightData] Price URL: ${priceUrl}`);

    // ── API call with retry ───────────────────────────────────
    let lastError = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        if (attempt > 0) {
            const delay = RETRY_DELAYS[attempt - 1] || 10000;
            console.log(`[BrightData] Retry ${attempt}/${MAX_RETRIES} after ${delay}ms...`);
            await sleep(delay);
        }

        try {
            const response = await fetch(
                `${API_BASE}?dataset_id=${DATASET_ID}`,
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${API_KEY}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        input: [{ url: priceUrl, country: "IN" }],
                    }),
                }
            );

            // Handle rate limits
            if (response.status === 429) {
                console.warn(`[BrightData] ⚠️ Rate limited (429). Will retry...`);
                lastError = new Error("Rate limited by BrightData API (429)");
                continue;
            }

            if (!response.ok) {
                const errorText = await response.text();
                console.error(`[BrightData] API error ${response.status}: ${errorText}`);
                lastError = new Error(`BrightData API ${response.status}: ${errorText}`);
                continue;
            }

            const data = await response.json();

            // ── Validate returned dates ──────────────────────
            const returnedCheckIn = data.check_in_date;
            const returnedCheckOut = data.check_out_date;

            if (!datesMatch(returnedCheckIn, checkIn) || !datesMatch(returnedCheckOut, checkOut)) {
                const gotIn = returnedCheckIn ? returnedCheckIn.slice(0, 10) : "unknown";
                const gotOut = returnedCheckOut ? returnedCheckOut.slice(0, 10) : "unknown";
                console.warn(`[BrightData] ⚠️ DATE MISMATCH — requested ${checkIn}/${checkOut}, got ${gotIn}/${gotOut}`);
                lastError = new Error(`Date mismatch: requested ${checkIn}→${checkOut}, received ${gotIn}→${gotOut}`);
                continue; // triggers retry
            }

            // ── Process response ──────────────────────────────
            if (!data || !data.booking_options || data.booking_options.length === 0) {
                console.warn("[BrightData] No booking options in response.");
                return {
                    status: "NO_PROVIDER_DATA",
                    hotelName: data.hotel_name || entityUrl,
                    entityUrl, checkIn, checkOut,
                    providers: [],
                };
            }

            const providers = normalizeProviders(data.booking_options);
            const hotelName = data.hotel_name || entityUrl;

            console.log(`[BrightData] ✅ Hotel: ${hotelName}`);
            console.log(`[BrightData] Providers: ${providers.length} (${providers.filter(p => p.isSponsored).length} sponsored)`);
            providers.forEach((p) =>
                console.log(`   ${p.isSponsored ? "⚡" : "  "} ${p.name}: ₹${p.price}`)
            );

            return {
                status: "OK",
                hotelName,
                entityUrl,
                checkIn,
                checkOut,
                providers,
            };

        } catch (err) {
            console.error(`[BrightData] Request error (attempt ${attempt + 1}):`, err.message);
            lastError = err;
        }
    }

    // All retries exhausted
    const isDateMismatch = lastError && lastError.message.startsWith("Date mismatch");
    const status = isDateMismatch ? "DATE_MISMATCH" : "API_ERROR";
    console.error(`[BrightData] ❌ All ${MAX_RETRIES + 1} attempts failed. (${status})`);
    return {
        status,
        error: lastError ? lastError.message : "Unknown API error",
        entityUrl, checkIn, checkOut,
    };
}

module.exports = { scrapeGooglePrices, isValidEntityUrl };
