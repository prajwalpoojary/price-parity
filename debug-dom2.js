"use strict";
const { chromium } = require("playwright");
const fs = require("fs");

(async () => {
    const hotelName = "Southern Grand Kashi Varanasi";
    const checkIn = "2026-03-26";
    const checkOut = "2026-03-29";

    const params = new URLSearchParams({ q: hotelName, checkin: checkIn, checkout: checkOut, hl: "en-IN", gl: "in" });
    const url = `https://www.google.com/travel/search?${params}`;

    const browser = await chromium.launch({ headless: false, args: ["--disable-blink-features=AutomationControlled", "--no-sandbox"] });
    const context = await browser.newContext({
        locale: "en-IN", timezoneId: "Asia/Kolkata",
        viewport: { width: 1366, height: 768 },
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        extraHTTPHeaders: { "Accept-Language": "en-IN,en;q=0.9" },
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(5000);

    // Take screenshot of full page
    await page.screenshot({ path: "/home/abhishek/price-parity/debug-full.png", fullPage: true });

    // Find "prices" section — look for the hotel detail panel
    // The booking comparison table usually appears after clicking a hotel
    // But with the travel/search?q= URL for a specific hotel it should auto-open

    const data = await page.evaluate(() => {
        const results = {};

        // Dump all elements containing "Official" or OTA names
        const keywords = ["official", "makemytrip", "goibibo", "booking.com", "agoda", "yatra", "cleartrip", "ease", "oyo", "expedia"];
        const officialNodes = [];
        document.querySelectorAll("*").forEach(el => {
            if (el.children.length === 0) {
                const t = (el.innerText || el.textContent || "").trim().toLowerCase();
                if (keywords.some(k => t.includes(k))) {
                    officialNodes.push({
                        tag: el.tagName,
                        cls: el.className?.substring(0, 100),
                        text: (el.innerText || el.textContent || "").trim().substring(0, 200),
                        parentCls: el.parentElement?.className?.substring(0, 100),
                        gpCls: el.parentElement?.parentElement?.className?.substring(0, 100),
                        ggpCls: el.parentElement?.parentElement?.parentElement?.className?.substring(0, 100),
                    });
                }
            }
        });
        results.officialNodes = officialNodes;

        // Find pRaZ8c containers (we know prices are here) and grab full text
        const priceContainers = [];
        document.querySelectorAll(".pRaZ8c").forEach(el => {
            priceContainers.push({
                text: el.innerText?.substring(0, 300),
                html: el.outerHTML?.substring(0, 500),
            });
        });
        results.priceContainers = priceContainers.slice(0, 30);

        // Get page title
        results.title = document.title;

        // Get full page text (first 5000 chars) 
        results.bodyText = document.body.innerText?.substring(0, 5000);

        return results;
    });

    fs.writeFileSync("/home/abhishek/price-parity/debug-deep.json", JSON.stringify(data, null, 2));

    console.log("Page title:", data.title);
    console.log("\n=== OTA Name Nodes ===");
    data.officialNodes.forEach(n => console.log(JSON.stringify(n)));

    console.log("\n=== pRaZ8c containers (first 10) ===");
    data.priceContainers.slice(0, 10).forEach(c => {
        console.log("---");
        console.log("text:", c.text?.substring(0, 200));
    });

    await browser.close();
})();
