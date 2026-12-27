# Samanvaya Ecosystem — Step-by-Step Setup & Launch Requirements

Everything you need to run the 4-app marketplace locally today (**₹0**) and take it live later.

---

## Part 1 — Run Locally Today (Zero Cost)

### Prerequisites
- **Docker Desktop** installed and running
- *(Optional, only if running without Docker)*: **Node.js 22+**

### Step 1: Start All 10 Services
Open PowerShell in this folder and run:
```powershell
cd c:\Users\PC\Downloads\dhanuuuu
docker compose up -d --build
```
This starts **PostgreSQL 16**, **Redis 7**, all **4 backends**, and all **4 frontends**.

### Step 2: Open the 4 Apps
| App | Frontend URL | API Health Check |
| :--- | :--- | :--- |
| **Samanvaya — Master Admin** | http://localhost:5173 | http://localhost:4000/health |
| **Arvaya — Customer** | http://localhost:5174 | http://localhost:4100/health |
| **Artha — Merchant** | http://localhost:5175 | http://localhost:4200/health |
| **Sampada — Delivery Partner** | http://localhost:5176 | http://localhost:4300/health |

### Step 3: Test End-to-End (No Paid API Keys Needed)
In dev mode (`NODE_ENV !== "production"`), `/otp/request` returns `devOtp` in the JSON response so you can test every OTP flow for **₹0**:
1. **Artha (`:5175`):** Register a store (select `store_type`). It starts as `PENDING`.
2. **Sampada (`:5176`):** Register a driver. It starts as `PENDING`.
3. **Samanvaya (`:5173`):** Approve both the Merchant and Driver.
4. **Artha (`:5175`):** Log in, open the store, and add at least 1 item.
5. **Arvaya (`:5174`):** Sign up / log in, pick the approved store, add the item to cart, and place an order.
6. **Artha (`:5175`):** Mark the order as **Packed**.
7. **Sampada (`:5176`):** Claim & confirm pickup → complete delivery (OTP for prepaid, or Cash/UPI for COD).
8. **Samanvaya (`:5173`):** Refresh **Finance & Bank** — the order, commission, merchant net, and driver fee appear automatically.

### Step 4: Stop When Done
```powershell
docker compose down
```

---

## Part 2 — Required Before Going Live (Production)

1. **Domain & HTTPS Hosting:** Deploy behind TLS (Nginx / Caddy / Cloudflare) and set `CORS_ORIGINS` to your real domains.
2. **Environment Secrets:**
   - Set `NODE_ENV=production` on all 4 backends (disables `devOtp`).
   - Generate unique 64-character random secrets for `JWT_SECRET` and `OTP_HMAC_SECRET`.
3. **External Accounts & Keys:**
   - **SMS OTP:** `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`
   - **Email OTP:** `RESEND_API_KEY`, `EMAIL_FROM`
   - **Payments:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - **Maps / GPS:** Google Maps or Mapbox API key (optional for live map tracking)
   - **Image Storage:** S3 / Cloudflare R2 / GCS bucket for real product & store photos
   - **Push Notifications:** Firebase Cloud Messaging (FCM) / APNs keys
4. **Security & Legal:**
   - Close database (`5432`) and Redis (`6379`) ports from the public internet.
   - Replace the placeholder bank-account hash with **AES-256-GCM + KMS** encryption.
   - Review the draft **Privacy Policy**, **Terms of Service**, and **GST invoice rules** in [`DEV_SANDBOX.md`](DEV_SANDBOX.md) with legal counsel.
