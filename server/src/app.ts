import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";

import { authRoutes } from "./auth/routes";
import { signupRoutes } from "./auth/signup-routes";
import { accountRequestRoutes } from "./modules/account-requests/routes";
import { db } from "./db/client";
import { env } from "./env";
import type { AppEnv } from "./http/env";
import { CLIENT_HEADER, requestMeta, requireAuth, requireClientHeader } from "./http/middleware";
import { AppError } from "./lib/errors";
import { auditRoutes } from "./modules/audit/routes";
import { categoryRoutes } from "./modules/categories/routes";
import { employeeRoutes } from "./modules/employees/routes";
import { fileRoutes } from "./modules/files/routes";
import { loanRoutes } from "./modules/loans/routes";
import { locationRoutes } from "./modules/locations/routes";
import { notificationRoutes } from "./modules/notifications/routes";
import { orgRoutes } from "./modules/org/routes";
import { roleRoutes } from "./modules/roles/routes";
import { userRoutes } from "./modules/users/routes";

/** Builds the API. Kept separate from index.ts so tests can call app.request(). */
export function createApp() {
  const app = new Hono<AppEnv>();

  app.use("*", secureHeaders());
  app.use(
    "/api/*",
    cors({
      origin: env.CORS_ORIGINS,
      credentials: true,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowHeaders: ["Content-Type", "Authorization", CLIENT_HEADER],
      maxAge: 600,
    }),
  );
  app.use("/api/*", requestMeta);

  /** Liveness + database reachability, for the cloud host's health checks. */
  app.get("/api/health", async (c) => {
    try {
      await db.execute(sql`select 1`);
      return c.json({ status: "ok", database: "up", time: new Date().toISOString() });
    } catch {
      return c.json({ status: "degraded", database: "down" }, 503);
    }
  });

  const v1 = new Hono<AppEnv>();
  v1.use("*", requireClientHeader);
  v1.route("/auth/sign-up", signupRoutes); // public: self sign-up
  v1.route("/auth", authRoutes);

  // Everything below requires a signed-in user. The check is attached per path
  // (not to a router mounted at "/") so it can never cover /auth/login.
  const secured: [string, Hono<AppEnv>][] = [
    ["/org", orgRoutes],
    ["/employees", employeeRoutes],
    ["/categories", categoryRoutes],
    ["/locations", locationRoutes],
    ["/files", fileRoutes],
    ["/loans", loanRoutes],
    ["/users", userRoutes],
    ["/account-requests", accountRequestRoutes],
    ["/roles", roleRoutes],
    ["/audit-logs", auditRoutes],
    ["/notifications", notificationRoutes],
  ];
  for (const [path, router] of secured) {
    v1.use(path, requireAuth);
    v1.use(`${path}/*`, requireAuth);
    v1.route(path, router);
  }

  app.route("/api/v1", v1);

  app.notFound((c) => c.json({ error: { code: "NOT_FOUND", message: "Not found." } }, 404));
  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json({ error: { code: err.code, message: err.message, fields: err.fields } }, err.status);
    }
    if (err instanceof HTTPException) {
      return c.json({ error: { code: "HTTP_ERROR", message: err.message } }, err.status);
    }
    console.error(err);
    // Never leak internal error details to clients.
    return c.json({ error: { code: "INTERNAL", message: "Something went wrong. Please try again." } }, 500);
  });

  return app;
}
