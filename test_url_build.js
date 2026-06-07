
const entityUrl = "https://www.google.com/travel/hotels/entity/CgsI4863vazwxvCKARAB/overview";
const checkIn = "2026-04-10";
const checkOut = "2026-04-12";

function buildPriceUrl(entityUrl, checkIn, checkOut) {
    const base = entityUrl.replace(/\/overview\s*$/, "");
    return `${base}/prices?checkin=${checkIn}&checkout=${checkOut}`;
}

console.log("Input Entity URL:", entityUrl);
console.log("Check-in:", checkIn);
console.log("Check-out:", checkOut);
console.log("Generated Price URL:", buildPriceUrl(entityUrl, checkIn, checkOut));
