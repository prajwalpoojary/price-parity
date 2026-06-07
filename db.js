// ============================================================
// db.js — SQLite Database Layer for Price Parity Arena
// Uses better-sqlite3 (synchronous, fast, zero-config)
// ============================================================

"use strict";

const Database = require("better-sqlite3");
const path = require("path");

const DB_PATH = path.join(__dirname, "parity.db");

let db;

function getDb() {
    if (!db) {
        db = new Database(DB_PATH);
        db.pragma("journal_mode = WAL"); // Better concurrent read performance
        db.pragma("foreign_keys = ON");
        initTables(db);
        console.log(`[DB] SQLite database ready at ${DB_PATH}`);
    }
    return db;
}

// ─── Schema ───────────────────────────────────────────────────

function initTables(d) {

    d.exec(`
        CREATE TABLE IF NOT EXISTS jobs (
            id          TEXT PRIMARY KEY,
            status      TEXT DEFAULT 'PENDING',
            total       INTEGER NOT NULL,
            completed   INTEGER DEFAULT 0,
            failed      INTEGER DEFAULT 0,
            check_in    TEXT NOT NULL,
            check_out   TEXT NOT NULL,
            created_at  TEXT DEFAULT (datetime('now')),
            updated_at  TEXT DEFAULT (datetime('now'))
        );
    `);

    d.exec(`
        CREATE TABLE IF NOT EXISTS results (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            job_id          TEXT NOT NULL REFERENCES jobs(id),
            hotel_name      TEXT NOT NULL,
            check_in        TEXT,
            check_out       TEXT,
            status          TEXT,
            official_price  REAL,
            lowest_price    REAL,
            lowest_provider TEXT,
            difference      REAL,
            providers_json  TEXT,
            scraped_at      TEXT DEFAULT (datetime('now'))
        );
    `);

    d.exec(`
        CREATE TABLE IF NOT EXISTS audit_history (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            hotel_name      TEXT NOT NULL,
            check_in        TEXT,
            check_out       TEXT,
            status          TEXT,
            official_price  REAL,
            lowest_price    REAL,
            lowest_provider TEXT,
            difference      REAL,
            providers_json  TEXT,
            created_at      TEXT DEFAULT (datetime('now'))
        );
    `);

    // Index for fast job lookups
    d.exec(`CREATE INDEX IF NOT EXISTS idx_results_job_id ON results(job_id);`);
    d.exec(`CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_history(created_at);`);

    // ─── Migration: Add entity_url column ─────────────────
    try { d.exec(`ALTER TABLE results ADD COLUMN entity_url TEXT;`); } catch (_) { /* column exists */ }
    try { d.exec(`ALTER TABLE audit_history ADD COLUMN entity_url TEXT;`); } catch (_) { /* column exists */ }
}

// ─── Job Operations ───────────────────────────────────────────

function createJob(id, hotels, checkIn, checkOut) {
    const d = getDb();
    const stmt = d.prepare(`
        INSERT INTO jobs (id, status, total, check_in, check_out)
        VALUES (?, 'PENDING', ?, ?, ?)
    `);
    stmt.run(id, hotels.length, checkIn, checkOut);
    return { id, status: "PENDING", total: hotels.length, completed: 0, failed: 0 };
}

function getJob(id) {
    const d = getDb();
    return d.prepare("SELECT * FROM jobs WHERE id = ?").get(id) || null;
}

function updateJobStatus(id, status) {
    const d = getDb();
    d.prepare(`
        UPDATE jobs SET status = ?, updated_at = datetime('now') WHERE id = ?
    `).run(status, id);
}

function incrementJobProgress(id, field) {
    const d = getDb();
    const col = field === "failed" ? "failed" : "completed";
    d.prepare(`
        UPDATE jobs SET ${col} = ${col} + 1, updated_at = datetime('now') WHERE id = ?
    `).run(id);
}

function getAllJobs() {
    const d = getDb();
    return d.prepare("SELECT * FROM jobs ORDER BY created_at DESC").all();
}

// ─── Result Operations ────────────────────────────────────────

function insertResult(jobId, data) {
    const d = getDb();
    const stmt = d.prepare(`
        INSERT INTO results (job_id, hotel_name, entity_url, check_in, check_out, status,
                             official_price, lowest_price, lowest_provider,
                             difference, providers_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
        jobId,
        data.hotelName,
        data.entityUrl || null,
        data.checkIn,
        data.checkOut,
        data.status,
        data.officialPrice || null,
        data.lowestCompetitorPrice || null,
        data.lowestCompetitorName || null,
        data.difference || null,
        JSON.stringify(data.providers || [])
    );
}

function getJobResults(jobId) {
    const d = getDb();
    return d.prepare("SELECT * FROM results WHERE job_id = ? ORDER BY id ASC").all(jobId);
}

// ─── Audit History Operations ─────────────────────────────────

function addToAuditHistory(data) {
    const d = getDb();
    const stmt = d.prepare(`
        INSERT INTO audit_history (hotel_name, entity_url, check_in, check_out, status,
                                   official_price, lowest_price, lowest_provider,
                                   difference, providers_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
        data.hotelName,
        data.entityUrl || null,
        data.checkIn,
        data.checkOut,
        data.status,
        data.officialPrice || null,
        data.lowestCompetitorPrice || null,
        data.lowestCompetitorName || null,
        data.difference || null,
        JSON.stringify(data.providers || [])
    );
}

function getHistory(limit = 200, offset = 0) {
    const d = getDb();
    return d.prepare(
        "SELECT * FROM audit_history ORDER BY created_at DESC LIMIT ? OFFSET ?"
    ).all(limit, offset);
}

function clearHistory() {
    const d = getDb();
    d.prepare("DELETE FROM audit_history").run();
    return { cleared: true };
}

function getHistoryCount() {
    const d = getDb();
    return d.prepare("SELECT COUNT(*) as count FROM audit_history").get().count;
}

// ─── Exports ──────────────────────────────────────────────────

module.exports = {
    getDb,
    createJob,
    getJob,
    updateJobStatus,
    incrementJobProgress,
    getAllJobs,
    insertResult,
    getJobResults,
    addToAuditHistory,
    getHistory,
    clearHistory,
    getHistoryCount,
};
