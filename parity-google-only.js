// ============================================================
// parity-google-only.js
// Hotel Price Parity Checker — Orchestrator & API Server
// Stack: Node.js + Express + BrightData
// ============================================================

"use strict";

require("dotenv").config();

const express = require("express");
const { v4: uuidv4 } = require("uuid");
const db = require("./db");
const jobQueue = require("./queue");
const scrapingdogScraper = require("./scrapingdog-scraper");
const comparer = require("./comparer");

// ─── Constants ────────────────────────────────────────────────
const PORT = 3000;

/** Validate ISO date string */
function isValidDate(str) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    const d = new Date(str);
    return !isNaN(d.getTime());
}

// ─── Core Orchestrator ────────────────────────────────────────

/**
 * Run a parity check for a single hotel.
 * @param {Object} hotel      - { name?: string, entityUrl: string }
 * @param {string} checkIn    - YYYY-MM-DD
 * @param {string} checkOut   - YYYY-MM-DD
 */
async function runParityCheck(hotel, checkIn, checkOut) {
    const hotelName = hotel.name || hotel.entityUrl;
    const entityUrl = hotel.entityUrl;

    console.log(`\n[Parity] ═══════════════════════════════════════════════`);
    console.log(`[Parity] ▶ RUN PARITY CHECK`);
    console.log(`[Parity]   hotel.name     : "${hotel.name}"`);
    console.log(`[Parity]   hotel.entityUrl : "${hotel.entityUrl}"`);
    console.log(`[Parity]   resolved name  : "${hotelName}"`);
    console.log(`[Parity]   dates          : ${checkIn} → ${checkOut}`);

    try {
        // 1. Scrape via ScrapingDog
        console.log(`[Parity] ⏳ Calling scrapingdogScraper.scrapeGooglePrices()...`);
        const scrapeResult = await scrapingdogScraper.scrapeGooglePrices(entityUrl, checkIn, checkOut, hotelName);

        console.log(`[Parity] ── Scraper Result ──`);
        console.log(`[Parity]   status         : ${scrapeResult.status}`);
        console.log(`[Parity]   hotelName      : ${scrapeResult.hotelName}`);
        console.log(`[Parity]   providers count: ${scrapeResult.providers ? scrapeResult.providers.length : 0}`);
        if (scrapeResult.providers && scrapeResult.providers.length > 0) {
            scrapeResult.providers.forEach((p, i) => {
                console.log(`[Parity]   provider[${i}]   : ${p.name} → ₹${p.price} ${p.isSponsored ? '(sponsored)' : ''}`);
            });
        }

        if (scrapeResult.status !== "OK") {
            console.warn(`[Parity] ❌ Scraper returned non-OK status: ${scrapeResult.status}`);
            if (scrapeResult.error) console.warn(`[Parity]   error: ${scrapeResult.error}`);
            return { ...scrapeResult, hotelName, entityUrl };
        }

        // Use scraper-returned hotel name if available (more accurate)
        const resolvedName = scrapeResult.hotelName || hotelName;

        // 2. Compare
        console.log(`[Parity] ⏳ Calling comparer.analyzeParity() with ${scrapeResult.providers.length} providers...`);
        const analysis = comparer.analyzeParity(
            resolvedName,
            checkIn,
            checkOut,
            scrapeResult.providers
        );

        // Attach entity URL to the result
        analysis.entityUrl = entityUrl;

        console.log(`[Parity] ── Comparer Result ──`);
        console.log(`[Parity]   status             : ${analysis.status}`);
        console.log(`[Parity]   officialPrice      : ₹${analysis.officialPrice || 'N/A'}`);
        console.log(`[Parity]   lowestCompetitor   : ${analysis.lowestCompetitorName || 'N/A'} → ₹${analysis.lowestCompetitorPrice || 'N/A'}`);
        console.log(`[Parity]   difference         : ₹${analysis.difference || 0}`);
        console.log(`[Parity]   providers returned : ${analysis.providers ? analysis.providers.length : 0}`);
        console.log(`[Parity] ═══════════════════════════════════════════════\n`);

        return analysis;

    } catch (err) {
        console.error(`[Parity] ❌ ORCHESTRATION ERROR: ${err.message}`);
        console.error(`[Parity] Stack:`, err.stack);
        return { status: "ERROR", error: err.message, hotelName, entityUrl, checkIn, checkOut };
    }
}

// ─── Express Server ───────────────────────────────────────────

const app = express();
app.use(express.json());
app.use(express.static(__dirname));

app.get("/", (req, res) => {
    res.sendFile(__dirname + "/index.html");
});

/**
 * POST /check — Single hotel parity check
 * Body: { entityUrl: string, hotelName?: string, checkIn: string, checkOut: string }
 */
app.post("/check", async (req, res) => {
    console.log(`\n[API /check] ═══════════════════════════════════════════`);
    console.log(`[API /check] ▶ INCOMING REQUEST`);
    console.log(`[API /check]   req.body:`, JSON.stringify(req.body, null, 2));

    const { entityUrl, hotelName, checkIn, checkOut } = req.body;

    if (!entityUrl && !hotelName) {
        console.warn(`[API /check] ❌ Validation failed: no entityUrl or hotelName`);
        return res.status(400).json({ error: "Either entityUrl or hotelName is required." });
    }
    if (!checkIn || !checkOut) {
        console.warn(`[API /check] ❌ Validation failed: missing dates`);
        return res.status(400).json({ error: "checkIn and checkOut dates are required." });
    }
    if (entityUrl && !scrapingdogScraper.isValidEntityUrl(entityUrl)) {
        console.warn(`[API /check] ❌ Validation failed: invalid entity URL`);
        return res.status(400).json({ error: "Invalid entity URL. Must contain /travel/hotels/entity/" });
    }

    const hotel = {
        name: (hotelName || "").trim(),
        entityUrl: (entityUrl || "").trim()
    };
    console.log(`[API /check] ✅ Validation passed`);
    console.log(`[API /check]   hotel.name     : "${hotel.name}"`);
    console.log(`[API /check]   hotel.entityUrl : "${hotel.entityUrl}"`);
    console.log(`[API /check]   checkIn        : ${checkIn}`);
    console.log(`[API /check]   checkOut       : ${checkOut}`);
    console.log(`[API /check] ⏳ Calling runParityCheck()...`);

    try {
        const result = await runParityCheck(hotel, checkIn, checkOut);

        console.log(`[API /check] ── Final Result to Client ──`);
        console.log(`[API /check]   status      : ${result.status}`);
        console.log(`[API /check]   hotelName   : ${result.hotelName}`);
        console.log(`[API /check]   official    : ₹${result.officialPrice || 'N/A'}`);
        console.log(`[API /check]   lowest      : ${result.lowestCompetitorName || 'N/A'} → ₹${result.lowestCompetitorPrice || 'N/A'}`);
        console.log(`[API /check]   providers   : ${result.providers ? result.providers.length : 0}`);

        // Save to DB history even for single checks
        try {
            db.insertResult("SINGLE_CHECK", result);
            console.log(`[API /check] ✅ Saved to job results DB`);
        } catch (dbErr) {
            console.error(`[API /check] ❌ DB insert failed:`, dbErr.message);
        }

        try {
            db.addToAuditHistory(result);
            console.log(`[API /check] ✅ Saved to audit history DB`);
        } catch (dbErr) {
            console.error(`[API /check] ❌ Audit history insert failed:`, dbErr.message);
        }

        console.log(`[API /check] ═══════════════════════════════════════════\n`);
        res.json(result);
    } catch (err) {
        console.error(`[API /check] ❌ SERVER ERROR: ${err.message}`);
        console.error(`[API /check] Stack:`, err.stack);
        res.status(500).json({ error: "Internal server error.", detail: err.message });
    }
});

// ─── Batch Job API ───────────────────────────────────────────

/**
 * POST /api/jobs — Create a new batch job
 * Body: { hotels: [{ name?, entityUrl }], checkIn, checkOut }
 */
app.post("/api/jobs", async (req, res) => {
    const { hotels, checkIn, checkOut } = req.body;

    if (!hotels || !Array.isArray(hotels) || hotels.length === 0) {
        return res.status(400).json({ error: "hotels[] array is required and must not be empty." });
    }
    if (!checkIn || !checkOut) {
        return res.status(400).json({ error: "checkIn and checkOut dates are required." });
    }
    if (!isValidDate(checkIn) || !isValidDate(checkOut)) {
        return res.status(400).json({ error: "Invalid date format. Use YYYY-MM-DD." });
    }

    // Validate and normalize hotel objects
    const cleanHotels = hotels
        .map((h) => {
            if (typeof h === "string") {
                // Legacy support: plain string treated as entityUrl
                return { name: "", entityUrl: h.trim() };
            }
            if (typeof h === "object" && h !== null) {
                return {
                    name: (h.name || "").trim(),
                    entityUrl: (h.entityUrl || "").trim(),
                };
            }
            return null;
        })
        .filter((h) => h && (h.entityUrl || h.name) && (h.entityUrl ? scrapingdogScraper.isValidEntityUrl(h.entityUrl) : true));

    if (cleanHotels.length === 0) {
        return res.status(400).json({ error: "No valid hotel entity URLs provided. Each hotel must have a valid entityUrl." });
    }

    const jobId = uuidv4();
    const job = db.createJob(jobId, cleanHotels, checkIn, checkOut);

    // Enqueue for background processing (non-blocking)
    jobQueue.enqueueJob(jobId, cleanHotels, checkIn, checkOut, runParityCheck)
        .catch(err => console.error(`[Server] Queue error for job ${jobId}:`, err.message));

    res.status(201).json({
        jobId: job.id,
        status: job.status,
        total: job.total,
        message: `Job created. ${cleanHotels.length} hotels queued for processing.`,
    });
});

/** GET /api/jobs — List all jobs */
app.get("/api/jobs", (req, res) => {
    const jobs = db.getAllJobs();
    res.json(jobs);
});

/** GET /api/jobs/:id — Get job progress */
app.get("/api/jobs/:id", (req, res) => {
    const job = db.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: "Job not found." });
    res.json(job);
});

/** GET /api/jobs/:id/results — Get all results for a job */
app.get("/api/jobs/:id/results", (req, res) => {
    const job = db.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: "Job not found." });
    const results = db.getJobResults(req.params.id);
    res.json({ job, results });
});

/** GET /api/reports/export/:id — Export results as CSV */
app.get("/api/reports/export/:id", async (req, res) => {
    const job = db.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: "Job not found." });

    const results = db.getJobResults(req.params.id);
    if (results.length === 0) {
        return res.status(404).json({ error: "No results available yet." });
    }

    // Build CSV manually
    const headers = [
        "Hotel Name", "Entity URL", "Check-In", "Check-Out", "Status",
        "Official Price", "Lowest OTA Price", "Lowest OTA Provider",
        "Price Difference", "Scraped At"
    ];
    const rows = results.map(r => [
        `"${(r.hotel_name || "").replace(/"/g, '""')}"`,
        `"${(r.entity_url || "").replace(/"/g, '""')}"`,
        r.check_in,
        r.check_out,
        r.status,
        r.official_price || "",
        r.lowest_price || "",
        `"${(r.lowest_provider || "").replace(/"/g, '""')}"`,
        r.difference || "",
        r.scraped_at
    ].join(","));

    const csv = [headers.join(","), ...rows].join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="parity-report-${req.params.id.substring(0, 8)}.csv"`);
    res.send(csv);
});

/** GET /api/history — Get audit history from DB */
app.get("/api/history", (req, res) => {
    const limit = parseInt(req.query.limit) || 200;
    const offset = parseInt(req.query.offset) || 0;
    const history = db.getHistory(limit, offset);
    const total = db.getHistoryCount();
    res.json({ total, limit, offset, data: history });
});

/** DELETE /api/history — Clear audit history */
app.delete("/api/history", (req, res) => {
    db.clearHistory();
    res.json({ message: "Audit history cleared." });
});

/** GET /api/queue/stats — Queue health */
app.get("/api/queue/stats", async (req, res) => {
    const stats = await jobQueue.getQueueStats();
    res.json(stats);
});

// ─── Health ──────────────────────────────────────────────────

app.get("/health", (req, res) => {
    res.json({
        status: "ok",
        timestamp: new Date().toISOString(),
        scrapingdogConfigured: !!process.env.SCRAPINGDOG_API_KEY,
    });
});

module.exports = { runParityCheck };

if (require.main === module) {
    // Startup checks
    if (!process.env.SCRAPINGDOG_API_KEY) {
        console.warn("============================================================");
        console.warn(" ⚠️  WARNING: SCRAPINGDOG_API_KEY not set in .env");
        console.warn("    Scraping will fail until this is configured.");
        console.warn("============================================================");
    }

    // Ensure "SINGLE_CHECK" job exists for standalone hits
    try {
        if (!db.getJob("SINGLE_CHECK")) {
            db.createJob("SINGLE_CHECK", [{ name: "Standalone", entityUrl: "N/A" }], "N/A", "N/A");
            db.updateJobStatus("SINGLE_CHECK", "COMPLETED");
            console.log("[DB] Initialized SINGLE_CHECK metadata");
        }
    } catch (e) {
        console.warn("[DB] Job initialization warning:", e.message);
    }

    app.listen(PORT, () => {
        console.log("============================================================");
        console.log(` Price Parity Server  →  http://localhost:${PORT}`);
        console.log(` ScrapingDog API Key  →  ${process.env.SCRAPINGDOG_API_KEY ? "✅ Configured" : "❌ Missing"}`);
        console.log("============================================================");
    });
}
