import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { Redis } from "ioredis";
import { z } from "zod";
import { issueOtp, verifyOtp } from "../lib/otp.js";

const hashPassword = (password: string) => {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
};

const verifyPassword = (password: string, stored: string) => {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  return derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf);
};

const decisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "DELETE"]),
});

const listQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "DELETED"]).default("PENDING"),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursorCreatedAt: z.string().datetime().optional(),
  cursorId: z.string().uuid().optional(),
});

const otpRequestSchema = z.object({
  purpose: z.enum(["ADMIN_LOGIN", "ADMIN_SIGNUP", "BANK_ACCESS", "TRANSFER_ADMIN", "FORGOT_PASSWORD"]),
  identifier: z.string().min(3),
});

const otpVerifySchema = z.object({
  purpose: z.enum(["ADMIN_LOGIN", "ADMIN_SIGNUP", "BANK_ACCESS", "TRANSFER_ADMIN", "FORGOT_PASSWORD"]),
  identifier: z.string().min(3),
  otp: z.string().regex(/^\d{6}$/),
});

const signupSchema = z.object({
  username: z.string().min(3).max(40),
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().min(8).max(20),
  password: z.string().min(8).max(128),
  photoUrl: z.string().url().optional(),
  locationText: z.string().max(255).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  otp: z.string().regex(/^\d{6}$/),
});

const loginSchema = z.object({
  identifier: z.string().min(3), // email or phone
  password: z.string().min(1),
  otp: z.string().regex(/^\d{6}$/),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
  phone: z.string().min(8).max(20),
  emailOtp: z.string().regex(/^\d{6}$/),
  phoneOtp: z.string().regex(/^\d{6}$/),
  newPassword: z.string().min(8).max(128),
});

const profileUpdateSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  photoUrl: z.string().url().optional(),
  locationText: z.string().max(255).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

const transferAdminSchema = z.object({
  targetEmail: z.string().email(),
  targetPhone: z.string().min(8).max(20),
  emailOtp: z.string().regex(/^\d{6}$/),
  phoneOtp: z.string().regex(/^\d{6}$/),
});

const bankAccountSchema = z.object({
  bankName: z.string().min(2).max(100),
  accountHolderName: z.string().min(2).max(100),
  accountNumber: z.string().regex(/^\d{9,18}$/),
  ifscCode: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/),
  emailOtp: z.string().regex(/^\d{6}$/),
  phoneOtp: z.string().regex(/^\d{6}$/),
});

export function registerAdminRoutes(app: FastifyInstance, db: Pool, redis: Redis) {
  // 1. OTP issue & verify (Redis atomic — zero DB contention)
  app.post("/v1/admin/otp/request", async (req, reply) => {
    const body = otpRequestSchema.parse(req.body);
    const result = await issueOtp(redis, body.purpose, body.identifier);
    if (!result.ok) {
      return reply.code(429).send(result);
    }
    // In non-production sandbox mode, return devOtp so testing costs ₹0
    return reply.send({
      ok: true,
      expiresInSeconds: result.expiresInSeconds,
      ...(process.env.NODE_ENV !== "production" ? { devOtp: result.otp } : {}),
    });
  });

  app.post("/v1/admin/otp/verify", async (req, reply) => {
    const body = otpVerifySchema.parse(req.body);
    const result = await verifyOtp(redis, body.purpose, body.identifier, body.otp);
    if (!result.ok) {
      return reply.code(result.code === "LOCKED_OUT" ? 429 : 400).send(result);
    }
    return reply.send({ ok: true });
  });

  // 2. Auth: Signup / Login / Logout / Forgot Password
  app.post("/v1/admin/auth/signup", async (req, reply) => {
    const body = signupSchema.parse(req.body);
    const otpRes = await verifyOtp(redis, "ADMIN_SIGNUP", body.phone, body.otp);
    if (!otpRes.ok) return reply.code(otpRes.code === "LOCKED_OUT" ? 429 : 400).send(otpRes);

    const passwordHash = hashPassword(body.password);
    const { rows } = await db.query(
      `INSERT INTO admins (username, full_name, email, phone, password_hash, photo_url, location_text, lat, lng, role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ADMIN')
       RETURNING id, username, full_name, email, phone, role, created_at`,
      [
        body.username,
        body.fullName,
        body.email.toLowerCase(),
        body.phone,
        passwordHash,
        body.photoUrl ?? null,
        body.locationText ?? null,
        body.lat ?? null,
        body.lng ?? null,
      ],
    );
    return reply.code(201).send({ admin: rows[0], next: "LOGIN" });
  });

  app.post("/v1/admin/auth/login", async (req, reply) => {
    const body = loginSchema.parse(req.body);
    const id = body.identifier.trim().toLowerCase();
    const otpRes = await verifyOtp(redis, "ADMIN_LOGIN", id, body.otp);
    if (!otpRes.ok) return reply.code(otpRes.code === "LOCKED_OUT" ? 429 : 400).send(otpRes);

    const { rows } = await db.query(
      `SELECT id, email, phone, password_hash, role, is_root_admin, is_active
       FROM admins
       WHERE lower(email) = $1 OR phone = $1`,
      [id],
    );
    const admin = rows[0];
    if (!admin || !admin.is_active || !verifyPassword(body.password, admin.password_hash)) {
      return reply.code(401).send({ error: "Invalid credentials" });
    }

    const jti = crypto.randomUUID();
    const token = app.jwt.sign(
      { sub: admin.id, role: admin.role, isRootAdmin: admin.is_root_admin, jti },
      { expiresIn: "12h" },
    );
    await redis.set(`samanvaya:admin:session:${jti}`, admin.id, "EX", 43200);
    return reply.send({ token, role: admin.role, isRootAdmin: admin.is_root_admin });
  });

  app.post("/v1/admin/auth/logout", { preHandler: [app.authenticate] }, async (req, reply) => {
    const jti = (req.user as { jti?: string }).jti;
    if (jti) await redis.del(`samanvaya:admin:session:${jti}`);
    return reply.send({ ok: true });
  });

  app.post("/v1/admin/auth/forgot-password", async (req, reply) => {
    const body = forgotPasswordSchema.parse(req.body);
    const [emailCheck, phoneCheck] = await Promise.all([
      verifyOtp(redis, "FORGOT_PASSWORD", body.email, body.emailOtp),
      verifyOtp(redis, "FORGOT_PASSWORD", body.phone, body.phoneOtp),
    ]);
    if (!emailCheck.ok) return reply.code(emailCheck.code === "LOCKED_OUT" ? 429 : 400).send(emailCheck);
    if (!phoneCheck.ok) return reply.code(phoneCheck.code === "LOCKED_OUT" ? 429 : 400).send(phoneCheck);

    const { rowCount } = await db.query(
      `UPDATE admins SET password_hash = $1, updated_at = NOW()
       WHERE lower(email) = $2 AND phone = $3`,
      [hashPassword(body.newPassword), body.email.toLowerCase(), body.phone],
    );
    if (!rowCount) return reply.code(404).send({ error: "Admin not found" });
    return reply.send({ ok: true });
  });

  // 3. Profile (auto-filled fields, Edit, Delete respecting root authority)
  app.get("/v1/admin/profile", { preHandler: [app.authenticate] }, async (req, reply) => {
    const adminId = (req.user as { sub: string }).sub;
    const { rows } = await db.query(
      `SELECT id, username, full_name, email, phone, photo_url, location_text, lat, lng, role, is_root_admin, created_at
       FROM admins WHERE id = $1`,
      [adminId],
    );
    if (rows.length === 0) return reply.code(404).send({ error: "Admin not found" });
    return reply.send(rows[0]);
  });

  app.patch("/v1/admin/profile", { preHandler: [app.authenticate] }, async (req, reply) => {
    const adminId = (req.user as { sub: string }).sub;
    const body = profileUpdateSchema.parse(req.body);
    const { rows } = await db.query(
      `UPDATE admins
       SET full_name = COALESCE($1, full_name),
           photo_url = COALESCE($2, photo_url),
           location_text = COALESCE($3, location_text),
           lat = COALESCE($4, lat),
           lng = COALESCE($5, lng),
           updated_at = NOW()
       WHERE id = $6
       RETURNING id, full_name, email, phone, photo_url, location_text, lat, lng, updated_at`,
      [
        body.fullName ?? null,
        body.photoUrl ?? null,
        body.locationText ?? null,
        body.lat ?? null,
        body.lng ?? null,
        adminId,
      ],
    );
    return reply.send(rows[0]);
  });

  app.delete("/v1/admin/profile", { preHandler: [app.authenticate] }, async (req, reply) => {
    const adminId = (req.user as { sub: string }).sub;
    const { rows } = await db.query(`SELECT is_root_admin FROM admins WHERE id = $1`, [adminId]);
    if (!rows[0]) return reply.code(404).send({ error: "Admin not found" });
    if (rows[0].is_root_admin) {
      return reply.code(403).send({ error: "Root Master Admin authority cannot be deleted" });
    }
    await db.query(`DELETE FROM admins WHERE id = $1`, [adminId]);
    return reply.send({ ok: true });
  });

  // 4. Transfer Admin (dual Phone + Email OTP; preserves root Master Admin authority)
  app.post("/v1/admin/transfer", { preHandler: [app.authenticate] }, async (req, reply) => {
    const adminId = (req.user as { sub: string }).sub;
    const body = transferAdminSchema.parse(req.body);

    const [emailCheck, phoneCheck] = await Promise.all([
      verifyOtp(redis, "TRANSFER_ADMIN", body.targetEmail, body.emailOtp),
      verifyOtp(redis, "TRANSFER_ADMIN", body.targetPhone, body.phoneOtp),
    ]);
    if (!emailCheck.ok) return reply.code(emailCheck.code === "LOCKED_OUT" ? 429 : 400).send(emailCheck);
    if (!phoneCheck.ok) return reply.code(phoneCheck.code === "LOCKED_OUT" ? 429 : 400).send(phoneCheck);

    const { rows } = await db.query(
      `UPDATE admins
       SET role = 'MASTER_ADMIN', updated_at = NOW()
       WHERE lower(email) = $1 AND phone = $2
       RETURNING id, email, phone, role`,
      [body.targetEmail.toLowerCase(), body.targetPhone],
    );
    if (rows.length === 0) return reply.code(404).send({ error: "Target admin not found" });

    await db.query(
      `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, metadata)
       VALUES ($1, 'TRANSFER_ADMIN', 'ADMIN', $2, $3::jsonb)`,
      [adminId, rows[0].id, JSON.stringify({ targetEmail: body.targetEmail })],
    );
    return reply.send({ ok: true, transferredTo: rows[0], rootAuthorityRetained: true });
  });

  // 5. Total Finance & Commission (cached 30s in Redis)
  app.get("/v1/admin/finance/summary", { preHandler: [app.authenticate] }, async (_req, reply) => {
    const cacheKey = "samanvaya:admin:finance:summary:v1";
    const cached = await redis.get(cacheKey);
    if (cached) return reply.send(JSON.parse(cached));

    const { rows } = await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN entry_type = 'ORDER_PAYMENT' THEN amount_paise END), 0)::text AS total_gross_paise,
        COALESCE(SUM(CASE WHEN entry_type = 'COMMISSION' THEN amount_paise END), 0)::text AS total_commission_paise,
        COALESCE(SUM(CASE WHEN settled_via = 'UPI' THEN amount_paise END), 0)::text AS upi_settled_paise,
        COALESCE(SUM(CASE WHEN chosen_mode = 'COD' AND settled_via = 'CASH' THEN amount_paise END), 0)::text AS cod_cash_paise,
        COALESCE(SUM(CASE WHEN chosen_mode = 'COD' AND settled_via = 'UPI' THEN amount_paise END), 0)::text AS cod_paid_via_upi_paise
      FROM finance_ledger
      WHERE created_at >= date_trunc('day', NOW())
    `);

    const payload = { date: new Date().toISOString().slice(0, 10), ...rows[0] };
    await redis.set(cacheKey, JSON.stringify(payload), "EX", 30);
    return reply.send(payload);
  });

  app.get("/v1/admin/finance/commissions", { preHandler: [app.authenticate] }, async (_req, reply) => {
    const { rows } = await db.query(`
      SELECT id, order_id, owner_type, owner_id, settled_via, amount_paise::text, created_at
      FROM finance_ledger
      WHERE entry_type = 'COMMISSION'
      ORDER BY created_at DESC, id DESC
      LIMIT 100
    `);
    return reply.send({ items: rows });
  });

  // 6. Keyset-paginated Driver & Merchant Approval Queues
  app.get("/v1/admin/drivers", { preHandler: [app.authenticate] }, async (req, reply) => {
    const q = listQuerySchema.parse(req.query);
    const params: unknown[] = [q.status, q.limit];
    let cursorClause = "";
    if (q.cursorCreatedAt && q.cursorId) {
      params.push(q.cursorCreatedAt, q.cursorId);
      cursorClause = `AND (created_at, id) < ($3::timestamptz, $4::uuid)`;
    }
    const { rows } = await db.query(
      `SELECT id, full_name, email, phone, approval_status, created_at
       FROM drivers WHERE approval_status = $1 ${cursorClause}
       ORDER BY created_at DESC, id DESC LIMIT $2`,
      params,
    );
    return reply.send({ items: rows });
  });

  app.post("/v1/admin/drivers/:id/decision", { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { action } = decisionSchema.parse(req.body);
    const nextStatus = action === "APPROVE" ? "APPROVED" : action === "REJECT" ? "REJECTED" : "DELETED";
    const adminId = (req.user as { sub: string }).sub;

    const { rows } = await db.query(
      `UPDATE drivers SET approval_status = $1, reviewed_by = $2, reviewed_at = NOW()
       WHERE id = $3 RETURNING id, approval_status, reviewed_at`,
      [nextStatus, adminId, id],
    );
    if (rows.length === 0) return reply.code(404).send({ error: "Driver not found" });

    await db.query(
      `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'DRIVER', $3, $4::jsonb)`,
      [adminId, `DRIVER_${action}`, id, JSON.stringify({ nextStatus })],
    );
    return reply.send(rows[0]);
  });

  app.get("/v1/admin/merchants", { preHandler: [app.authenticate] }, async (req, reply) => {
    const q = listQuerySchema.extend({
      storeType: z.enum(["GENERAL_KIRANA", "FLOWER_SHOP", "MEDICAL_PHARMACY", "HOTEL_RESTAURANT"]).optional(),
    }).parse(req.query);
    const params: unknown[] = [q.status, q.limit];
    let extraClause = "";
    if (q.storeType) {
      params.push(q.storeType);
      extraClause += ` AND store_type = $${params.length}`;
    }
    if (q.cursorCreatedAt && q.cursorId) {
      params.push(q.cursorCreatedAt, q.cursorId);
      extraClause += ` AND (created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
    }
    const { rows } = await db.query(
      `SELECT id, store_name, owner_name, email, phone, store_type, requested_store_type, is_open, approval_status, created_at
       FROM merchants WHERE approval_status = $1 ${extraClause}
       ORDER BY created_at DESC, id DESC LIMIT $2`,
      params,
    );
    return reply.send({ items: rows });
  });

  app.post("/v1/admin/merchants/:id/decision", { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { action } = decisionSchema.parse(req.body);
    const nextStatus = action === "APPROVE" ? "APPROVED" : action === "REJECT" ? "REJECTED" : "DELETED";
    const adminId = (req.user as { sub: string }).sub;

    const { rows } = await db.query(
      `UPDATE merchants SET approval_status = $1, reviewed_by = $2, reviewed_at = NOW()
       WHERE id = $3 RETURNING id, approval_status, reviewed_at`,
      [nextStatus, adminId, id],
    );
    if (rows.length === 0) return reply.code(404).send({ error: "Merchant not found" });

    await db.query(
      `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'MERCHANT', $3, $4::jsonb)`,
      [adminId, `MERCHANT_${action}`, id, JSON.stringify({ nextStatus })],
    );
    return reply.send(rows[0]);
  });

  // 7. Bank Account Details (masked read, dual-OTP gated write)
  app.get("/v1/admin/bank-account", { preHandler: [app.authenticate] }, async (req, reply) => {
    const adminId = (req.user as { sub: string }).sub;
    const { rows } = await db.query(
      `SELECT bank_name, account_holder_name, account_last4, ifsc_code, updated_at
       FROM admin_bank_accounts WHERE admin_id = $1`,
      [adminId],
    );
    if (rows.length === 0) return reply.code(404).send({ error: "Bank account not configured" });
    return reply.send(rows[0]);
  });

  app.put("/v1/admin/bank-account", { preHandler: [app.authenticate] }, async (req, reply) => {
    const adminId = (req.user as { sub: string }).sub;
    const body = bankAccountSchema.parse(req.body);

    const { rows: adminRows } = await db.query(`SELECT email, phone FROM admins WHERE id = $1`, [adminId]);
    if (!adminRows[0]) return reply.code(404).send({ error: "Admin not found" });

    const [emailCheck, phoneCheck] = await Promise.all([
      verifyOtp(redis, "BANK_ACCESS", adminRows[0].email, body.emailOtp),
      verifyOtp(redis, "BANK_ACCESS", adminRows[0].phone, body.phoneOtp),
    ]);
    if (!emailCheck.ok) return reply.code(emailCheck.code === "LOCKED_OUT" ? 429 : 400).send(emailCheck);
    if (!phoneCheck.ok) return reply.code(phoneCheck.code === "LOCKED_OUT" ? 429 : 400).send(phoneCheck);

    const last4 = body.accountNumber.slice(-4);
    const encPlaceholder = crypto.createHash("sha256").update(body.accountNumber).digest("hex"); // replace with KMS/AES-256-GCM in prod
    const { rows } = await db.query(
      `INSERT INTO admin_bank_accounts (admin_id, bank_name, account_holder_name, account_number_enc, account_last4, ifsc_code)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (admin_id) DO UPDATE SET
         bank_name = EXCLUDED.bank_name,
         account_holder_name = EXCLUDED.account_holder_name,
         account_number_enc = EXCLUDED.account_number_enc,
         account_last4 = EXCLUDED.account_last4,
         ifsc_code = EXCLUDED.ifsc_code,
         updated_at = NOW()
       RETURNING bank_name, account_holder_name, account_last4, ifsc_code, updated_at`,
      [adminId, body.bankName, body.accountHolderName, encPlaceholder, last4, body.ifscCode],
    );
    return reply.send(rows[0]);
  });

  // 8. Audit Logs
  app.get("/v1/admin/audit-logs", { preHandler: [app.authenticate] }, async (_req, reply) => {
    const { rows } = await db.query(`
      SELECT id, admin_id, action, target_type, target_id, metadata, created_at
      FROM admin_audit_logs
      ORDER BY created_at DESC, id DESC
      LIMIT 100
    `);
    return reply.send({ items: rows });
  });
}
