import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import { Pool } from "pg";
import { Redis } from "ioredis";
import { z } from "zod";

const PORT = Number(process.env.PORT ?? 4100);
const CANCEL_WINDOW_SEC = Number(process.env.ORDER_CANCEL_EDIT_WINDOW_SECONDS ?? 120);
const OTP_SECRET = process.env.OTP_HMAC_SECRET ?? "dev-change-me-in-production-secret";
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS ?? 4);
const OTP_RESEND_COOLDOWN_SEC = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS ?? 60);
const OTP_FIRST_LOCK_SEC = Number(process.env.OTP_FIRST_LOCKOUT_SECONDS ?? 240);
const OTP_SECOND_LOCK_SEC = Number(process.env.OTP_SECOND_LOCKOUT_SECONDS ?? 1800);
const CUSTOMER_SESSION_DAYS = Number(process.env.CUSTOMER_SESSION_DAYS ?? 30);
const CUSTOMER_SESSION_SEC = CUSTOMER_SESSION_DAYS * 86400;
const app = Fastify({ logger: true });

const hmacOtp = (phone: string, otp: string) =>
  crypto.createHmac("sha256", OTP_SECRET).update(`${phone}:${otp}`).digest("hex");

async function issueCustomerOtp(phone: string) {
  const base = `arvaya:customer:otp:${phone.trim()}`;
  const [lockTtl, cooldownTtl] = await Promise.all([
    redis.ttl(`${base}:lock`),
    redis.ttl(`${base}:cooldown`),
  ]);
  if (lockTtl > 0) return { ok: false as const, code: "LOCKED_OUT", retryAfterSeconds: lockTtl };
  if (cooldownTtl > 0) return { ok: false as const, code: "RESEND_COOLDOWN", retryAfterSeconds: cooldownTtl };

  const prev = await redis.get(`${base}:prev`);
  let otp = "";
  let hash = "";
  for (let i = 0; i < 5; i++) {
    otp = crypto.randomInt(100000, 1000000).toString();
    hash = hmacOtp(phone, otp);
    if (hash !== prev) break;
  }
  const pipe = redis.pipeline();
  pipe.set(`${base}:hash`, hash, "EX", 300);
  pipe.set(`${base}:prev`, hash, "EX", 3600);
  pipe.set(`${base}:cooldown`, "1", "EX", OTP_RESEND_COOLDOWN_SEC);
  pipe.del(`${base}:attempts`);
  await pipe.exec();
  return { ok: true as const, otp, expiresInSeconds: 300 };
}

async function verifyCustomerOtp(phone: string, otp: string) {
  const base = `arvaya:customer:otp:${phone.trim()}`;
  const lockTtl = await redis.ttl(`${base}:lock`);
  if (lockTtl > 0) return { ok: false as const, code: "LOCKED_OUT", retryAfterSeconds: lockTtl };

  const stored = await redis.get(`${base}:hash`);
  if (!stored) return { ok: false as const, code: "OTP_EXPIRED" };

  const candidate = hmacOtp(phone, otp);
  const a = Buffer.from(stored, "hex");
  const b = Buffer.from(candidate, "hex");
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    await redis.del(`${base}:hash`, `${base}:attempts`, `${base}:strike`, `${base}:cooldown`);
    return { ok: true as const };
  }

  const attempts = await redis.incr(`${base}:attempts`);
  await redis.expire(`${base}:attempts`, 300);
  if (attempts >= OTP_MAX_ATTEMPTS) {
    const strikes = await redis.incr(`${base}:strike`);
    await redis.expire(`${base}:strike`, 3600);
    const lockSec = strikes >= 2 ? OTP_SECOND_LOCK_SEC : OTP_FIRST_LOCK_SEC;
    await redis.set(`${base}:lock`, "1", "EX", lockSec);
    await redis.del(`${base}:hash`, `${base}:attempts`);
    return { ok: false as const, code: "LOCKED_OUT", retryAfterSeconds: lockSec };
  }
  return { ok: false as const, code: "OTP_INVALID", remainingAttempts: OTP_MAX_ATTEMPTS - attempts };
}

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

app.get("/health", async () => ({ status: "ok", service: "arvaya-customer-backend" }));

// 0. Customer Auth (Login / Signup / 30-day OTP session)
app.post("/v1/customer/otp/request", async (req, reply) => {
  const { phone } = z.object({ phone: z.string().min(8).max(20) }).parse(req.body);
  const res = await issueCustomerOtp(phone);
  if (!res.ok) return reply.code(429).send(res);
  // In non-production sandbox mode, return devOtp so testing costs ₹0
  return reply.send({
    ok: true,
    expiresInSeconds: res.expiresInSeconds,
    ...(process.env.NODE_ENV !== "production" ? { devOtp: res.otp } : {}),
  });
});

app.post("/v1/customer/auth/signup", async (req, reply) => {
  const body = z.object({
    fullName: z.string().min(2).max(100),
    phone: z.string().min(8).max(20),
    email: z.string().email().optional(),
    locationText: z.string().max(255).optional(),
    otp: z.string().regex(/^\d{6}$/),
  }).parse(req.body);

  const otpRes = await verifyCustomerOtp(body.phone, body.otp);
  if (!otpRes.ok) return reply.code(otpRes.code === "LOCKED_OUT" ? 429 : 400).send(otpRes);

  const { rows } = await db.query(
    `INSERT INTO customers (full_name, phone, email, location_text)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (phone) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       email = COALESCE(EXCLUDED.email, customers.email),
       location_text = COALESCE(EXCLUDED.location_text, customers.location_text),
       updated_at = NOW()
     RETURNING id, full_name, phone, email, location_text`,
    [body.fullName, body.phone, body.email?.toLowerCase() ?? null, body.locationText ?? null],
  );
  const jti = crypto.randomUUID();
  const token = app.jwt.sign({ sub: rows[0].id, role: "CUSTOMER", jti }, { expiresIn: `${CUSTOMER_SESSION_DAYS}d` });
  await redis.set(`arvaya:customer:session:${jti}`, rows[0].id, "EX", CUSTOMER_SESSION_SEC);
  return reply.code(201).send({ token, customer: rows[0], otpValidDays: CUSTOMER_SESSION_DAYS });
});

app.post("/v1/customer/auth/login", async (req, reply) => {
  const body = z.object({
    phone: z.string().min(8).max(20),
    otp: z.string().regex(/^\d{6}$/),
  }).parse(req.body);

  const otpRes = await verifyCustomerOtp(body.phone, body.otp);
  if (!otpRes.ok) return reply.code(otpRes.code === "LOCKED_OUT" ? 429 : 400).send(otpRes);

  const { rows } = await db.query(
    `SELECT id, full_name, phone, email, location_text FROM customers WHERE phone = $1`,
    [body.phone],
  );
  if (rows.length === 0) return reply.code(404).send({ error: "Account not found. Please sign up first." });

  const jti = crypto.randomUUID();
  const token = app.jwt.sign({ sub: rows[0].id, role: "CUSTOMER", jti }, { expiresIn: `${CUSTOMER_SESSION_DAYS}d` });
  await redis.set(`arvaya:customer:session:${jti}`, rows[0].id, "EX", CUSTOMER_SESSION_SEC);
  return reply.send({ token, customer: rows[0], otpValidDays: CUSTOMER_SESSION_DAYS });
});

app.post("/v1/customer/auth/logout", { preHandler: [authenticate] }, async (req: any, reply) => {
  if (req.user?.jti) await redis.del(`arvaya:customer:session:${req.user.jti}`);
  return reply.send({ ok: true });
});

app.get("/v1/customer/profile", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { rows } = await db.query(
    `SELECT id, full_name, phone, email, photo_url, location_text FROM customers WHERE id = $1`,
    [req.user.sub],
  );
  if (!rows[0]) return reply.code(404).send({ error: "Customer not found" });
  return reply.send(rows[0]);
});

// 1. Public store list & items (supports optional ?storeType= filter)
app.get("/v1/customer/stores", async (req) => {
  const { storeType } = z.object({
    storeType: z.enum(["GENERAL_KIRANA", "FLOWER_SHOP", "MEDICAL_PHARMACY", "HOTEL_RESTAURANT"]).optional(),
  }).parse(req.query);

  if (storeType) {
    const { rows } = await db.query(
      `SELECT id, store_name, store_type, is_open, created_at
       FROM merchants WHERE approval_status = 'APPROVED' AND store_type = $1 ORDER BY store_name ASC`,
      [storeType],
    );
    return { items: rows };
  }
  const { rows } = await db.query(
    `SELECT id, store_name, store_type, is_open, created_at
     FROM merchants WHERE approval_status = 'APPROVED' ORDER BY store_name ASC`,
  );
  return { items: rows };
});

// 1b. Razorpay Order Creation & Webhook (no raw card/CVV storage)
app.post("/v1/customer/payments/razorpay/order", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { amountPaise, receiptId } = z.object({
    amountPaise: z.number().int().positive(),
    receiptId: z.string().min(1).max(64),
  }).parse(req.body);
  const { createRazorpayOrder } = await import("./lib/razorpay.js");
  const order = await createRazorpayOrder(BigInt(amountPaise), receiptId);
  return reply.send(order);
});

app.post("/v1/customer/payments/razorpay/webhook", async (req, reply) => {
  const sig = req.headers["x-razorpay-signature"];
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (typeof sig !== "string" || !secret) {
    return reply.code(400).send({ error: "Missing signature or webhook secret" });
  }
  const { verifyRazorpayWebhookSignature } = await import("./lib/razorpay.js");
  const raw = JSON.stringify(req.body);
  if (!verifyRazorpayWebhookSignature(raw, sig, secret)) {
    return reply.code(401).send({ error: "Invalid webhook signature" });
  }
  return reply.send({ received: true });
});

// 1c. Live Order Tracking (returns status + delay indicator)
app.get("/v1/customer/orders/:id/tracking", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const { rows } = await db.query(
    `SELECT id, status, driver_id, delivery_location, promised_delivery_at,
            (promised_delivery_at IS NOT NULL AND status <> 'DELIVERED' AND NOW() > promised_delivery_at) AS is_delayed,
            updated_at
     FROM orders WHERE id = $1 AND customer_id = $2`,
    [id, req.user.sub],
  );
  if (!rows[0]) return reply.code(404).send({ error: "Order not found" });
  return reply.send(rows[0]);
});

// 1d. Searchable Store Items (?q=)
app.get("/v1/customer/stores/:merchantId/items", async (req) => {
  const { merchantId } = z.object({ merchantId: z.string().uuid() }).parse(req.params);
  const { q } = z.object({ q: z.string().optional() }).parse(req.query);
  if (q?.trim()) {
    const { rows } = await db.query(
      `SELECT id, name, description, photo_url, price_paise::text, stock_qty
       FROM store_items
       WHERE merchant_id = $1 AND is_active = TRUE AND (name ILIKE $2 OR description ILIKE $2)
       ORDER BY name ASC`,
      [merchantId, `%${q.trim()}%`],
    );
    return { items: rows };
  }
  const { rows } = await db.query(
    `SELECT id, name, description, photo_url, price_paise::text, stock_qty
     FROM store_items WHERE merchant_id = $1 AND is_active = TRUE ORDER BY name ASC`,
    [merchantId],
  );
  return { items: rows };
});

// 2. Place Order (applies Arvaya loyalty rules + 2-min cancel window + delivery OTP for non-COD)
app.post("/v1/customer/orders", { preHandler: [authenticate] }, async (req: any, reply) => {
  const customerId = req.user.sub as string;
  const body = z.object({
    merchantId: z.string().uuid(),
    chosenPaymentMode: z.enum(["UPI", "CREDIT_CARD", "DEBIT_CARD", "COD"]),
    paymentGatewayRef: z.string().optional(),
    deliveryLocation: z.string().min(3),
    items: z.array(z.object({ itemId: z.string().uuid(), quantity: z.number().int().positive() })).min(1),
  }).parse(req.body);

  // Loyalty count from same store (delivered orders)
  const { rows: loyaltyRows } = await db.query(
    `SELECT COUNT(*)::int AS cnt FROM orders
     WHERE customer_id = $1 AND merchant_id = $2 AND status = 'DELIVERED'`,
    [customerId, body.merchantId],
  );
  const orderNumber = loyaltyRows[0].cnt + 1;

  // Fetch authoritative item prices (never trust client prices)
  const itemIds = body.items.map((i) => i.itemId);
  const { rows: dbItems } = await db.query(
    `SELECT id, price_paise FROM store_items WHERE merchant_id = $1 AND id = ANY($2::uuid[]) AND is_active = TRUE`,
    [body.merchantId, itemIds],
  );
  const priceMap = new Map(dbItems.map((r) => [r.id, BigInt(r.price_paise)]));

  let subtotal = 0n;
  for (const line of body.items) {
    const unit = priceMap.get(line.itemId);
    if (unit === undefined) return reply.code(400).send({ error: `Invalid item: ${line.itemId}` });
    subtotal += unit * BigInt(line.quantity);
  }

  // Loyalty rule: 10th order = free delivery; 11th order = 8% discount
  const baseDeliveryFee = 3000n; // ₹30.00
  const deliveryFee = orderNumber === 10 ? 0n : baseDeliveryFee;
  const discount = orderNumber === 11 ? (subtotal * 8n) / 100n : 0n;
  const total = subtotal + deliveryFee - discount;

  // Delivery OTP generated after payment for UPI/Card only (except COD)
  const deliveryOtp =
    body.chosenPaymentMode === "COD" ? null : crypto.randomInt(100000, 1000000).toString();
  const deliveryOtpHash = deliveryOtp
    ? crypto.createHmac("sha256", OTP_SECRET).update(deliveryOtp).digest("hex")
    : null;

  const client = await db.connect();
  try {
    await client.query("BEGIN");

    // Batched atomic stock deduction (1 DB round-trip instead of N)
    const ids = body.items.map((i) => i.itemId);
    const qtys = body.items.map((i) => i.quantity);
    const { rowCount: deducted } = await client.query(
      `UPDATE store_items s
       SET stock_qty = s.stock_qty - u.qty
       FROM UNNEST($1::uuid[], $2::int[]) AS u(id, qty)
       WHERE s.id = u.id AND s.merchant_id = $3 AND s.stock_qty >= u.qty`,
      [ids, qtys, body.merchantId],
    );
    if (deducted !== body.items.length) {
      await client.query("ROLLBACK");
      return reply.code(409).send({ error: "Insufficient stock for one or more items" });
    }

    const { rows: inserted } = await client.query(
      `INSERT INTO orders (
        customer_id, merchant_id, chosen_payment_mode, payment_gateway_ref, delivery_otp_hash,
        subtotal_paise, delivery_fee_paise, discount_paise, total_paise, delivery_location,
        cancel_deadline_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, NOW() + make_interval(secs => $11))
      RETURNING id, status, subtotal_paise::text, delivery_fee_paise::text, discount_paise::text, total_paise::text, cancel_deadline_at`,
      [
        customerId,
        body.merchantId,
        body.chosenPaymentMode,
        body.paymentGatewayRef ?? null,
        deliveryOtpHash,
        subtotal.toString(),
        deliveryFee.toString(),
        discount.toString(),
        total.toString(),
        body.deliveryLocation,
        CANCEL_WINDOW_SEC,
      ],
    );

    // Batched order_items insert (1 DB round-trip instead of N)
    const unitPrices = body.items.map((i) => priceMap.get(i.itemId)!.toString());
    await client.query(
      `INSERT INTO order_items (order_id, item_id, quantity, unit_paise)
       SELECT $1, u.item_id, u.qty, u.unit_paise
       FROM UNNEST($2::uuid[], $3::int[], $4::bigint[]) AS u(item_id, qty, unit_paise)`,
      [inserted[0].id, ids, qtys, unitPrices],
    );

    await client.query("COMMIT");
    return reply.code(201).send({
      order: inserted[0],
      loyaltyApplied: orderNumber === 10 ? "FREE_DELIVERY" : orderNumber === 11 ? "DISCOUNT_8_PERCENT" : null,
      deliveryOtp,
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// 3. Cancel Order within locked-in 2-minute window (except COD)
app.post("/v1/customer/orders/:id/cancel", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const customerId = req.user.sub as string;
  const { rows } = await db.query(
    `UPDATE orders
     SET status = 'CANCELLED', updated_at = NOW()
     WHERE id = $1 AND customer_id = $2 AND status = 'ORDERED'
       AND chosen_payment_mode <> 'COD' AND NOW() <= cancel_deadline_at
     RETURNING id, status`,
    [id, customerId],
  );
  if (rows.length === 0) {
    return reply.code(400).send({ error: "Order cannot be cancelled (window expired, already packed, or COD)" });
  }
  return reply.send(rows[0]);
});

// 4. Order History (current & previous orders)
app.get("/v1/customer/orders", { preHandler: [authenticate] }, async (req: any) => {
  const customerId = req.user.sub as string;
  const { rows } = await db.query(
    `SELECT id, merchant_id, status, chosen_payment_mode, settled_via,
            total_paise::text, cancel_deadline_at, created_at
     FROM orders WHERE customer_id = $1
     ORDER BY created_at DESC, id DESC LIMIT 50`,
    [customerId],
  );
  return { items: rows };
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
