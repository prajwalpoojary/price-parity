"use strict";
const { chromium } = require("playwright");
const fs = require("fs");

(async () => {
    const hotelName = "Southern Grand Kashi Varanasi";
    const checkIn = "2026-03-26";
    const checkOut = "2026-03-29";

    const params = new URLSearchParams({ q: hotelName, checkin: checkIn, checkout: checkOut, hl: "en-IN", gl: "in" });
    const url = `https://www.google.com/travel/search?${params}`;

    const browser = await chromium.launch({ headless: true, args: ["--disable-blink-features=AutomationControlled", "--no-sandbox"] });
    const context = await browser.newContext({
        locale: "en-IN", timezoneId: "Asia/Kolkata",
        viewport: { width: 1366, height: 768 },
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        extraHTTPHeaders: { "Accept-Language": "en-IN,en;q=0.9" },
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(4000);

    console.log("Page title:", await page.title());

    // ── Strategy: Click the first hotel result then scrape the detail panel ──
    // Try clicking the first hotel card
    const firstHotelLink = await page.$('a.PVOOXe, a[jsaction*="click"], .pRaZ8c a, h2.BgYkof a, a.kCsGce, a.AdWm1c');
    if (firstHotelLink) {
        console.log("Clicking first hotel link...");
        await firstHotelLink.click();
        await page.waitForTimeout(4000);
        await page.screenshot({ path: "/home/abhishek/price-parity/debug-detail.png" });
    } else {
        console.log("No hotel link found to click");
        await page.screenshot({ path: "/home/abhishek/price-parity/debug-detail.png" });
    }

    // Now extract from wherever we are (detail page or panel)
    const data = await page.evaluate(() => {
        const results = {};
        results.title = document.title;
        results.url = window.location.href;

        // Scrape all NiGhzc containers — this holds provider name + price in the detail panel
        const rowData = [];
        document.querySelectorAll(".NiGhzc, .lUblwd, .t7H34, .kFOiFc").forEach(el => {
            rowData.push({
                cls: el.className?.substring(0, 100),
                text: el.innerText?.trim().substring(0, 300),
            });
        });
        results.rowData = rowData.slice(0, 50);

        // Known provider name selectors
        const providerNames = [];
        document.querySelectorAll(".FjC1We, .Dwqcqd").forEach(el => {
            providerNames.push({
                cls: el.className?.substring(0, 100),
                text: (el.innerText || el.textContent || "").trim(),
                parentCls: el.parentElement?.className?.substring(0, 100),
                gpCls: el.parentElement?.parentElement?.className?.substring(0, 100),
                ggpCls: el.parentElement?.parentElement?.parentElement?.className?.substring(0, 100),
                gggpCls: el.parentElement?.parentElement?.parentElement?.parentElement?.className?.substring(0, 100),
                gggpText: el.parentElement?.parentElement?.parentElement?.parentElement?.innerText?.substring(0, 200),
            });
        });
        results.providerNames = providerNames;

        // Price nodes
        const priceNodes = [];
        document.querySelectorAll(".A6Q78d").forEach(el => {
            const t = (el.innerText || el.textContent || "").trim();
            if (/₹/.test(t)) {
                priceNodes.push({
                    text: t,
                    parentCls: el.parentElement?.className?.substring(0, 100),
                    gpCls: el.parentElement?.parentElement?.className?.substring(0, 100),
                    ggpCls: el.parentElement?.parentElement?.parentElement?.className?.substring(0, 100),
                    ggpText: el.parentElement?.parentElement?.parentElement?.innerText?.substring(0, 200),
                });
            }
        });
        results.priceNodes = priceNodes.slice(0, 30);

        return results;
    });

    fs.writeFileSync("/home/abhishek/price-parity/debug-detail.json", JSON.stringify(data, null, 2));

    console.log("URL after click:", data.url);
    console.log("\n=== Provider Names (FjC1We / Dwqcqd) ===");
    data.providerNames.forEach(p => console.log(JSON.stringify(p)));

    console.log("\n=== Row Data (NiGhzc etc.) ===");
    data.rowData.slice(0, 20).forEach(r => {
        console.log("---", r.cls);
        console.log(r.text?.substring(0, 150));
    });

    console.log("\n=== Price Nodes ===");
    data.priceNodes.slice(0, 10).forEach(p => console.log(JSON.stringify(p)));

    await browser.close();
})();
