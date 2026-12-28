import { serve } from "@hono/node-server";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";

import { db } from "./db/client";
import { env } from "./env";

/**
 * FLS API server entry point.
 * Phase 1 exposes only the health check; feature routes are added per phase
 * under /api/v1/*.
 */
const app = new Hono();

app.use("*", secureHeaders());
app.use(
  "/api/*",
  cors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  }),
);

/** Liveness + database reachability, for the cloud host's health checks. */
app.get("/api/health", async (c) => {
  try {
    await db.execute(sql`select 1`);
    return c.json({ status: "ok", database: "up", time: new Date().toISOString() });
  } catch {
    return c.json({ status: "degraded", database: "down" }, 503);
  }
});

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((err, c) => {
  console.error(err);
  // Never leak internal error details to clients.
  return c.json({ error: "Something went wrong. Please try again." }, 500);
});

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`FLS API listening on http://localhost:${info.port}`);
});
