# Price Parity Arena (Google Hotels Intelligence)

A production-grade, real-time price parity monitoring tool that uses the **BrightData Google Hotels Dataset API** to capture, analyze, and visualize competitive intelligence. Built for scale with a sequential background queue, persistent SQLite storage, and a premium "Galaxy Night" Glassmorphism dashboard.

---

## 🚀 The Philosophy
> "Capture exactly what the customer sees, at the moment they see it."

This tool bypasses the fragility of traditional scrapers by leveraging **BrightData's residential proxy infrastructure**. It handles IP rotation, CAPTCHA solving, and browser fingerprinting automatically, allowing the backend to focus on parity business logic rather than browser maintenance.

---

## 🏗️ System Architecture

```mermaid
graph TD
    User((User)) -->|Input Hotel URLs| UI[Galaxy Night Dashboard]
    UI -->|POST /api/jobs| API[Express API Server]
    API -->|Enqueue| Queue[Sequential Background Queue]
    
    subgraph "Backend Orchestration"
        Queue -->|Process One-by-One| Worker[Job Worker]
        Worker -->|API Request| BD[BrightData Scraper]
        BD -->|Fetch Results| GHT[Google Hotels]
        BD -->|Price Data| Worker
        Worker -->|Analyze| Engine[Parity Engine]
        Engine -->|Sponsored Filter| Engine
        Engine -->|Status Determination| Worker
    end
    
    Worker -->|Save| DB[(SQLite Database)]
    UI -->|Poll Progress| API
    API -->|Read| DB
    DB -->|Results| UI
    
    UI -->|Export| CSV[CSV Report]
    UI -->|Download| SVG[SVG Card]
```

---

## 🛠️ Module Breakdown

### 1. **Core Orchestrator (`parity-google-only.js`)**
The central hub. It serves the dashboard, handles RESTful endpoints, manages job state, and initializes the background processing loop.

### 2. **Professional Scraper (`brightdata-scraper.js`)**
The production data layer. 
- Communicates with BrightData's **Google Hotels Dataset API**.
- Implements **jittered retry logic** and rate-limit handling.
- Validates Input URLs to ensure they follow the `google.com/travel/hotels/entity/` pattern.
- Normalizes raw API responses into a consistent internal `Provider` format.

### 3. **Queue Manager (`queue.js`)**
Ensures stability and stealth.
- Uses `p-queue` to enforce **concurrency: 1**.
- Processes batch jobs sequentially to mimic human behavior.
- Manages job persistent states (total, pending, completed, failed) in real-time.

### 4. **Business Logic Layer (`comparer.js`)**
Translates data into insights.
- **Sponsored Listing Filter**: Automatically strips paid placements (Add-ons) to prevent skewed parity audits.
- **Heuristic Comparison**: Compares the "Official Site" price against the lowest organic OTA price.

### 5. **Persistence Layer (`db.js`)**
A robust SQLite implementation (`parity.db`).
- **Audit History**: Every single check is logged permanently.
- **Entity Tracking**: Stores Google Entity URLs to allow for future re-auditing.
- **Schema Migration**: Automatically handles table creation and column updates.

---

## 📡 Modern API Contract

### Single Real-Time Check
- **`POST /check`**: Immediate analysis.
  ```json
  {
    "entityUrl": "https://www.google.com/travel/hotels/entity/ID/overview",
    "hotelName": "Optional Hotel Name",
    "checkIn": "2026-04-03",
    "checkOut": "2026-04-05"
  }
  ```

### Large-Scale Batch Jobs
- **`POST /api/jobs`**: Submits a list of hotels for background processing.
  ```json
  {
    "hotels": [{ "entityUrl": "...", "name": "..." }, ...],
    "checkIn": "YYYY-MM-DD",
    "checkOut": "YYYY-MM-DD"
  }
  ```
- **`GET /api/jobs/:id`**: Returns `{ total, completed, status }`.
- **`GET /api/reports/export/:id`**: Direct download of a full CSV breakdown.

---

## 🎨 Professional Features & UX

-   **Galaxy Night Theme**: A premium UI with dark grey gradients, subtle glows, and micro-animations.
-   **Unified Error System**: Uses a custom status map (`CONFIG_ERROR`, `INVALID_URL`, `CAPTCHA_DETECTED`, etc.) to show user-friendly error cards with actionable icons and descriptions—zero technical jargon.
-   **SVG Card Export**: Allows users to download a beautiful, high-resolution image of a parity breach card for instant sharing in reports.
-   **Audit Report CSV Export**: A dedicated "Download CSV" button in the Comparative Audit Report section that captures the entire visible history table into a spreadsheet.
-   **Batch Confirmation**: Interactive parsing of CSV/List inputs where users confirm the detected hotel names before starting the job.

---

## ⚙️ Setup Instructions

1.  **Environment Configuration**:
    Create a `.env` file in the root:
    ```env
    BRIGHTDATA_API_KEY=your_real_api_key_here
    ```

2.  **Dependencies**:
    ```bash
    npm install
    ```

3.  **Start Server**:
    ```bash
    node parity-google-only.js
    ```
    The dashboard will be available at `http://localhost:3000`.

---

## 📋 Comprehensive Feature List (Current)

✅ **High-Fidelity Scraping**: BrightData residential proxy integration.  
✅ **Stealth Batching**: Sequential queue prevents IP flagging.  
✅ **Audit Persistence**: 100% data retention in SQLite.  
✅ **Smart Filtering**: Automatic removal of sponsored OTA listings.  
✅ **Multi-Output**: Job CSV Reports + SVG Visual Cards + Global Audit CSV Export.  
✅ **Unified Status Engine**: Granular, non-technical error handling.  
✅ **Responsive UI**: Glassmorphism dashboard optimized for parity visibility.  
✅ **Entity URL Support**: Direct linkage to Google Travel entities.  
✅ **Live Results Streaming**: Incremental rendering (see data as it arrives).  

---

> [!IMPORTANT]
> This tool is strictly for professional revenue management. Ensure your usage of BrightData complies with their terms of service and Google's public data policies.

![Sample Report Audit](file:///home/abhishek/.gemini/antigravity/brain/2eb9eeaa-a3bc-4afd-8602-809cee4494b9/hotel_test_result_kiranshree_1772887831155.png)  
*Live Parity Audit Result - Mar 07, 2026*


