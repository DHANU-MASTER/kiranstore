import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import { Pool } from "pg";
import { Redis } from "ioredis";
import { config } from "./config.js";
import { registerAdminRoutes } from "./routes/admin.js";

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (req: any, reply: any) => Promise<void>;
  }
}

const app = Fastify({
  logger: { level: config.LOG_LEVEL },
  bodyLimit: 1024 * 1024, // 1 MB max JSON payload (DoS protection)
  trustProxy: true,
});
const db = new Pool({ connectionString: config.DATABASE_URL, max: config.DB_POOL_MAX });
const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 });

await app.register(helmet);
await app.register(cors, {
  origin: process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",") : ["http://localhost:5173"],
  credentials: true,
});
await app.register(jwt, { secret: config.JWT_SECRET });

// Global Redis-backed per-IP rate limit (120 req/min)
app.addHook("onRequest", async (req, reply) => {
  const key = `samanvaya:rl:${req.ip}`;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, 60);
  if (count > 120) {
    return reply.code(429).send({ error: "Too many requests. Please slow down." });
  }
});

// Never leak stack traces or internal DB errors to clients
app.setErrorHandler((err: any, _req, reply) => {
  app.log.error(err);
  const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
  return reply.code(status).send({
    error: status === 500 ? "Internal server error" : err.message,
  });
});

app.decorate("authenticate", async (req: any, reply: any) => {
  try {
    await req.jwtVerify();
  } catch {
    return reply.code(401).send({ error: "Unauthorized" });
  }
});

app.get("/health", async () => ({ status: "ok", service: "samanvaya-admin-backend" }));

registerAdminRoutes(app, db, redis);

const shutdown = async () => {
  await app.close();
  await db.end();
  await redis.quit();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.PORT, host: "0.0.0.0" });
