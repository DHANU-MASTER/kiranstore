import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.string().default("info"),
  DATABASE_URL: z.string().min(1),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(20),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  OTP_HMAC_SECRET: z.string().min(16),
  ORDER_CANCEL_EDIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(120),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(4),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(60),
  OTP_FIRST_LOCKOUT_SECONDS: z.coerce.number().int().positive().default(240),
  OTP_SECOND_LOCKOUT_SECONDS: z.coerce.number().int().positive().default(1800),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
});

export const config = envSchema.parse(process.env);
