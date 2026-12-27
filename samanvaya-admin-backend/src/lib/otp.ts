import crypto from "node:crypto";
import type { Redis } from "ioredis";
import { config } from "../config.js";

export type OtpPurpose =
  | "ADMIN_LOGIN"
  | "ADMIN_SIGNUP"
  | "BANK_ACCESS"
  | "TRANSFER_ADMIN"
  | "FORGOT_PASSWORD";

export type OtpResult =
  | { ok: true }
  | { ok: false; code: "RESEND_COOLDOWN" | "LOCKED_OUT" | "OTP_EXPIRED" | "OTP_INVALID"; retryAfterSeconds?: number; remainingAttempts?: number };

const hmac = (value: string) =>
  crypto.createHmac("sha256", config.OTP_HMAC_SECRET).update(value).digest("hex");

const safeEq = (a: string, b: string) => {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

const keyBase = (purpose: OtpPurpose, identifier: string) =>
  `arvaya:otp:${purpose}:${identifier.trim().toLowerCase()}`;

/**
 * Generates a unique 6-digit OTP using CSPRNG, enforces 60s resend cooldown
 * and active lockouts entirely in Redis (no DB row locking).
 */
export async function issueOtp(
  redis: Redis,
  purpose: OtpPurpose,
  identifier: string,
): Promise<{ ok: true; otp: string; expiresInSeconds: number } | { ok: false; code: "LOCKED_OUT" | "RESEND_COOLDOWN"; retryAfterSeconds: number }> {
  const base = keyBase(purpose, identifier);
  const lockKey = `${base}:lock`;
  const cooldownKey = `${base}:cooldown`;

  const [lockTtl, cooldownTtl] = await Promise.all([
    redis.ttl(lockKey),
    redis.ttl(cooldownKey),
  ]);

  if (lockTtl > 0) {
    return { ok: false, code: "LOCKED_OUT", retryAfterSeconds: lockTtl };
  }
  if (cooldownTtl > 0) {
    return { ok: false, code: "RESEND_COOLDOWN", retryAfterSeconds: cooldownTtl };
  }

  // Ensure uniqueness against the previous OTP hash for this identifier
  const prevHash = await redis.get(`${base}:prev`);
  let otp = "";
  let otpHash = "";
  for (let i = 0; i < 5; i++) {
    otp = crypto.randomInt(100000, 1000000).toString();
    otpHash = hmac(`${base}:${otp}`);
    if (otpHash !== prevHash) break;
  }

  const pipe = redis.pipeline();
  pipe.set(`${base}:hash`, otpHash, "EX", config.OTP_TTL_SECONDS);
  pipe.set(`${base}:prev`, otpHash, "EX", 3600);
  pipe.set(cooldownKey, "1", "EX", config.OTP_RESEND_COOLDOWN_SECONDS);
  pipe.del(`${base}:attempts`);
  await pipe.exec();

  return { ok: true, otp, expiresInSeconds: config.OTP_TTL_SECONDS };
}

/**
 * Verifies OTP with locked-in Arvaya policy:
 * - Max 4 failed attempts -> 4-minute lockout
 * - If it fails again after the 4-minute lockout -> 30-minute lockout
 */
export async function verifyOtp(
  redis: Redis,
  purpose: OtpPurpose,
  identifier: string,
  candidateOtp: string,
): Promise<OtpResult> {
  const base = keyBase(purpose, identifier);
  const lockKey = `${base}:lock`;
  const lockTtl = await redis.ttl(lockKey);

  if (lockTtl > 0) {
    return { ok: false, code: "LOCKED_OUT", retryAfterSeconds: lockTtl };
  }

  const storedHash = await redis.get(`${base}:hash`);
  if (!storedHash) {
    return { ok: false, code: "OTP_EXPIRED" };
  }

  const candidateHash = hmac(`${base}:${candidateOtp}`);
  if (safeEq(storedHash, candidateHash)) {
    const pipe = redis.pipeline();
    pipe.del(`${base}:hash`, `${base}:attempts`, `${base}:strike`, `${base}:cooldown`);
    await pipe.exec();
    return { ok: true };
  }

  // Atomic increment prevents parallel brute-force race conditions
  const attempts = await redis.incr(`${base}:attempts`);
  await redis.expire(`${base}:attempts`, config.OTP_TTL_SECONDS);

  if (attempts >= config.OTP_MAX_ATTEMPTS) {
    const strikes = await redis.incr(`${base}:strike`);
    await redis.expire(`${base}:strike`, 3600);

    const lockoutSeconds =
      strikes >= 2 ? config.OTP_SECOND_LOCKOUT_SECONDS : config.OTP_FIRST_LOCKOUT_SECONDS;

    const pipe = redis.pipeline();
    pipe.set(lockKey, "1", "EX", lockoutSeconds);
    pipe.del(`${base}:hash`, `${base}:attempts`);
    await pipe.exec();

    return { ok: false, code: "LOCKED_OUT", retryAfterSeconds: lockoutSeconds };
  }

  return {
    ok: false,
    code: "OTP_INVALID",
    remainingAttempts: config.OTP_MAX_ATTEMPTS - attempts,
  };
}
