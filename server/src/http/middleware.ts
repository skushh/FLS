import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";

import type { PermissionKey } from "../../../shared/permissions";
import { hasPermission, loadPrincipal } from "../auth/principal";
import { resolveSession } from "../auth/sessions";
import { env } from "../env";
import { AppError, forbidden, unauthorized } from "../lib/errors";
import type { AppEnv } from "./env";

/** Cookie name; the __Host- prefix (HTTPS only) pins it to this exact host. */
export const SESSION_COOKIE = env.cookieSecure ? "__Host-fls_session" : "fls_session";

/** Header every client sends; also used to tell web (cookie) from native (bearer token). */
export const CLIENT_HEADER = "X-FLS-Client";

/** Records client IP and user agent for audit entries. */
export const requestMeta = createMiddleware<AppEnv>(async (c, next) => {
  let ip: string | null = null;
  if (env.TRUST_PROXY) ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (!ip) {
    try {
      ip = getConnInfo(c).remote.address ?? null;
    } catch {
      ip = null;
    }
  }
  c.set("meta", { ip, userAgent: c.req.header("user-agent") ?? null });
  await next();
});

/**
 * CSRF protection for cookie sessions: state-changing requests must carry the
 * custom X-FLS-Client header. Browsers cannot add custom headers to a
 * cross-site form post, and CORS blocks them from other origins.
 */
export const requireClientHeader = createMiddleware<AppEnv>(async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method) && !c.req.header(CLIENT_HEADER)) {
    throw new AppError(403, "CLIENT_HEADER_MISSING", "Request rejected.");
  }
  await next();
});

function readToken(c: Context<AppEnv>) {
  const auth = c.req.header("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  return getCookie(c, SESSION_COOKIE) ?? null;
}

/** Routes still reachable while a password change is pending. */
const PASSWORD_CHANGE_ALLOWED = new Set(["/api/v1/auth/me", "/api/v1/auth/logout", "/api/v1/auth/change-password"]);

/** Requires a valid session and loads the principal (roles, permissions, scopes). */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = readToken(c);
  if (!token) throw unauthorized();
  const session = await resolveSession(token);
  if (!session) throw unauthorized("Your session has ended. Please sign in again.");
  const principal = await loadPrincipal(session.userId, session.sessionId);
  if (!principal) throw unauthorized("Your account is not active. Contact the administrator.");

  if (principal.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.has(c.req.path)) {
    throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Please change your password to continue.");
  }
  c.set("principal", principal);
  await next();
});

/** Allows the request if the user holds ANY of the listed permissions. */
export const requirePermission = (...keys: PermissionKey[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const p = c.get("principal");
    if (!keys.some((k) => hasPermission(p, k))) throw forbidden();
    await next();
  });
