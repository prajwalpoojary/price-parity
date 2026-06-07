// ============================================================
// scrapingdog-scraper.js — ScrapingDog Google Hotels API
// Production scraper module for Price Parity Arena
// ============================================================

"use strict";

require("dotenv").config();

const API_KEY = process.env.SCRAPINGDOG_API_KEY;
const API_BASE = "https://api.scrapingdog.com/google_hotels";

const TAG = "[ScrapingDog]";

/**
 * Validate that a URL looks like a Google Hotels entity URL.
 */
function isValidEntityUrl(url) {
    return typeof url === "string" && url.includes("/travel/hotels/entity/");
}

/**
 * Fuzzy matcher to check if a result title matches our target hotel name.
 */
function isMatch(targetName, resultTitle) {
    if (!targetName || !resultTitle) return false;
    const t = targetName.toLowerCase().replace(/[^\w\s]/g, '');
    const r = resultTitle.toLowerCase().replace(/[^\w\s]/g, '');

    // Direct inclusion
    if (t.includes(r) || r.includes(t)) return true;

    // Word overlap (at least 2 significant words)
    const tWords = t.split(/\s+/).filter(w => w.length > 3);
    const rWords = r.split(/\s+/).filter(w => w.length > 3);
    const overlap = tWords.filter(w => rWords.includes(w)).length;

    return overlap >= Math.min(2, tWords.length);
}

/**
 * Normalize ScrapingDog response into our standard providers[] format.
 */
function normalizeProviders(prices = [], ads = []) {
    // Aggregate both organic prices and ads (featured options)
    const allOptions = [...prices, ...ads];

    console.log(`${TAG} [normalizeProviders] Input: ${prices.length} prices, ${ads.length} ads → ${allOptions.length} total options`);

    if (allOptions.length > 0) {
        console.log(`${TAG} [normalizeProviders] Sample raw option:`, JSON.stringify(allOptions[0], null, 2));
    }

    const result = allOptions
        .map((p, idx) => {
            let rawPrice = 0;
            if (p.rate_per_night && p.rate_per_night.before_taxes_fees != null) {
                rawPrice = p.rate_per_night.before_taxes_fees;
            } else if (p.rate_per_night != null) {
                rawPrice = p.rate_per_night;
            }

            // Sanitize price: handle strings with currency symbols and commas
            let cleanPrice = rawPrice;
            if (typeof cleanPrice === "string") {
                cleanPrice = parseFloat(cleanPrice.replace(/[^\d.]/g, ""));
            }

            const provider = {
                name: p.source || "Unknown",
                price: isNaN(cleanPrice) ? 0 : cleanPrice,
                isSponsored: p.is_sponsored || false,
            };

            console.log(`${TAG} [normalizeProviders] [${idx}] ${provider.name}: raw=${JSON.stringify(rawPrice)} → clean=₹${provider.price} ${provider.isSponsored ? '(sponsored)' : ''}`);

            return provider;
        })
        .filter(p => p.price > 0);

    console.log(`${TAG} [normalizeProviders] Output: ${result.length} valid providers (after filtering price > 0)`);
    return result;
}

/**
 * Fetch hotel prices from ScrapingDog Google Hotels API.
 *
 * @param {string} entityUrl  - Google Hotels entity URL
 * @param {string} checkIn    - YYYY-MM-DD
 * @param {string} checkOut   - YYYY-MM-DD
 * @param {string} hotelName  - Optional hotel name for more accurate search
 */
async function scrapeGooglePrices(entityUrl, checkIn, checkOut, hotelName = "") {
    console.log(`\n${TAG} ══════════════════════════════════════════════════════`);
    console.log(`${TAG} ▶ SCRAPE START`);
    console.log(`${TAG}   Hotel Name : ${hotelName || "(not provided)"}`);
    console.log(`${TAG}   Entity URL : ${entityUrl || "(not provided)"}`);
    console.log(`${TAG}   Dates      : ${checkIn} → ${checkOut}`);

    if (!API_KEY) {
        console.error(`${TAG} ❌ SCRAPINGDOG_API_KEY not set in .env`);
        return {
            status: "CONFIG_ERROR",
            error: "SCRAPINGDOG_API_KEY is not configured.",
            entityUrl, checkIn, checkOut,
        };
    }

    const query = hotelName || entityUrl;
    const url = `${API_BASE}?api_key=${API_KEY}&query=${encodeURIComponent(query)}&check_in_date=${checkIn}&check_out_date=${checkOut}&adults=2&children=0&currency=INR&language=en&country=in`;

    console.log(`${TAG}   Query      : "${query}"`);
    console.log(`${TAG} ── Request Params Sent to API ──`);
    console.log(`${TAG}   query          : ${encodeURIComponent(query)}`);
    console.log(`${TAG}   check_in_date  : ${checkIn}`);
    console.log(`${TAG}   check_out_date : ${checkOut}`);
    console.log(`${TAG}   api_key        : ***${API_KEY ? API_KEY.slice(-4) : 'MISSING'}`);

    try {
        console.log(`${TAG} ⏳ Fetching from ScrapingDog API...`);
        const startMs = Date.now();
        const response = await fetch(url);
        const elapsedMs = Date.now() - startMs;

        console.log(`${TAG} ✅ API Response: HTTP ${response.status} (${elapsedMs}ms)`);

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`${TAG} ❌ API Error Body: ${errorText.substring(0, 500)}`);
            throw new Error(`ScrapingDog API ${response.status}: ${errorText}`);
        }

        const data = await response.json();

        // 1. Direct Hit
        if (data.property) {
            console.log(`${TAG} ✅ Found Direct Property Hit: ${data.property.title}`);
        }
        // 2. Search Ads/Properties for match
        else {
            console.log(`${TAG} 🔍 No direct hit. Searching ads and properties...`);
            const allResults = [
                ...(data.ads || []).map(a => ({ ...a, _category: 'Ad' })),
                ...(data.properties || []).map(p => ({ ...p, _category: 'Property' }))
            ];

            console.log(`${TAG}   Searching ${allResults.length} candidates...`);
            const match = allResults.find(r => isMatch(hotelName, r.title));

            if (match) {
                console.log(`${TAG} ✅ Match Found in ${match._category}: ${match.title}`);
                data.property = match;
            } else if (data.properties && data.properties.length > 0) {
                console.log(`${TAG} ⚠️  No fuzzy match. Falling back to first property: ${data.properties[0].title}`);
                data.property = data.properties[0];
            }
        }

        if (!data.property) {
            console.warn(`${TAG} ❌ No property found in response.`);
            return {
                status: "NO_PROVIDER_DATA",
                hotelName: hotelName || entityUrl,
                entityUrl, checkIn, checkOut,
                providers: [],
            };
        }

        const resolvedName = data.property.title || hotelName || entityUrl;

        // Extract providers from full list if available
        let providers = normalizeProviders(data.property.prices || [], data.property.ads || []);

        // 3. Synthetic Provider for Search/Ad results (which lack prices[] array)
        if (providers.length === 0 && (data.property.rate_per_night || data.property.price)) {
            console.log(`${TAG} 💡 Creating synthetic provider from summary result.`);

            let price = 0;
            const rate = data.property.rate_per_night;
            const priceStr = data.property.price;

            if (rate) {
                if (rate.extracted_before_taxes_fees) price = rate.extracted_before_taxes_fees;
                else if (rate.before_taxes_fees) price = parseFloat(rate.before_taxes_fees.toString().replace(/[^\d.]/g, ""));
                else if (rate.extracted_lowest) price = rate.extracted_lowest;
                else if (rate.lowest) price = parseFloat(rate.lowest.toString().replace(/[^\d.]/g, ""));
            } else if (priceStr) {
                price = parseFloat(priceStr.toString().replace(/[^\d.]/g, ""));
            }

            if (price > 0) {
                const source = data.property.source || (data.property._category === 'Ad' ? 'Google Ad' : 'Google Search');
                console.log(`${TAG}   Price extracted: ₹${price} from source: ${source}`);
                providers = [{
                    name: source,
                    price: price,
                    isSponsored: data.property._category === 'Ad'
                }];
            } else {
                console.warn(`${TAG}   Could not extract a valid price. rate: ${!!rate}, priceStr: ${!!priceStr}`);
            }
        }

        console.log(`${TAG} ── Final Result ──`);
        console.log(`${TAG}   Resolved Name : ${resolvedName}`);
        console.log(`${TAG}   Providers     : ${providers.length}`);
        if (providers.length > 0) {
            providers.forEach((p, i) => console.log(`${TAG}   [${i}] ${p.name}: ₹${p.price}`));
        }
        console.log(`${TAG} ══════════════════════════════════════════════════════\n`);

        return {
            status: "OK",
            hotelName: resolvedName,
            entityUrl, checkIn, checkOut,
            providers,
        };

    } catch (err) {
        console.error(`${TAG} ❌ SCRAPE ERROR:`, err.message);
        console.error(`${TAG} Stack:`, err.stack);
        console.log(`${TAG} ══════════════════════════════════════════════════════\n`);
        return { status: "API_ERROR", error: err.message, entityUrl, checkIn, checkOut };
    }
}

module.exports = { scrapeGooglePrices, isValidEntityUrl };
