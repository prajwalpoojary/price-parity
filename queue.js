// ============================================================
// queue.js — In-Memory Job Queue for Price Parity Arena
// Uses p-queue for concurrency control (no Redis needed)
// ============================================================

"use strict";

const db = require("./db");

// p-queue is ESM-only from v7+, so we dynamically import it
let PQueue;
let queue;

async function getQueue() {
    if (!queue) {
        if (!PQueue) {
            const mod = await import("p-queue");
            PQueue = mod.default;
        }
        queue = new PQueue({ concurrency: 1 }); // 1 worker = safest for Google
        console.log("[Queue] In-memory job queue initialized (concurrency: 1)");
    }
    return queue;
}

/** Random delay between min and max milliseconds */
function jitter(min = 3000, max = 7000) {
    return Math.floor(min + Math.random() * (max - min));
}

/** Sleep helper */
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Enqueue a batch job for background processing.
 *
 * @param {string}     jobId      - UUID of the job
 * @param {Object[]}   hotels     - Array of { name?, entityUrl } objects
 * @param {string}     checkIn    - Check-in date (YYYY-MM-DD)
 * @param {string}     checkOut   - Check-out date (YYYY-MM-DD)
 * @param {Function}   scraper    - The runParityCheck function
 */
async function enqueueJob(jobId, hotels, checkIn, checkOut, scraper) {
    const q = await getQueue();

    // Add the entire job as a single queue item
    q.add(async () => {
        console.log(`\n[Queue] ═══════════════════════════════════════════════`);
        console.log(`[Queue] Starting job ${jobId} (${hotels.length} hotels)`);
        console.log(`[Queue] ═══════════════════════════════════════════════`);

        db.updateJobStatus(jobId, "PROCESSING");

        for (let i = 0; i < hotels.length; i++) {
            const hotel = hotels[i];
            if (!hotel || (!hotel.entityUrl && !hotel.name)) {
                db.incrementJobProgress(jobId, "failed");
                continue;
            }
            const hotelName = hotel.name || hotel.entityUrl;

            console.log(`[Queue] [${i + 1}/${hotels.length}] Processing: ${hotelName}`);

            try {
                const result = await scraper(hotel, checkIn, checkOut);

                // Save result to DB
                db.insertResult(jobId, result);

                // Also add to audit history
                db.addToAuditHistory(result);

                // Update job progress
                const errorStatuses = ["HOTEL_NOT_FOUND", "ERROR", "NO_PROVIDER_DATA", "GOOGLE_LOAD_FAILED", "CAPTCHA_DETECTED"];
                if (errorStatuses.includes(result.status)) {
                    db.incrementJobProgress(jobId, "failed");
                    console.log(`[Queue] [${i + 1}/${hotels.length}] FAILED: ${result.status}`);

                    // Adaptive pause on CAPTCHA/rate limiting
                    if (result.status === "CAPTCHA_DETECTED") {
                        const pauseMs = jitter(600000, 900000); // 10–15 minutes
                        console.warn(`[Queue] ⚠️ CAPTCHA detected! Pausing queue for ${Math.round(pauseMs / 60000)} minutes...`);
                        await sleep(pauseMs);
                        console.log(`[Queue] Resuming after CAPTCHA cooldown.`);
                    }
                } else {
                    db.incrementJobProgress(jobId, "completed");
                    console.log(`[Queue] [${i + 1}/${hotels.length}] OK: ${result.status}`);
                }
            } catch (err) {
                console.error(`[Queue] [${i + 1}/${hotels.length}] CRASH: ${err.message}`);
                db.insertResult(jobId, {
                    hotelName,
                    checkIn,
                    checkOut,
                    status: "ERROR",
                    error: err.message,
                    providers: [],
                });
                db.incrementJobProgress(jobId, "failed");
            }

            // Jitter delay between hotels (except the last one)
            if (i < hotels.length - 1) {
                const delay = jitter(3000, 7000);
                console.log(`[Queue] Sleeping ${delay}ms before next hotel...`);
                await sleep(delay);
            }
        }

        // Mark job as completed
        db.updateJobStatus(jobId, "COMPLETED");
        const finalJob = db.getJob(jobId);
        console.log(`\n[Queue] ═══════════════════════════════════════════════`);
        console.log(`[Queue] Job ${jobId} COMPLETED`);
        console.log(`[Queue] Total: ${finalJob.total} | Success: ${finalJob.completed} | Failed: ${finalJob.failed}`);
        console.log(`[Queue] ═══════════════════════════════════════════════\n`);
    });
}

/**
 * Get current queue stats
 */
async function getQueueStats() {
    const q = await getQueue();
    return {
        pending: q.pending,
        size: q.size,
    };
}

module.exports = {
    enqueueJob,
    getQueueStats,
};
