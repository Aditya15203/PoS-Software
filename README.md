# Aditya's POS & Retail Management System

An **offline-first, commercial-ready Point of Sale (POS), Inventory, and Retail Store Management System** built for retail shops, mini-malls, grocery stores, and supermarkets. Designed for instant local billing on Windows/Linux PCs with zero database setup, built-in role-based access control, Razorpay online payments (UPI QR/ID & Cards), GST-ready thermal receipts, Excel (CSV) reporting, and tamper-proof subscription licensing.

---

## Table of Contents

1. [Project Overview](#1-project-title--overview)
2. [Tech Stack & Architectural Rationale](#2-tech-stack--why-each-technology-was-used)
3. [Folder & Architecture Structure](#3-folder--architecture-structure)
4. [Complete Feature Breakdown](#4-complete-feature-breakdown-module-by-module)
5. [Installation & Setup Guide](#5-installation--setup-guide-step-by-step)
6. [Database Reset & Fresh Client Packaging Guide](#6-database-reset--fresh-client-packaging-guide)
7. [Default Login Credentials & Security Disclaimer](#7-default-login-credentials--security-disclaimer)

---

## 1. Project Title & Overview

**Aditya's POS** combines a fast counter-billing terminal with full back-office store analytics and self-service customer ordering in a single deployable application:

- **Offline-First Reliability:** Sales, inventory deductions, shifts, held bills, and receipts persist directly in a local SQLite database (`database/adityas-pos.db`) using Write-Ahead Logging (WAL) so counter operations stay instantaneous even without internet access.
- **Three Integrated Portals, One Unified Login:** Store Owners/Managers (`admin`), Counter Cashiers (`executive`), and Walk-in/Online Customers (`customer`) sign in from a single screen and are automatically routed to their permitted workspace (`/admin`, `/pos`, or `/shop`).
- **Single-Port Commercial Deployment:** When built for production (`npm run build` + `npm start`), the Express backend serves both the compiled React frontend (`/dist`) and `/api/*` endpoints together on **`http://localhost:4099`**.

---

## 2. Tech Stack & Why Each Technology Was Used

| Layer | Technology | Version / Module | Why It Was Chosen |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | **React** | `react` `^19.3.1` | Fast, component-based UI supporting separate Admin, Cashier, and Customer views from one codebase with clean state management. |
| **Bundler & Dev Server** | **Vite** | `vite` `^8.4.4` | Instant Hot Module Replacement (HMR) during development and compact production builds into `/dist`. |
| **Styling** | **Tailwind CSS** | `tailwindcss` `^4.3.5` | Responsive utility-first styling across desktop registers, tablets, and mobile screens, plus print styles for receipts. |
| **Backend Runtime** | **Node.js** | Built-in `node:sqlite`, `node:crypto` | Single-language full stack with zero native C++ addon compilation (`node:sqlite`), making client Windows installation frictionless. |
| **Web & API Server** | **Express.js** | `express` `^5.3.0` | Clean REST API routing, RBAC permission middleware, webhook raw-body handling, and single-port `/dist` + SPA fallback serving (`/{*splat}`). |
| **Database** | **SQLite (WAL Mode)** | `PRAGMA journal_mode = WAL` | Zero-latency embedded storage with automatic schema initialization, ACID transactions for stock + billing, and power-loss crash protection. |
| **Payments & QR** | **Razorpay SDK + `qrcode`** | `razorpay` `^2.9.8`, `qrcode` `^1.5.4` | Supports dynamic single-use UPI QR codes, VPA collect requests, online Credit/Debit Card checkout, and server-side HMAC-SHA256 verification. |
| **License Engine** | **SHA-256 Cryptography** | `node:crypto` (`timingSafeEqual`) | Offline-capable cryptographic key validation (`ADITYA-<PLAN>-<SERIAL>-<CODE>`) paired with single-use key tracking to prevent tampering or reuse. |

---

## 3. Folder & Architecture Structure

```text
adityas-pos/
├── .env                          # Active environment config (PORT=4099, Razorpay keys, currency)
├── .env.example                  # Template environment variables for new deployments
├── index.html                    # Vite HTML entry point
├── package.json                  # Scripts (dev, build, start, build:css) & dependencies
├── vite.config.js                # Vite config & /api dev proxy (-> http://localhost:4099)
│
├── database/                     # Auto-created SQLite persistence directory
│   ├── adityas-pos.db            # Primary relational SQLite database file
│   ├── adityas-pos.db-wal        # Write-Ahead Log (crash safety & concurrency)
│   └── adityas-pos.db-shm        # Shared memory index for WAL mode
│
├── dist/                         # Compiled production React bundle (served by Express on 4099)
│   ├── index.html
│   └── assets/
│
├── server/                       # Node.js / Express Backend
│   ├── index.js                  # Express app, RBAC middleware, API routes, & static /dist server
│   ├── db.js                     # SQLite WAL connection, schema/migrations, atomic billing & reports
│   ├── payments.js               # Razorpay Cash/UPI/Card integration & HMAC verification
│   ├── license.js                # SHA-256 formula license validator & generator helpers
│   ├── generateKey.js            # CLI script for generating customer renewal license keys
│   ├── loadEnv.js                # Loads .env automatically on server/CLI startup
│   └── seedData.js               # Default RBAC permissions, seed users, & sample historical sales
│
└── src/                          # React Frontend
    ├── main.jsx                  # React DOM entry point
    ├── App.jsx                   # Session bootstrap, role routing (/admin, /pos, /shop), license guard
    ├── index.css / output.css    # Tailwind CSS source & compiled stylesheet
    ├── api/
    │   └── client.js             # Relative /api/* HTTP client & backup downloader
    ├── data/
    │   └── initialData.js        # Currency/date formatters, default store profile, & sample catalog
    ├── utils/
    │   └── csvExport.js          # Shared RFC 4180 Excel (CSV) builder & browser exporter
    └── components/
        ├── AuthScreen.jsx        # Unified Sign In / Sign Up entry screen
        ├── AdminDashboard.jsx    # Daily KPIs, net profit, low-stock alerts, & quick actions
        ├── PosTerminal.jsx       # Fast billing counter, hold/resume bills, discounts, & customer tag
        ├── PaymentProcessorModal.jsx # Unified Cash, UPI QR/ID, & Razorpay Card checkout modal
        ├── ReceiptModal.jsx      # Print-ready GST bill with dynamic store details & footer
        ├── ShiftModal.jsx        # Start Shift opening drawer cash & Close Register reconciliation
        ├── AdminPinModal.jsx     # Admin Security PIN gate for counter discounts > 10%
        ├── InventoryManager.jsx  # SKU catalog, purchase/selling prices, GST %, & stock controls
        ├── DailySalesReport.jsx  # All Bills & Returns, date/staff filters, void/return, CSV export
        ├── StaffReconciliation.jsx # Staff-wise sales, cash drawer variance, & shift summary
        ├── ManageStaff.jsx       # Create cashiers, activate/deactivate access, reset passwords/PIN
        ├── CustomersDirectory.jsx # Customer search, demand-tier dropdown filters, & add customer
        ├── TransactionsHistory.jsx # Payment ledger across Cash, UPI, and Card references
        ├── CustomerPortal.jsx    # Customer self-service catalog, cart, & personal order history
        └── StoreSettingsPage.jsx # 4-tab Store, Razorpay Keys, Admin Security, & Backup/License hub
```

---

## 4. Complete Feature Breakdown (Module by Module)

### A. Role-Based Access Control (RBAC)
- **Unified Login & Registration (`AuthScreen.jsx`):** Single Sign In / Sign Up interface with backend-verified role recognition (`sessions` token auth). Users are strictly routed and guarded on both UI navigation and Express API middleware (`requireAuth`, `requirePermission`):
  - **Admin (`admin` -> `/admin`):** Full store control — Analytics Dashboard, POS Billing, Inventory & Pricing, All Bills & Returns, Staff Reconciliation, Manage Staff, Customers, Payment Transactions, and Store & Security Settings.
  - **Billing Staff (`executive` -> `/pos`):** Fast counter workspace only — Start/Close Shift, POS Billing, Hold/Resume Bills, and My Shift Bills. Cost prices, profit margins, inventory editing/deletion, staff controls, and store settings are strictly hidden and blocked by backend APIs.
  - **Customer (`customer` -> `/shop`):** Self-service product browsing, cart checkout (Cash option hidden; UPI/Card only), personal orders/receipts, and personal transaction log.

### B. Fast POS Billing & Counter Workflow
- **Shift Cash Drawer Control (`ShiftModal.jsx`):** Billing Staff must enter **Opening Cash in Drawer** when starting a shift (`POST /api/shifts/open`) and count **Closing Cash** at shift end (`POST /api/shifts/close`) to track expected vs. actual drawer balance.
- **Speedy Counter Entry (`PosTerminal.jsx`):** Instant product search by name or SKU, category filter pills, cart quantity controls, GST/tax calculation, and optional customer linking (Name / Mobile).
- **Controlled Discounts (`AdminPinModal.jsx`):** Cashiers can apply discounts up to **10%**; entering any discount above 10% triggers an **Admin Security PIN** verification modal (`POST /api/auth/verify-admin-pin`).
- **Hold / Park & Resume Bills:** Park an active customer cart (`held_bills` table) to serve the next buyer, then resume or remove parked bills anytime.
- **Atomic Billing & Receipts (`ReceiptModal.jsx`):** Completing payment creates the bill, updates shift totals, records payment references, and deducts item stock inside a single SQLite `BEGIN IMMEDIATE` transaction, then opens a print-ready thermal receipt showing store name, address, phone, GSTIN, itemized tax, payment mode, and custom footer.

### C. Payment Modes & Razorpay Gateway Integration
- **Unified Checkout (`PaymentProcessorModal.jsx` + `server/payments.js`):**
  - **Cash Register (Admin/Staff only):** Enter received cash to compute exact change due (`createCashPaymentAtomic`).
  - **UPI Payment (QR Code & UPI ID):** Generates single-use Razorpay QR codes (`initiateRazorpayUpi`) or VPA collect links, polls live payment status (`/api/payments/:id/status`), and supports Razorpay webhooks (`/api/webhooks/payments/upi`).
  - **Card Payment (Razorpay Secure Checkout):** Creates a Razorpay Order (`POST /api/payments/card/initiate`), opens the Razorpay encrypted Card Checkout modal with the active Key ID, and performs server-side **HMAC-SHA256 signature verification** (`POST /api/payments/card/verify`) before marking any order paid.
  - **Idempotency Protection:** Every checkout attempt uses a unique `Idempotency-Key` indexed in SQLite (`sales` and `payment_transactions`) to prevent duplicate charges or double bills.

### D. Inventory & Low-Stock Management
- **Catalog Control (`InventoryManager.jsx`):** Add new products, edit SKU, Category, Purchase Cost, Selling Price, GST/Tax %, and Low-Stock Alert Threshold.
- **Quick Stock Updates:** Adjust inventory on the fly (`-1`, `+1`, `+10`) and monitor low/out-of-stock alerts directly from the **Admin Dashboard** (`AdminDashboard.jsx`).

### E. Customer & Sales Analytics + 1-Click Excel (CSV) Export
- **Customer Demand Directory (`CustomersDirectory.jsx`):** Search by name, email, or phone, filter by **Demand Tier** (`High Demand`, `Growing Demand`, `New / Prospect`), **Category Bought**, **Minimum Orders**, and **Sort Order** backed by live SQLite aggregation queries.
- **All Bills, Returns & Void (`DailySalesReport.jsx`):** Filter sales by Date, Show All History, Staff/Counter, Status (`Completed`, `Partially Returned`, `Returned`, `Voided`), or search query. Admins can void wrong bills or process partial/full item returns (`POST /api/sales/:id/return`, `POST /api/sales/:id/void`), automatically restoring returned quantities back into product stock.
- **1-Click Export to Excel (CSV) (`src/utils/csvExport.js`):**
  - Exports the **currently filtered bills** visible on screen into `sales-report-YYYY-MM-DD.csv` (with UTF-8 BOM and RFC 4180 comma/quote escaping for clean double-click opening in Microsoft Excel and Google Sheets).
  - Columns exported: `Bill ID`, `Date & Time`, `Customer Name`, `Customer Phone`, `Items Summary`, `Subtotal`, `Tax / GST`, `Total Amount`, `Payment Mode`, and `Status`.
- **Staff Cash Reconciliation (`StaffReconciliation.jsx`):** Tracks each cashier's bills count, cash collected, online/UPI collected, shift opening/closing cash, and cash shortage/excess.

### F. Store & Security Settings (`StoreSettingsPage.jsx`)
A 4-tab Admin configuration center:
1. **Store & Receipt Details:** Update Store Name, Address, Phone, GST Number (GSTIN), Default Tax Rate (%), and Receipt Footer (reflected on all printed bills), or **Reset Sample Store Data**.
2. **Payment Gateway (Razorpay):** Enter Razorpay Key ID & masked Key Secret (with Show/Hide toggle) directly from the UI to switch between Test (`rzp_test_...`) and Live (`rzp_live_...`) modes without editing `.env`, or clear to fall back to `.env`.
3. **Admin Security:** Change the logged-in Admin's login password (`POST /api/admin/change-password`) and update the counter **Admin Security PIN** (`PUT /api/admin/security-pin`).
4. **Store Backup & License:**
   - **Download Store Backup:** Runs `PRAGMA wal_checkpoint(TRUNCATE)` via `GET /api/admin/backup` and downloads `adityas-pos-backup-YYYY-MM-DD.db` for disaster recovery.
   - **Download Sales Excel Report (CSV):** Exports all sales transactions into Excel-ready CSV (`sales-report-YYYY-MM-DD.csv`), accompanied by clear shopkeeper guidance distinguishing `.db` system backups from `.csv` Excel reports.

### G. Tamper-Proof Subscription & License Protection
- **Automatic Enforcement (`server/db.js`, `server/index.js`, `App.jsx`):**
  - Displays an amber renewal warning banner when `daysRemaining <= 7`.
  - Locks new bill creation (`HTTP 402` on checkout endpoints + lock screen UI) if expired, while keeping existing reports, inventory, backups, and Admin Settings accessible.
- **Cryptographic Key Verification (`server/license.js`):**
  - Validates keys of format `ADITYA-<PLAN>-<SERIAL>-<CODE>`, where `<PLAN>` is `30D` (+30 days), `180D` (+180 days), or `365D` (+365 days), and `<CODE>` is the 6-character uppercase SHA-256 hex prefix of `PLAN + "-" + SECRET_SALT + "-" + SERIAL` (`ADITYA_POS_SECRET_2026` by default, or `process.env.POS_LICENSE_SECRET`).
  - Rejects invalid keys with `"Invalid license key. Please contact support for a valid renewal key."`, blocks manual expiry modification via `/api/settings`, and stores redeemed keys in `used_license_keys` so the same key can never be reused twice.

---

## 5. Installation & Setup Guide (Step-by-Step)

### Prerequisites
- **Node.js v22.0 or higher** (required for built-in `node:sqlite` and `process.loadEnvFile`)
- **npm** (bundled with Node.js)

### Step 1: Install Dependencies & Configure `.env`
```powershell
npm install
```
Copy `.env.example` to `.env` (if `.env` is not already present) and confirm port `4099`:
```env
PORT=4099

# Razorpay Payment Gateway (UPI QR/VPA & Card Secure Checkout)
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
RAZORPAY_WEBHOOK_SECRET=
UPI_CURRENCY=INR
CARD_CURRENCY=INR
```

### Option A: For Developers (Development Mode)
Runs the Express API server on port `4099` and the Vite React dev server on `http://localhost:5173` (proxying `/api` requests automatically to `http://localhost:4099`):
```powershell
npm run dev
```
> Optional standalone CSS build script: `npm run build:css` (outputs `src/output.css`).

### Option B: For Commercial Deployment (Production Single-Port Mode)
1. Build the optimized React frontend into `/dist`:
   ```powershell
   npm run build
   ```
2. Start the unified production server (serves both `/dist` and `/api` on port `4099`):
   ```powershell
   npm start
   ```
   *(You can also run `npm run server` directly once `/dist` is built.)*
3. Open your browser to **`http://localhost:4099`**. Client-side routes (`/admin`, `/pos`, `/shop`) work cleanly even on direct browser refresh.

### Windows 1-Click Startup Setup (`.bat` Launcher)
For non-technical shopkeepers on Windows, create a file named `Start-Adityas-POS.bat` in the project root with the following contents and pin a shortcut to the Desktop:

```bat
@echo off
title Aditya's POS Server (Port 4099)
cd /d "%~dp0"
echo Starting Aditya's POS...
if not exist "dist\index.html" (
  echo Building storefront UI for first-time launch...
  call npm run build
)
start "" http://localhost:4099
call npm start
pause
```
Double-clicking `Start-Adityas-POS.bat` starts the backend + frontend server on `http://localhost:4099` and launches the POS automatically in the default browser.

---

## 6. Database Reset & Fresh Client Packaging Guide

### Packaging a Clean Database for a New Retail Client
When onboarding a new shopkeeper and removing test/demo records:

1. **Customize Initial Seed Data (Optional):**
   - Edit default Store Name, Address, Phone, GSTIN, Receipt Footer, and starter products in [src/data/initialData.js](./src/data/initialData.js).
   - Edit default Admin/Staff/Customer credentials or clear `INITIAL_HISTORICAL_SALES` in [server/seedData.js](./server/seedData.js) (for an empty sales ledger on day 1, set `INITIAL_HISTORICAL_SALES = []`).
2. **Stop the Running Server** (`Ctrl + C` in the terminal).
3. **Clear the `/database` Directory:**
   Delete the existing database files so SQLite initializes cleanly on next launch:
   ```powershell
   Remove-Item -Force database\adityas-pos.db, database\adityas-pos.db-wal, database\adityas-pos.db-shm -ErrorAction SilentlyContinue
   ```
4. **Rebuild & Start:**
   ```powershell
   npm run build
   npm start
   ```
   A fresh `database/adityas-pos.db` with WAL mode enabled and your configured seed settings will be created automatically.

> **Tip:** To reset only catalog, sales, shifts, and store details back to defaults *while keeping user logins and license state intact*, Admins can also click **Reset Sample Store Data** inside **Store & Security Settings -> Store & Receipt Details**.

### Generating Subscription License Keys (`server/generateKey.js`)
Whenever a retail customer purchases or renews a plan (`30D`, `180D`, or `365D`), run the CLI key generator from your terminal:

```powershell
# 30-day renewal key (auto-generated serial if omitted)
node server/generateKey.js 30D

# 180-day renewal key with custom customer/invoice serial
node server/generateKey.js 180D SHOP01

# 365-day annual renewal key
node server/generateKey.js 365D CUST104
```

Example output:
```text
========================================
Aditya's POS — License Key Generator
========================================
Plan Duration : 365D (365 days)
Serial        : CUST104
License Key   : ADITYA-365D-CUST104-XXXXXX
========================================
```
> Keep `server/generateKey.js` and `POS_LICENSE_SECRET` (if customized in `.env`) private to the software vendor—only deliver the generated `ADITYA-...` key string to the customer.

---

## 7. Default Login Credentials & Security Disclaimer

All roles sign in through the same unified Sign In screen (`http://localhost:4099`):

| Role | Email | Default Password | Workspace Route | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Admin (Owner)** | `aditya1515@gmail.com` | `7905` | `/admin` | Full store management, pricing, reports, staff, & settings |
| **Billing Staff (Executive)** | `staff@freshmart.pos` | `staff123` | `/pos` | Counter billing terminal, cash drawer shifts, & hold bills |
| **Customer** | `customer@freshmart.pos` | `customer123` | `/shop` | Self-service shopping catalog & personal order history |

- **Default Admin Security PIN (Counter Override for >10% Discounts):** `1234` *(configurable via `DEFAULT_ADMIN_PIN` before first boot or in Store & Security Settings -> Admin Security / Manage Staff)*.
- **Override Seed Passwords via `.env` (Optional before first boot):** `SEED_ADMIN_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_CUSTOMER_PASSWORD`.

> **Security Disclaimer:** Change the default Admin password (`7905`) and Admin Security PIN (`1234`) immediately after first login inside **Store & Security Settings -> Admin Security**, deactivate or update demo staff/customer credentials, and replace Razorpay test credentials (`rzp_test_...`) with your verified Live keys before going live in production.
