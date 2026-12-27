<div align="center">

# Samanvaya Ecosystem

### One Ecosystem. Four Apps. Connected Commerce.

A connected hyperlocal Indian Kirana marketplace comprising four purpose-built applications sharing a single PostgreSQL source of truth and Redis coordination layer.

<p>
  <img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=node.js&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Fastify 5" src="https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white" />
  <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" />
  <img alt="PostgreSQL 16" src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white" />
  <img alt="Redis 7" src="https://img.shields.io/badge/Redis-7-DC382D?style=flat-square&logo=redis&logoColor=white" />
</p>

<p>
  <a href="#four-app-ecosystem">Applications</a> &bull;
  <a href="#architecture">Architecture</a> &bull;
  <a href="#end-to-end-commerce-journey">Order Lifecycle</a> &bull;
  <a href="#store-categories">Store Types</a> &bull;
  <a href="#feature-matrix">Feature Matrix</a> &bull;
  <a href="#developer-onboarding">Getting Started</a> &bull;
  <a href="#roadmap">Roadmap</a>
</p>

</div>

---

## Four-App Ecosystem

Each role has its own dedicated application, visual identity, and route surface while operating on the same `merchants`, `drivers`, `store_items`, `orders`, and `finance_ledger` records.

| Application | Role | Brand Direction | Backend Port | Frontend Port | Directory |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Samanvaya** | Master Admin | Navy `#0B1F3A` &amp; Cobalt `#2563EB` | `:4000` | `:5173` | `samanvaya-admin-*` |
| **Arvaya** | Customer | Forest `#173E32`, Lime `#C5E86C` &amp; Cream `#F8F5ED` | `:4100` | `:5174` | `arvaya-customer-*` |
| **Artha** | Merchant | Deep Teal `#0F3D3E` &amp; Warm Off-white `#F7F6F2` | `:4200` | `:5175` | `artha-merchant-*` |
| **Sampada** | Delivery Partner | Dark Ink `#0F172A` &amp; Cobalt `#1D4ED8` | `:4300` | `:5176` | `sampada-driver-*` |

> **Naming note:** **Arvaya** is the official customer application name.

---

## Architecture

All four applications are independently deployable Fastify + React services backed by a single PostgreSQL 16 database and Redis 7 instance (for atomic OTP lockouts, session revocation, and short-TTL dashboard caching).

```mermaid
flowchart TB
    subgraph Clients["Frontend Applications (React 18 + Vite 6 + Tailwind)"]
        ADM_UI["Samanvaya Admin\n:5173"]
        CUS_UI["Arvaya Customer\n:5174"]
        MER_UI["Artha Merchant\n:5175"]
        DRV_UI["Sampada Driver\n:5176"]
    end

    subgraph Services["Backend Services (Node.js 24 + Fastify 5 + TypeScript)"]
        ADM_API["samanvaya-admin-backend\n:4000"]
        CUS_API["arvaya-customer-backend\n:4100"]
        MER_API["artha-merchant-backend\n:4200"]
        DRV_API["sampada-driver-backend\n:4300"]
    end

    subgraph Shared["Shared Infrastructure (docker-compose.yml)"]
        PG[("PostgreSQL 16\nadmins · merchants · drivers\ncustomers · store_items\norders · finance_ledger · audit")]
        RD[("Redis 7\nAtomic OTP · Lockouts\nJWT Sessions · Finance Cache")]
    end

    ADM_UI --> ADM_API
    CUS_UI --> CUS_API
    MER_UI --> MER_API
    DRV_UI --> DRV_API

    ADM_API --> PG
    CUS_API --> PG
    MER_API --> PG
    DRV_API --> PG

    ADM_API --> RD
    CUS_API --> RD
    MER_API --> RD
    DRV_API --> RD
```

---

## End-to-End Commerce Journey

Every order shares one immutable `orders.id` across all four apps.

```mermaid
flowchart LR
    M1["Merchant registers\n(Artha)"] --> A1["Admin reviews\n(Samanvaya)"]
    A1 -->|Approved| M2["Store opens &\nlists items (Artha)"]
    M2 --> C1["Customer browses\n& orders (Arvaya)"]
    C1 -->|"<= 120s, non-COD"| CX["Cancelled\n(Arvaya)"]
    C1 --> M3["Order packed\n(Artha)"]
    M3 --> D1["Driver claims &\npicks up (Sampada)"]
    D1 --> D2{"Payment Mode"}
    D2 -->|Prepaid UPI / Card| D3["Verify Customer\n6-digit OTP"]
    D2 -->|COD| D4["Record CASH\nor UPI settled"]
    D3 --> L1["DELIVERED +\nAtomic Ledger Write"]
    D4 --> L1
    L1 --> S1["Admin, Merchant &\nDriver Finance Updated"]
```

**Core invariants enforced at the API/DB layer:**
- **Root authority:** `admins.is_root_admin = true` is protected from deletion by both the API and a PostgreSQL trigger (`prevent_root_admin_delete`).
- **Merchant boundary:** Artha can mark orders `ORDER_PACKED`, never `DELIVERED`.
- **Driver boundary:** Once Sampada claims and picks up an order, pickup state cannot be reverted.
- **No double-counting COD/UPI:** `finance_ledger` stores `chosen_mode` (`COD`) separately from `settled_via` (`CASH` or `UPI`). COD paid via UPI is summed strictly in UPI totals.
- **Transactional settlement:** `POST /v1/driver/orders/:id/deliver` updates the order, writes Platform / Commission / Merchant / Driver ledger rows inside a single SQL transaction, and invalidates `samanvaya:admin:finance:summary:v1` in Redis.

---

## Store Categories

Merchants select one primary `store_type` centrally stored on `merchants` and shared across all four apps:

| Enum Value | Display Label | Usage Across Apps |
| :--- | :--- | :--- |
| `GENERAL_KIRANA` | General / Kirana | Required on Artha signup · Filterable in Samanvaya &amp; Arvaya · Shown on Sampada pickup |
| `FLOWER_SHOP` | Flower shop | Required on Artha signup · Filterable in Samanvaya &amp; Arvaya · Shown on Sampada pickup |
| `MEDICAL_PHARMACY` | Medical / Pharmacy | Required on Artha signup · Filterable in Samanvaya &amp; Arvaya · Shown on Sampada pickup |
| `HOTEL_RESTAURANT` | Hotel / Restaurant | Required on Artha signup · Filterable in Samanvaya &amp; Arvaya · Shown on Sampada pickup |

Approved merchants can submit a change request via `PATCH /v1/merchant/store/type-request` (`requested_store_type`) for **Samanvaya** review.

> **Policy guardrail:** Category-specific ordering rules (such as prescription validation for `MEDICAL_PHARMACY`) are intentionally **not** enabled by selecting a store type.

---

## Feature Matrix

Status key: **Implemented** = live route/UI wired · **Partial** = core built, external provider/UI polish pending · **Planned** = not yet implemented.

| Capability | Samanvaya (Admin) | Arvaya (Customer) | Artha (Merchant) | Sampada (Driver) | Status |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Registration &amp; Auth | Signup, Login, Forgot Password | Signup, Login, 30-day JWT | Signup (approval gate), Login | Signup (approval gate), Phone OTP | Implemented |
| OTP Policy (4 retries → 4m → 30m) | Redis atomic | Redis atomic | Basic Redis OTP | Basic Redis OTP | Partial |
| Merchant &amp; Driver Approval | Accept / Reject / Delete + Audit | — | Blocked until approved | Blocked until approved | Implemented |
| Store Type Selection &amp; Filter | Filter &amp; review queue | Filter store listing | Required on signup + change request | Shown on pickup | Partial (backend done) |
| Product Catalog &amp; Inventory | — | Browse store items | Add / list / delete items | — | Implemented |
| Order Lifecycle | Audit &amp; finance oversight | Place &amp; cancel (120s, non-COD) | Mark `ORDER_PACKED` | Pickup &amp; deliver | Implemented |
| Delivery OTP Verification | — | Generated for non-COD | — | Verified on deliver | Implemented |
| Loyalty (10th free deliv. / 11th 8%) | — | Computed server-side on order | — | — | Implemented |
| Payments (Razorpay UPI / Card) | — | Helper module (`razorpay.ts`) | — | — | Partial (webhook pending) |
| Financial Ledger &amp; COD/UPI Split | Cached summary &amp; commissions | — | Today/Week/Month/Year | Today/Week/Month/Year | Implemented |
| SMS / Email Dispatch (MSG91 / Resend) | Helper module (`notifications.ts`) | Stubbed | Stubbed | Stubbed | Partial |
| Live GPS Maps &amp; Disputes | Planned | Planned | Planned | Planned | Planned |

---

## Developer Onboarding

### Prerequisites
- **Node.js** `>= 22` (verified on `v24.14.1`)
- **Docker** (for PostgreSQL 16 &amp; Redis 7)

### Repository Structure
```text
.
├── docker-compose.yml            # PostgreSQL 16 + Redis 7 with auto schema init
├── samanvaya-admin-backend/      # Fastify 5 API (:4000) + SQL schema & notification helpers
├── samanvaya-admin-frontend/     # React + Vite + Tailwind Admin Console (:5173)
├── arvaya-customer-backend/      # Fastify 5 API (:4100) + Razorpay helpers
├── arvaya-customer-frontend/     # React + Vite + Tailwind Customer App (:5174)
├── artha-merchant-backend/       # Fastify 5 API (:4200)
├── artha-merchant-frontend/      # React + Vite + Tailwind Merchant App (:5175)
├── sampada-driver-backend/       # Fastify 5 API (:4300)
└── sampada-driver-frontend/      # React + Vite + Tailwind Driver App (:5176)
```

### 1. Start the Entire Ecosystem (One Command)
```powershell
docker compose up -d --build
```
This boots **PostgreSQL 16**, **Redis 7**, all **4 backends**, and all **4 frontends** together with auto-initialized schemas.

### Localhost Links

| App | Frontend URL | Backend API | Health Check |
| :--- | :--- | :--- | :--- |
| **Samanvaya — Master Admin** | http://localhost:5173 | http://localhost:4000 | http://localhost:4000/health |
| **Arvaya — Customer** | http://localhost:5174 | http://localhost:4100 | http://localhost:4100/health |
| **Artha — Merchant** | http://localhost:5175 | http://localhost:4200 | http://localhost:4200/health |
| **Sampada — Delivery Partner** | http://localhost:5176 | http://localhost:4300 | http://localhost:4300/health |
| **PostgreSQL 16** | — | `localhost:5432` | DB: `arvaya_prod` |
| **Redis 7** | — | `localhost:6379` | — |

### 2. Configure Environment
Copy `.env.example` to `.env` inside each backend and frontend folder and supply your secrets (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `OTP_HMAC_SECRET`, and optional `MSG91_*`, `RESEND_*`, `RAZORPAY_*` keys).

### 3. Run Locally
```powershell
# Backends
cd samanvaya-admin-backend  ; npm install ; npm run dev   # :4000
cd arvaya-customer-backend  ; npm install ; npm run dev   # :4100
cd artha-merchant-backend   ; npm install ; npm run dev   # :4200
cd sampada-driver-backend   ; npm install ; npm run dev   # :4300

# Frontends
cd samanvaya-admin-frontend ; npm install ; npm run dev   # :5173
cd arvaya-customer-frontend ; npm install ; npm run dev   # :5174
cd artha-merchant-frontend  ; npm install ; npm run dev   # :5175
cd sampada-driver-frontend  ; npm install ; npm run dev   # :5176
```

### 4. Verify Production Builds
All 8 projects pass strict TypeScript compilation and Vite bundling:
```powershell
# Backends: tsc -p tsconfig.json
# Frontends: tsc -b && vite build
npm run build
```

---

## Shared Data & Security Boundaries

- **No raw card storage:** Card numbers, CVVs, and card photos are never stored. Use `payment_gateway_ref` from [`arvaya-customer-backend/src/lib/razorpay.ts`](arvaya-customer-backend/src/lib/razorpay.ts).
- **Secrets &amp; OTPs:** OTPs are CSPRNG-generated and stored exclusively as HMAC-SHA256 hashes in Redis with TTL.
- **Masked bank accounts:** Admin bank reads return only `account_last4`; updates require dual Phone + Email OTP verification.
- **Audit trail:** Every Driver/Merchant approval decision and Admin role transfer writes a row to `admin_audit_logs`.

---

## Roadmap

- [x] Shared PostgreSQL schema with root-admin delete protection trigger
- [x] All 4 backends (`samanvaya`, `arvaya`, `artha`, `sampada`) building cleanly
- [x] All 4 dynamic frontends (zero mock data) building cleanly
- [x] Transactional `finance_ledger` writes on delivery completion
- [x] Centralized `store_type` support across schema and all 4 backends
- [x] Docker Compose for PostgreSQL 16 &amp; Redis 7
- [x] Native-fetch helper modules for MSG91 SMS, Resend Email, and Razorpay
- [ ] Mount Razorpay webhook route for prepaid capture &amp; automated 2-min cancel refunds
- [ ] Extend full 4-retry / 4m / 30m Redis OTP lockout helper to Artha &amp; Sampada
- [ ] Bind `store_type` dropdowns and filters inside the 4 frontends
- [ ] Live GPS tracking / WebSockets, object storage for item photos, and dispute management

---

<div align="center">
  <sub>Built for the <strong>Samanvaya Ecosystem</strong> — Samanvaya &bull; Arvaya &bull; Artha &bull; Sampada</sub>
</div>
