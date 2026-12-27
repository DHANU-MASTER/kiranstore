import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import { Pool } from "pg";
import { Redis } from "ioredis";
import { z } from "zod";

const PORT = Number(process.env.PORT ?? 4300);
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

const hmac = (val: string) => crypto.createHmac("sha256", OTP_SECRET).update(val).digest("hex");

app.get("/health", async () => ({ status: "ok", service: "sampada-driver-backend" }));

// 1. Driver Signup (PENDING until Samanvaya Admin approves)
app.post("/v1/driver/auth/signup", async (req, reply) => {
  const body = z.object({
    fullName: z.string().min(2).max(100),
    email: z.string().email(),
    phone: z.string().min(8).max(20),
  }).parse(req.body);

  const { rows } = await db.query(
    `INSERT INTO drivers (full_name, email, phone, approval_status)
     VALUES ($1, $2, $3, 'PENDING')
     RETURNING id, full_name, email, phone, approval_status, created_at`,
    [body.fullName, body.email.toLowerCase(), body.phone],
  );
  return reply.code(201).send({ driver: rows[0], message: "Submitted for Admin approval" });
});

// 2. Phone-only OTP Request & Login (per PDF page 9)
app.post("/v1/driver/otp/request", async (req, reply) => {
  const { phone } = z.object({ phone: z.string().min(8).max(20) }).parse(req.body);
  const otp = crypto.randomInt(100000, 1000000).toString();
  await redis.set(`sampada:driver:otp:${phone}:hash`, hmac(`${phone}:${otp}`), "EX", 300);
  // In non-production sandbox mode, return devOtp so testing costs ₹0
  return reply.send({
    ok: true,
    expiresInSeconds: 300,
    ...(process.env.NODE_ENV !== "production" ? { devOtp: otp } : {}),
  });
});

app.post("/v1/driver/auth/login", async (req, reply) => {
  const { phone, otp } = z.object({
    phone: z.string().min(8).max(20),
    otp: z.string().regex(/^\d{6}$/),
  }).parse(req.body);

  const stored = await redis.get(`sampada:driver:otp:${phone}:hash`);
  if (stored !== hmac(`${phone}:${otp}`)) {
    return reply.code(400).send({ error: "Invalid or expired OTP" });
  }

  const { rows } = await db.query(
    `SELECT id, full_name, approval_status FROM drivers WHERE phone = $1`,
    [phone],
  );
  const driver = rows[0];
  if (!driver) return reply.code(404).send({ error: "Driver not found" });
  if (driver.approval_status !== "APPROVED") {
    return reply.code(403).send({ error: `Cannot login until approved (status: ${driver.approval_status})` });
  }

  const token = app.jwt.sign({ sub: driver.id, role: "DRIVER" }, { expiresIn: "7d" });
  return reply.send({ token, driver });
});

// 3. Available Orders Ready for Pickup (includes merchant store_name & store_type)
app.get("/v1/driver/orders/available", { preHandler: [authenticate] }, async () => {
  const { rows } = await db.query(
    `SELECT o.id, o.merchant_id, m.store_name, m.store_type, o.delivery_location,
            o.chosen_payment_mode, o.total_paise::text, o.created_at
     FROM orders o
     JOIN merchants m ON m.id = o.merchant_id
     WHERE o.status = 'ORDER_PACKED' AND o.driver_id IS NULL
     ORDER BY o.created_at ASC LIMIT 25`,
  );
  return { items: rows };
});

// 4. Pickup Order (once picked up, driver cannot change it)
app.post("/v1/driver/orders/:id/pickup", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const { rows } = await db.query(
    `UPDATE orders
     SET driver_id = $1, status = 'OUT_FOR_DELIVERY', updated_at = NOW()
     WHERE id = $2 AND status = 'ORDER_PACKED' AND driver_id IS NULL
     RETURNING id, status, driver_id`,
    [req.user.sub, id],
  );
  if (!rows[0]) return reply.code(400).send({ error: "Order unavailable or already picked up" });
  return reply.send(rows[0]);
});

// 5. Complete Delivery (verifies customer OTP for non-COD; records settled_via for COD)
app.post("/v1/driver/orders/:id/deliver", { preHandler: [authenticate] }, async (req: any, reply) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  const body = z.object({
    otp: z.string().regex(/^\d{6}$/).optional(),
    codSettledVia: z.enum(["CASH", "UPI"]).optional(),
  }).parse(req.body);

  const { rows } = await db.query(
    `SELECT id, merchant_id, chosen_payment_mode, delivery_otp_hash,
            subtotal_paise, delivery_fee_paise, total_paise
     FROM orders
     WHERE id = $1 AND driver_id = $2 AND status = 'OUT_FOR_DELIVERY'`,
    [id, req.user.sub],
  );
  const order = rows[0];
  if (!order) return reply.code(404).send({ error: "Active order not found" });

  if (order.chosen_payment_mode !== "COD") {
    if (!body.otp || hmac(body.otp) !== order.delivery_otp_hash) {
      return reply.code(400).send({ error: "Invalid delivery OTP" });
    }
  }

  const settledVia =
    order.chosen_payment_mode === "COD" ? (body.codSettledVia ?? "CASH") : order.chosen_payment_mode;

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { rows: updated } = await client.query(
      `UPDATE orders SET status = 'DELIVERED', settled_via = $1, updated_at = NOW()
       WHERE id = $2 RETURNING id, status, settled_via`,
      [settledVia, id],
    );

    const commissionBps = BigInt(process.env.PLATFORM_COMMISSION_BPS ?? 1000); // 10% default
    const subtotal = BigInt(order.subtotal_paise);
    const deliveryFee = BigInt(order.delivery_fee_paise);
    const total = BigInt(order.total_paise);
    const commission = (subtotal * commissionBps) / 10000n;
    const merchantNet = subtotal > commission ? subtotal - commission : 0n;

    await client.query(
      `INSERT INTO finance_ledger (order_id, owner_type, owner_id, entry_type, chosen_mode, settled_via, amount_paise)
       VALUES
         ($1, 'PLATFORM', NULL, 'ORDER_PAYMENT', $2, $3, $4),
         ($1, 'PLATFORM', NULL, 'COMMISSION',    $2, $3, $5),
         ($1, 'MERCHANT', $6,   'ORDER_PAYMENT', $2, $3, $7),
         ($1, 'DRIVER',   $8,   'ORDER_PAYMENT', $2, $3, $9)`,
      [
        order.id,
        order.chosen_payment_mode,
        settledVia,
        total.toString(),
        commission.toString(),
        order.merchant_id,
        merchantNet.toString(),
        req.user.sub,
        deliveryFee.toString(),
      ],
    );
    await client.query("COMMIT");
    await redis.del("samanvaya:admin:finance:summary:v1");
    return reply.send(updated[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// 6. Driver Earnings Summary (Today / Weekly / Monthly / Yearly)
app.get("/v1/driver/finance", { preHandler: [authenticate] }, async (req: any) => {
  const { period } = z.object({ period: z.enum(["today", "week", "month", "year"]).default("today") }).parse(req.query);
  const unit = period === "today" ? "day" : period;
  const { rows } = await db.query(
    `SELECT
       COALESCE(SUM(CASE WHEN settled_via = 'CASH' THEN amount_paise END), 0)::text AS cash_paise,
       COALESCE(SUM(CASE WHEN settled_via = 'UPI' THEN amount_paise END), 0)::text AS upi_paise,
       COALESCE(SUM(CASE WHEN settled_via = 'CREDIT_CARD' THEN amount_paise END), 0)::text AS credit_card_paise,
       COALESCE(SUM(CASE WHEN settled_via = 'DEBIT_CARD' THEN amount_paise END), 0)::text AS debit_card_paise,
       COUNT(*)::int AS total_entries
     FROM finance_ledger
     WHERE owner_type = 'DRIVER' AND owner_id = $1 AND created_at >= date_trunc($2, NOW())`,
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
