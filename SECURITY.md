# Samanvaya Ecosystem — Security Hardening Guide

## Protections Already Implemented
1. **Atomic OTP Brute-Force Lockout (Redis)** — CSPRNG 6-digit OTPs stored as HMAC-SHA256 hashes; `60s` resend cooldown; `4` failed attempts → **4-minute lockout** → repeat failure → **30-minute lockout**.
2. **No Raw Card / CVV Storage** — Only `payment_gateway_ref` (Razorpay) is accepted; webhook signatures use `crypto.timingSafeEqual`.
3. **Immutable Root Master Admin** — `prevent_root_admin_delete` PostgreSQL trigger + API guard prevent deleting the root admin even after role transfer.
4. **Password Hashing** — `crypto.scryptSync` with per-user random 16-byte salt and timing-safe comparison.
5. **Global Rate Limiting & Payload Caps** — Redis per-IP rate limiting (`120 req/min`), `1 MB` max body size, Helmet security headers, and strict `CORS_ORIGINS` allowlist in `samanvaya-admin-backend`.
6. **Zero Stack-Trace Leakage** — Global error handler hides internal DB/runtime details on `500` responses.
7. **Atomic Stock Deduction & Ledger Integrity** — `POST /v1/customer/orders` decrements stock transactionally; `POST /v1/driver/orders/:id/deliver` writes `finance_ledger` in a single SQL transaction.
8. **Masked Bank Data & Audit Logs** — Only `account_last4` is returned on reads; updates require dual Phone + Email OTP; every admin decision is logged in `admin_audit_logs`.

## Mandatory Before Going Public (Production)
- Set `NODE_ENV=production` on every backend (automatically disables `devOtp`).
- Generate unique 64-char random secrets for `JWT_SECRET` and `OTP_HMAC_SECRET`.
- Put all 4 backends behind **HTTPS/TLS** (Nginx / Caddy / Cloudflare) and set `CORS_ORIGINS` to your real domains.
- Replace the placeholder `sha256` bank account encryption in `samanvaya-admin-backend` with **AES-256-GCM + KMS** key management.
- Do **not** expose ports `5432` (PostgreSQL) or `6379` (Redis) to the public internet.
