import { z } from "zod";

/** Validated environment. The server refuses to start with a bad configuration. */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().startsWith("mysql://", "DATABASE_URL must be a mysql:// URL"),
  DB_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:8081")
    .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  /** Send the session cookie only over HTTPS. Defaults to true in production. */
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  /** "lax" when the web app and API share a site (app.x.com + api.x.com); "none" otherwise. */
  COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  /** Behind a cloud load balancer, read the client IP from X-Forwarded-For. */
  TRUST_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /** Public address of the web app; used to build links in emails (e.g. email verification). */
  APP_URL: z.string().url().default("http://localhost:8081"),
  /**
   * Outgoing email (SMTP). Leave SMTP_HOST empty in development: emails are
   * then printed to the server console instead of being sent.
   */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  /** Sender shown to recipients. Empty: "FRSD File Library <SMTP_USER>" (Gmail requires its own address). */
  SMTP_FROM: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid server configuration (check server/.env):");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

const data = parsed.data;
const cookieSecure = data.COOKIE_SECURE ? data.COOKIE_SECURE === "true" : data.NODE_ENV === "production";

if (data.COOKIE_SAMESITE === "none" && !cookieSecure) {
  console.error("COOKIE_SAMESITE=none requires COOKIE_SECURE=true (browsers reject it otherwise).");
  process.exit(1);
}

export const env = { ...data, cookieSecure };
