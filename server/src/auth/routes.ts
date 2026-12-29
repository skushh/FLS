import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { z } from "zod";

import { writeAudit } from "../audit/audit";
import { db } from "../db/client";
import { users } from "../db/schema";
import { env } from "../env";
import { actorOf, type AppEnv } from "../http/env";
import { CLIENT_HEADER, requireAuth, SESSION_COOKIE } from "../http/middleware";
import { AppError, invalid, unauthorized } from "../lib/errors";
import { hashPassword, passwordProblems, verifyPassword } from "../lib/password";
import { createLimiter } from "../lib/rate-limit";
import { getSetting } from "../lib/settings";
import { parseBody } from "../lib/validate";
import { loadPrincipal, type Principal } from "./principal";
import { createSession, revokeSession, revokeUserSessions } from "./sessions";
import { findOpenRequest } from "./signup-routes";

/** What the app needs to know about the signed-in user. */
export const principalView = (p: Principal) => ({
  id: p.userId,
  username: p.username,
  employeeId: p.employeeId,
  fullName: p.fullName,
  mustChangePassword: p.mustChangePassword,
  roles: p.roles.map((r) => ({ code: r.code, name: r.name, scopeType: r.scopeType, scopeId: r.scopeId })),
  permissions: [...p.permissions.keys()].sort(),
  // Lets the UI offer only roles the user may grant (the server re-checks).
  maxRank: p.maxRank,
  isTop: p.isTop,
});

// Equalizes response time when the username does not exist (no user enumeration).
const DUMMY_HASH = await hashPassword("dummy-password-for-timing-0");

const loginLimiter = createLimiter(30, 15 * 60_000);

const loginSchema = z.object({
  /** Username or email address. */
  username: z.string().trim().toLowerCase().min(1, "Enter your username or email.").max(160),
  password: z.string().min(1, "Enter your password.").max(256),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(256),
  newPassword: z.string().min(1, "Enter a new password.").max(256),
});

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/login", async (c) => {
  const meta = c.get("meta");
  if (!loginLimiter.take(meta.ip ?? "unknown")) {
    throw new AppError(429, "TOO_MANY_ATTEMPTS", "Too many sign-in attempts. Please wait a few minutes.");
  }
  const { username: identifier, password } = await parseBody(c, loginSchema);
  const failed = "Username or password is incorrect.";
  const byEmail = identifier.includes("@");

  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      passwordHash: users.passwordHash,
      status: users.status,
      failedLoginCount: users.failedLoginCount,
      lockedUntil: users.lockedUntil,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(byEmail ? eq(users.email, identifier) : eq(users.username, identifier));

  if (!user || user.deletedAt) {
    // A self sign-up that is not approved yet: explain, but only with the right password.
    const pending = await findOpenRequest(identifier);
    if (pending && (await verifyPassword(password, pending.passwordHash))) {
      throw new AppError(
        403,
        "ACCOUNT_PENDING",
        pending.status === "PENDING_VERIFICATION"
          ? "Please confirm your email first. Open the link we sent to your inbox."
          : "Your account request is waiting for the FRSD Secretary's approval. You will receive an email once it is approved.",
      );
    }
    if (!pending) await verifyPassword(password, DUMMY_HASH);
    await writeAudit({ userId: null, username: identifier, ...meta }, { action: "LOGIN_FAILED", remarks: "Unknown username or email" });
    throw unauthorized(failed);
  }
  const username = user.username;

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await writeAudit(
      { userId: user.id, username, ...meta },
      { action: "LOGIN_FAILED", entityType: "user", entityId: user.id, remarks: "Account locked" },
    );
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    throw new AppError(423, "ACCOUNT_LOCKED", `Too many failed attempts. Try again in ${minutes} minute(s).`);
  }

  if (!(await verifyPassword(password, user.passwordHash))) {
    const max = await getSetting<number>("security.max_failed_logins", 5);
    const lockMinutes = await getSetting<number>("security.lockout_minutes", 15);
    const count = user.failedLoginCount + 1;
    const lock = count >= max;
    await db
      .update(users)
      .set({
        failedLoginCount: lock ? 0 : count,
        lockedUntil: lock ? new Date(Date.now() + lockMinutes * 60_000) : user.lockedUntil,
      })
      .where(eq(users.id, user.id));
    await writeAudit(
      { userId: user.id, username, ...meta },
      {
        action: lock ? "LOGIN_LOCKED" : "LOGIN_FAILED",
        entityType: "user",
        entityId: user.id,
        remarks: lock ? `Locked for ${lockMinutes} minutes after ${max} failed attempts` : "Wrong password",
      },
    );
    throw unauthorized(failed);
  }

  // Correct password: only now reveal a disabled account.
  if (user.status !== "ACTIVE") {
    throw new AppError(403, "ACCOUNT_DISABLED", "This account is disabled. Contact the administrator.");
  }

  const { token, expiresAt } = await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where(eq(users.id, user.id));
    const s = await createSession(user.id, meta, tx);
    await writeAudit({ userId: user.id, username, ...meta }, { action: "LOGIN", entityType: "user", entityId: user.id }, tx);
    return s;
  });

  const isNative = c.req.header(CLIENT_HEADER) === "native";
  if (!isNative) {
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      secure: env.cookieSecure,
      sameSite: env.COOKIE_SAMESITE === "none" ? "None" : env.COOKIE_SAMESITE === "strict" ? "Strict" : "Lax",
      path: "/",
      expires: expiresAt,
    });
  }

  const principal = await loadPrincipal(user.id, "");
  return c.json({
    user: principal ? principalView(principal) : null,
    expiresAt: expiresAt.toISOString(),
    // Native apps keep the token in the device's secure storage. Web uses the httpOnly cookie only.
    ...(isNative ? { token } : {}),
  });
});

authRoutes.use("/logout", requireAuth);
authRoutes.post("/logout", async (c) => {
  const p = c.get("principal");
  await revokeSession(p.sessionId);
  await writeAudit(actorOf(p, c.get("meta")), { action: "LOGOUT", entityType: "user", entityId: p.userId });
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: env.cookieSecure });
  return c.json({ ok: true });
});

authRoutes.use("/me", requireAuth);
authRoutes.get("/me", (c) => c.json({ user: principalView(c.get("principal")) }));

authRoutes.use("/change-password", requireAuth);
authRoutes.post("/change-password", async (c) => {
  const p = c.get("principal");
  const { currentPassword, newPassword } = await parseBody(c, changePasswordSchema);

  const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, p.userId));
  if (!row || !(await verifyPassword(currentPassword, row.hash))) {
    throw invalid("Current password is incorrect.", { currentPassword: "Current password is incorrect." });
  }
  const problems = passwordProblems(newPassword);
  if (problems.length) throw invalid(problems.join(" "), { newPassword: problems.join(" ") });
  if (await verifyPassword(newPassword, row.hash)) {
    throw invalid("Choose a password different from your current one.", {
      newPassword: "Choose a password different from your current one.",
    });
  }

  const hash = await hashPassword(newPassword);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash: hash, mustChangePassword: false, passwordChangedAt: sql`CURRENT_TIMESTAMP(3)` })
      .where(eq(users.id, p.userId));
    // Sign out every other device that used the old password.
    await revokeUserSessions(p.userId, p.sessionId, tx);
    await writeAudit(actorOf(p, c.get("meta")), { action: "PASSWORD_CHANGED", entityType: "user", entityId: p.userId }, tx);
  });
  return c.json({ ok: true });
});
