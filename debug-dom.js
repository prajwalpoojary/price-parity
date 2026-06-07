"use strict";
const { chromium } = require("playwright");
const fs = require("fs");

(async () => {
    const hotelName = "Southern Grand Kashi Varanasi";
    const checkIn = "2026-03-26";
    const checkOut = "2026-03-29";

    const params = new URLSearchParams({ q: hotelName, checkin: checkIn, checkout: checkOut, hl: "en-IN", gl: "in" });
    const url = `https://www.google.com/travel/search?${params}`;
    console.log("URL:", url);

    const browser = await chromium.launch({ headless: true, args: ["--disable-blink-features=AutomationControlled", "--no-sandbox"] });
    const context = await browser.newContext({
        locale: "en-IN", timezoneId: "Asia/Kolkata",
        viewport: { width: 1366, height: 768 },
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(4000);

    // Save screenshot
    await page.screenshot({ path: "/home/abhishek/price-parity/debug-screenshot.png", fullPage: false });
    console.log("Screenshot saved.");

    // Dump relevant text from page  
    const info = await page.evaluate(() => {
        // Get all text that contains ₹
        const allText = [];
        document.querySelectorAll("*").forEach(el => {
            if (el.children.length === 0) {
                const t = (el.innerText || el.textContent || "").trim();
                if (t.includes("₹") || t.toLowerCase().includes("official")) {
                    allText.push({ tag: el.tagName, cls: el.className.substring(0, 80), text: t.substring(0, 200) });
                }
            }
        });

        // Also dump unique class names that contain price-like patterns
        const priceEls = [];
        document.querySelectorAll("*").forEach(el => {
            const t = (el.innerText || el.textContent || "").trim();
            if (/₹[\d,]+/.test(t) && t.length < 20) {
                priceEls.push({ tag: el.tagName, cls: el.className.substring(0, 100), text: t, parentCls: (el.parentElement?.className || "").substring(0, 100), gpCls: (el.parentElement?.parentElement?.className || "").substring(0, 100) });
            }
        });

        return { allText, priceEls };
    });

    fs.writeFileSync("/home/abhishek/price-parity/debug-dom.json", JSON.stringify(info, null, 2));
    console.log(`Found ${info.allText.length} text nodes with ₹ or 'official'`);
    console.log(`Found ${info.priceEls.length} price elements`);

    // Print first 20 price elements
    info.priceEls.slice(0, 30).forEach(p => console.log(JSON.stringify(p)));

    await browser.close();
})();
