// ============================================================
// comparer.js — Parity Comparison & Decision Logic
// ============================================================

"use strict";

/**
 * Analyzes scraped provider data to determine parity status.
 */
function analyzeParity(hotelName, checkIn, checkOut, providers) {
    console.log(`\n[Comparer] ══════════════════════════════════════════════`);
    console.log(`[Comparer] ▶ ANALYZE PARITY`);
    console.log(`[Comparer]   hotelName  : "${hotelName}"`);
    console.log(`[Comparer]   providers  : ${providers ? providers.length : 0} received`);

    if (!providers || providers.length === 0) {
        console.warn(`[Comparer] ❌ No providers at all → NO_PROVIDER_DATA`);
        console.log(`[Comparer] ══════════════════════════════════════════════\n`);
        return { status: "NO_PROVIDER_DATA", hotelName, checkIn, checkOut, providers: [] };
    }

    // 1. Identify sponsored vs organic for logging
    const sponsoredCount = providers.filter(p => p.isSponsored).length;
    const organicCount = providers.length - sponsoredCount;

    console.log(`[Comparer]   total      : ${providers.length}`);
    console.log(`[Comparer]   sponsored  : ${sponsoredCount}`);
    console.log(`[Comparer]   organic    : ${organicCount}`);

    // We used to filter out sponsored, but now we keep them so we don't lose data
    // Especially for search results where the best match might be an ad.

    // Continue with all providers
    const validProviders = providers;

    // 1. Normalize and De-duplicate
    const normalized = [];
    for (const p of providers) {
        const existing = normalized.find(e => e.name.toLowerCase() === p.name.toLowerCase());
        if (existing) {
            if (p.price < existing.price) existing.price = p.price;
        } else {
            normalized.push(p);
        }
    }

    console.log(`[Comparer] ── After de-duplication: ${normalized.length} unique providers ──`);
    normalized.forEach((p, i) => {
        console.log(`[Comparer]   [${i}] ${p.name}: ₹${p.price}`);
    });

    // 2. Identify Official Website
    const officialCandidates = normalized.filter((p) => {
        const lowName = p.name.toLowerCase();
        const lowHotel = hotelName.toLowerCase();
        if (lowName.includes("official")) return true;
        const hotelWordsForMatch = lowHotel.split(/\s+/).filter(w => w.length > 3);
        if (hotelWordsForMatch.length > 0) {
            const matchCount = hotelWordsForMatch.filter(w => lowName.includes(w)).length;
            if (matchCount >= Math.min(2, hotelWordsForMatch.length)) return true;
        }
        return false;
    });

    console.log(`[Comparer] ── Official Detection ──`);
    console.log(`[Comparer]   candidates : ${officialCandidates.length}`);
    officialCandidates.forEach((p, i) => {
        console.log(`[Comparer]   candidate[${i}]: "${p.name}" ₹${p.price}`);
    });

    const officialProvider = officialCandidates.length > 0
        ? officialCandidates.reduce((min, p) => (p.price < min.price ? p : min), officialCandidates[0])
        : null;

    if (!officialProvider) {
        console.warn(`[Comparer] ❌ No official provider matched → OFFICIAL_NOT_LISTED`);
        console.log(`[Comparer]   Hotel words checked against provider names:`);
        const lowHotel = hotelName.toLowerCase();
        const hotelWords = lowHotel.split(/\s+/).filter(w => w.length > 3);
        console.log(`[Comparer]   Hotel words (len>3): ${JSON.stringify(hotelWords)}`);
        normalized.forEach(p => {
            const lowName = p.name.toLowerCase();
            const matches = hotelWords.filter(w => lowName.includes(w));
            console.log(`[Comparer]   "${p.name}" matches: ${JSON.stringify(matches)} (${matches.length}/${Math.min(2, hotelWords.length)} needed)`);
        });
        console.log(`[Comparer] ══════════════════════════════════════════════\n`);
        return { status: "OFFICIAL_NOT_LISTED", hotelName, checkIn, checkOut, providers: normalized };
    }

    console.log(`[Comparer]   ✅ Official: "${officialProvider.name}" → ₹${officialProvider.price}`);

    // 3. Comparison Decision
    const competitors = normalized.filter((p) => p !== officialProvider);
    if (competitors.length === 0) {
        console.warn(`[Comparer] ❌ No competitors → NO_COMPETITORS`);
        console.log(`[Comparer] ══════════════════════════════════════════════\n`);
        return {
            status: "NO_COMPETITORS",
            hotelName, checkIn, checkOut,
            officialPrice: officialProvider.price,
            providers: normalized
        };
    }

    const lowestCompetitorPrice = Math.min(...competitors.map((c) => c.price));
    const lowestCompetitorObject = competitors.find((c) => c.price === lowestCompetitorPrice);
    const officialPrice = officialProvider.price;
    const difference = officialPrice - lowestCompetitorPrice;

    let status;
    if (officialPrice < lowestCompetitorPrice) status = "DIRECT_CHEAPER";
    else if (officialPrice === lowestCompetitorPrice) status = "PARITY_OK";
    else status = "PARITY_BREACH";

    console.log(`[Comparer] ── Decision ──`);
    console.log(`[Comparer]   Official       : "${officialProvider.name}" ₹${officialPrice}`);
    console.log(`[Comparer]   Lowest OTA     : "${lowestCompetitorObject.name}" ₹${lowestCompetitorPrice}`);
    console.log(`[Comparer]   Difference     : ₹${difference}`);
    console.log(`[Comparer]   Status         : ${status}`);
    console.log(`[Comparer] ══════════════════════════════════════════════\n`);

    return {
        hotelName, checkIn, checkOut,
        officialPrice, lowestCompetitorPrice,
        lowestCompetitorName: lowestCompetitorObject.name,
        difference, status,
        providers: normalized,
    };
}

module.exports = { analyzeParity };
