import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import { Pool } from "pg";
import { Redis } from "ioredis";
import { z } from "zod";

const PORT = Number(process.env.PORT ?? 4200);
const SESSION_DAYS = Number(process.env.MERCHANT_SESSION_DAYS ?? 4);
const OTP_SECRET = process.env.OTP_HMAC_SECRET ?? "dev-change-me-in-production-secret";
const app = Fastify({ logger: true });

const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379");

await app.register(helmet);
await app.register(cors, { origin: true, credentials: true });
await app.register(jwt, { secret: process.env.JWT_SECRET ?? "dev-change-me-in-production-jwt" });

const authenticate = async (req: any, reply: any) => {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({ error: "Unauthorized" });
  }
};

const hmacOtp = (id: string, otp: string) =>
  crypto.createHmac("sha256", OTP_SECRET).update(`${id}:${otp}`).digest("hex");

app.get("/health", async () => ({ status: "ok", service: "artha-merchant-backend" }));

const STORE_TYPES = ["GENERAL_KIRANA", "FLOWER_SHOP", "MEDICAL_PHARMACY", "HOTEL_RESTAURANT"] as const;

// 1. Merchant Signup (submits for Samanvaya Admin approval; cannot log in until approved)
app.post("/v1/merchant/auth/signup", async (req, reply) => {
  const body = z.object({
    storeName: z.string().min(2).max(120),
    ownerName: z.string().min(2).max(100),
    email: z.string().email(),
    phone: z.string().min(8).max(20),
    storeType: z.enum(STORE_TYPES),
  }).parse(req.body);

  const { rows } = await db.query(
    `INSERT INTO merchants (store_name, owner_name, email, phone, store_type, approval_status)
     VALUES ($1, $2, $3, $4, $5, 'PENDING')
     RETURNING id, store_name, owner_name, email, phone, store_type, approval_status, created_at`,
    [body.storeName, body.ownerName, body.email.toLowerCase(), body.phone, body.storeType],
  );
  return reply.code(201).send({ merchant: rows[0], message: "Submitted for Admin approval" });
});

// Approved merchant can request a store type change (reviewed by Samanvaya)
app.patch("/v1/merchant/store/type-request", { preHandler: [authenticate] }, async (req: any) => {
  const { requestedStoreType } = z.object({ requestedStoreType: z.enum(STORE_TYPES) }).parse(req.body);
  const { rows } = await db.query(
    `UPDATE merchants SET requested_store_type = $1 WHERE id = $2
     RETURNING id, store_name, store_type, requested_store_type`,
    [requestedStoreType, req.user.sub],
  );
  return rows[0];
});

// 2. OTP request & Login (requires Admin approval; 4-day session)
app.post("/v1/merchant/otp/request", async (req, reply) => {
  const { identifier } = z.object({ identifier: z.string().min(3) }).parse(req.body);
  const key = `artha:merchant:otp:${identifier.trim().toLowerCase()}`;
  const otp = crypto.randomInt(100000, 1000000).toString();
  await redis.set(`${key}:hash`, hmacOtp(identifier.trim().toLowerCase(), otp), "EX", 300);
  // In non-production sandbox mode, return devOtp so testing costs ₹0
  return reply.send({
    ok: true,
    expiresInSeconds: 300,
    ...(process.env.NODE_ENV !== "production" ? { devOtp: otp } : {}),
  });
});

app.post("/v1/merchant/auth/login", async (req, reply) => {
  const body = z.object({
    email: z.string().email(),
    phone: z.string().min(8).max(20),
    emailOtp: z.string().regex(/^\d{6}$/),
    phoneOtp: z.string().regex(/^\d{6}$/),
  }).parse(req.body);

  const [emailHash, phoneHash] = await Promise.all([
    redis.get(`artha:merchant:otp:${body.email.toLowerCase()}:hash`),
    redis.get(`artha:merchant:otp:${body.phone}:hash`),
  ]);
  if (emailHash !== hmacOtp(body.email.toLowerCase(), body.emailOtp) || phoneHash !== hmacOtp(body.phone, body.phoneOtp)) {
    return reply.code(400).send({ error: "Invalid or expired OTP" });
  }

  const { rows } = await db.query(
    `SELECT id, store_name, approval_status, is_open FROM merchants WHERE lower(email) = $1 AND phone = $2`,
    [body.email.toLowerCase(), body.phone],
  );
  const merchant = rows[0];
  if (!merchant) return reply.code(404).send({ error: "Merchant not found" });
  if (merchant.approval_status !== "APPROVED") {
    return reply.code(403).send({ error: `Cannot login until approved (status: ${merchant.approval_status})` });
  }

  const jti = crypto.randomUUID();
  const token = app.jwt.sign({ sub: merchant.id, role: "MERCHANT", jti }, { expiresIn: `${SESSION_DAYS}d` });
  await redis.set(`artha:merchant:session:${jti}`, merchant.id, "EX", SESSION_DAYS * 86400);
  return reply.send({ token, merchant, sessionDays: SESSION_DAYS });
});

// 3. Store Open / Close Toggle
app.patch("/v1/merchant/store/status", { preHandler: [authenticate] }, async (req: any) => {
  const { isOpen } = z.object({ isOpen: z.boolean() }).parse(req.body);
  const { rows } = await db.query(
    `UPDATE merchants SET is_open = $1 WHERE id = $2 RETURNING id, store_name, is_open`,
    [isOpen, req.user.sub],
  );
  return rows[0];
});

// 4. Inventory / Item Management
app.get("/v1/merchant/items", { preHandler: [authenticate] }, async (req: any) => {
  const { rows } = await db.query(
    `SELECT id, name, description, photo_url, price_paise::text, stock_qty, is_active
     FROM store_items WHERE merchant_id = $1 ORDER BY created_at DESC`,
    [req.user.sub],
  );
  return { items: rows };
});

app.post("/v1/merchant/items", { preHandler: [authenticate] }, async (req: any, reply) => {
  const body = z.object({
    name: z.string().min(2).max(120),
    description: z.string().min(2).max(500),
    photoUrl: z.string().url().optional(),
    pricePaise: z.number().int().nonnegative(),
    stockQty: z.number().int().nonnegative(),
  }).parse(req.body);

  const { rows } = await db.query(
    `INSERT INTO store_items (merchant_id, name, description, photo_url, price_paise, stock_qty)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id, name, description, photo_url, price_paise::text, stock_qty, is_active`,
    [req.user.sub, body.name, body.description, body.photoUrl ?? null, body.pricePaise, body.stockQty],
  );
  return reply.code(201).send(rows[0]);
});

app.delete("/v1/merchant/items/:id", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  await db.query(`DELETE FROM store_items WHERE id = $1 AND merchant_id = $2`, [id, req.user.sub]);
  return reply.send({ ok: true });
});

// 5. Orders Queue (Merchant can mark ORDER_PACKED — never DELIVERED)
app.get("/v1/merchant/orders", { preHandler: [authenticate] }, async (req: any) => {
  const { rows } = await db.query(
    `SELECT id, status, chosen_payment_mode, total_paise::text, created_at
     FROM orders WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [req.user.sub],
  );
  return { items: rows };
});

app.patch("/v1/merchant/orders/:id/pack", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const { rows } = await db.query(
    `UPDATE orders SET status = 'ORDER_PACKED', updated_at = NOW()
     WHERE id = $1 AND merchant_id = $2 AND status = 'ORDERED'
     RETURNING id, status`,
    [id, req.user.sub],
  );
  if (!rows[0]) return reply.code(400).send({ error: "Order cannot be marked packed" });
  return reply.send(rows[0]);
});

// 6. Finance Summary (Today / Weekly / Monthly / Yearly)
app.get("/v1/merchant/finance", { preHandler: [authenticate] }, async (req: any) => {
  const { period } = z.object({ period: z.enum(["today", "week", "month", "year"]).default("today") }).parse(req.query);
  const unit = period === "today" ? "day" : period;
  const { rows } = await db.query(
    `SELECT
       COALESCE(SUM(CASE WHEN settled_via = 'UPI' THEN amount_paise END), 0)::text AS upi_paise,
       COALESCE(SUM(CASE WHEN settled_via = 'CREDIT_CARD' THEN amount_paise END), 0)::text AS credit_card_paise,
       COALESCE(SUM(CASE WHEN settled_via = 'DEBIT_CARD' THEN amount_paise END), 0)::text AS debit_card_paise,
       COALESCE(SUM(CASE WHEN chosen_mode = 'COD' AND settled_via = 'CASH' THEN amount_paise END), 0)::text AS cod_cash_paise,
       COALESCE(SUM(CASE WHEN chosen_mode = 'COD' AND settled_via = 'UPI' THEN amount_paise END), 0)::text AS cod_paid_via_upi_paise
     FROM finance_ledger
     WHERE owner_type = 'MERCHANT' AND owner_id = $1 AND created_at >= date_trunc($2, NOW())`,
    [req.user.sub, unit],
  );
  return { period, ...rows[0] };
});

const shutdown = async () => {
  await app.close();
  await db.end();
  await redis.quit();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: PORT, host: "0.0.0.0" });
