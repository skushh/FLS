import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { writeAudit } from "../audit/audit";
import { db } from "../db/client";
import { accountRequests, departments, divisions, employees, users } from "../db/schema";
import { env } from "../env";
import type { AppEnv } from "../http/env";
import { AppError, conflict, duplicateKeyName, invalid, isDuplicateKey } from "../lib/errors";
import { sendMailSafely } from "../lib/mailer";
import { hashPassword, passwordProblems } from "../lib/password";
import { createLimiter } from "../lib/rate-limit";
import { getSetting } from "../lib/settings";
import { newSessionToken, sha256Hex } from "../lib/tokens";
import { optionalTrimmed, parseBody, trimmed } from "../lib/validate";
import { notifyPermissionHolders } from "../notifications/notify";

/**
 * Public self sign-up (no session needed):
 *   GET  /options  departments/divisions for the form
 *   POST /         submit a request → verification email
 *   POST /verify   confirm the email → waits for an Administrator
 *   POST /resend   send the verification email again
 *
 * Nothing here creates a user or employee; that happens only when an
 * Administrator approves the request (modules/account-requests).
 */
export const signupRoutes = new Hono<AppEnv>();

const signupLimiter = createLimiter(5, 60 * 60_000);
const resendLimiter = createLimiter(5, 60 * 60_000);

const email = z.string().trim().toLowerCase().max(160).pipe(z.email("Enter a valid email address."));

const signupSchema = z.object({
  employeeNo: trimmed(32),
  fullName: trimmed(160),
  email,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Use at least 3 characters.")
    .max(64)
    .regex(/^[a-z0-9._-]+$/, "Use letters, numbers, dots, dashes or underscores only."),
  password: z.string().min(1, "Choose a password.").max(256),
  departmentId: z.number().int().positive("Choose your department."),
  divisionId: z.number().int().positive().nullish(),
  position: optionalTrimmed(120),
});

async function ensureEnabled() {
  if (!(await getSetting<boolean>("signup.enabled", true))) {
    throw new AppError(403, "SIGNUP_DISABLED", "Account requests are turned off. Please contact the FRSD Secretary.");
  }
}

const verifyLink = (token: string) => `${env.APP_URL.replace(/\/$/, "")}/verify-email?token=${encodeURIComponent(token)}`;

function verificationMail(to: string, name: string, token: string, hours: number) {
  return {
    to,
    subject: "Confirm your email – FRSD File Library System",
    greeting: `Hello ${name},`,
    paragraphs: [
      "We received a request to create an account in the FRSD File Library System.",
      "Confirm your email address to continue. After you confirm, the FRSD Secretary reviews your request and assigns your access.",
    ],
    action: { label: "Confirm my email", url: verifyLink(token) },
    note: `The link works once and expires in ${hours} hours. If you did not ask for an account, ignore this email.`,
  };
}

/** Marks unverified requests whose link has expired, freeing their username and email. */
async function expireStale() {
  await db
    .update(accountRequests)
    .set({ status: "EXPIRED", verifyTokenHash: null })
    .where(and(eq(accountRequests.status, "PENDING_VERIFICATION"), lt(accountRequests.verifyExpiresAt, new Date())));
}

signupRoutes.get("/options", async (c) => {
  const [depts, divs] = await Promise.all([
    db.select({ id: departments.id, code: departments.code, name: departments.name }).from(departments).where(eq(departments.isActive, true)).orderBy(asc(departments.name)),
    db
      .select({ id: divisions.id, departmentId: divisions.departmentId, name: divisions.name })
      .from(divisions)
      .where(eq(divisions.isActive, true))
      .orderBy(asc(divisions.name)),
  ]);
  return c.json({ enabled: await getSetting<boolean>("signup.enabled", true), departments: depts, divisions: divs });
});

signupRoutes.post("/", async (c) => {
  await ensureEnabled();
  const meta = c.get("meta");
  if (!signupLimiter.take(meta.ip ?? "unknown")) {
    throw new AppError(429, "TOO_MANY_ATTEMPTS", "Too many account requests from this device. Please try again later.");
  }
  const body = await parseBody(c, signupSchema);

  const domains = await getSetting<string[]>("signup.allowed_email_domains", []);
  if (domains.length && !domains.some((d) => body.email.endsWith(`@${d.toLowerCase()}`))) {
    const msg = `Use your cooperative email address (${domains.map((d) => `@${d}`).join(", ")}).`;
    throw invalid(msg, { email: msg });
  }
  const problems = passwordProblems(body.password);
  if (problems.length) throw invalid(problems.join(" "), { password: problems.join(" ") });

  await expireStale();

  // Friendly checks first; the unique indexes remain the final guard against races.
  const [takenUsername] = await db.select({ id: users.id }).from(users).where(eq(users.username, body.username));
  if (takenUsername) throw conflict("This username is already taken.", { username: "Already taken." });
  const [takenEmail] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email));
  if (takenEmail) throw conflict("An account with this email already exists. Try signing in.", { email: "Already has an account." });
  const [existingAccount] = await db
    .select({ id: users.id })
    .from(employees)
    .innerJoin(users, and(eq(users.employeeId, employees.id), isNull(users.deletedAt)))
    .where(eq(employees.employeeNo, body.employeeNo));
  if (existingAccount) {
    throw conflict("This employee ID already has an account. Ask the FRSD Secretary to reset your password.", { employeeNo: "Already has an account." });
  }

  const [dept] = await db.select({ id: departments.id }).from(departments).where(and(eq(departments.id, body.departmentId), eq(departments.isActive, true)));
  if (!dept) throw invalid("Choose your department.", { departmentId: "Choose your department." });
  if (body.divisionId) {
    const [div] = await db.select({ departmentId: divisions.departmentId }).from(divisions).where(eq(divisions.id, body.divisionId));
    if (!div || div.departmentId !== body.departmentId) throw invalid("This division is not part of the chosen department.", { divisionId: "Not part of the department." });
  }

  const hours = await getSetting<number>("signup.verify_hours", 48);
  const token = newSessionToken();
  const passwordHash = await hashPassword(body.password);
  try {
    const id = await db.transaction(async (tx) => {
      const [res] = await tx.insert(accountRequests).values({
        employeeNo: body.employeeNo,
        fullName: body.fullName,
        email: body.email,
        username: body.username,
        passwordHash,
        departmentId: body.departmentId,
        divisionId: body.divisionId ?? null,
        position: body.position ?? null,
        verifyTokenHash: sha256Hex(token),
        verifyExpiresAt: new Date(Date.now() + hours * 3_600_000),
        requestIp: meta.ip,
      });
      await writeAudit(
        { userId: null, username: body.username, ...meta },
        {
          action: "SIGNUP_REQUESTED",
          entityType: "account_request",
          entityId: res.insertId,
          after: { employeeNo: body.employeeNo, fullName: body.fullName, email: body.email, username: body.username },
        },
        tx,
      );
      return res.insertId;
    });
    await sendMailSafely(verificationMail(body.email, body.fullName, token, hours));
    return c.json({ id, email: body.email }, 201);
  } catch (err) {
    if (isDuplicateKey(err)) {
      const key = duplicateKeyName(err) ?? "";
      if (key.includes("email")) throw conflict("A request with this email is already waiting. Check your inbox for the confirmation link.", { email: "Request already pending." });
      throw conflict("This username is already requested by someone else.", { username: "Already taken." });
    }
    throw err;
  }
});

signupRoutes.post("/verify", async (c) => {
  const { token } = await parseBody(c, z.object({ token: z.string().min(10).max(200) }));
  const meta = c.get("meta");

  const result = await db.transaction(async (tx) => {
    const [req] = await tx.select().from(accountRequests).where(eq(accountRequests.verifyTokenHash, sha256Hex(token))).for("update");
    if (!req || req.status !== "PENDING_VERIFICATION") {
      throw new AppError(404, "LINK_INVALID", "This link is invalid or has already been used.");
    }
    if (req.verifyExpiresAt && req.verifyExpiresAt < new Date()) {
      await tx.update(accountRequests).set({ status: "EXPIRED", verifyTokenHash: null }).where(eq(accountRequests.id, req.id));
      return { expired: true as const };
    }
    await tx
      .update(accountRequests)
      .set({ status: "PENDING_APPROVAL", emailVerifiedAt: new Date(), verifyTokenHash: null, verifyExpiresAt: null })
      .where(eq(accountRequests.id, req.id));
    await writeAudit({ userId: null, username: req.username, ...meta }, { action: "SIGNUP_EMAIL_VERIFIED", entityType: "account_request", entityId: req.id }, tx);
    await notifyPermissionHolders(tx, "user.manage", {
      type: "ACCOUNT_REQUEST",
      title: "New account request",
      body: `${req.fullName} (${req.employeeNo}, ${req.email}) is waiting for approval.`,
      entityType: "account_request",
      entityId: req.id,
    });
    return { expired: false as const, fullName: req.fullName };
  });

  if (result.expired) {
    throw new AppError(422, "LINK_EXPIRED", "This link has expired. Please submit a new account request.");
  }
  return c.json({ ok: true, fullName: result.fullName });
});

signupRoutes.post("/resend", async (c) => {
  const meta = c.get("meta");
  const { email: address } = await parseBody(c, z.object({ email }));
  // Same answer whether or not a request exists (no email enumeration).
  const ok = c.json({ ok: true });
  if (!resendLimiter.take(`${meta.ip ?? "unknown"}:${address}`)) return ok;

  await expireStale();
  const [req] = await db
    .select()
    .from(accountRequests)
    .where(and(eq(accountRequests.email, address), eq(accountRequests.status, "PENDING_VERIFICATION")));
  if (!req) return ok;

  const hours = await getSetting<number>("signup.verify_hours", 48);
  const token = newSessionToken();
  await db
    .update(accountRequests)
    .set({ verifyTokenHash: sha256Hex(token), verifyExpiresAt: new Date(Date.now() + hours * 3_600_000) })
    .where(eq(accountRequests.id, req.id));
  await sendMailSafely(verificationMail(req.email, req.fullName, token, hours));
  return ok;
});

/** Pending request matching a sign-in identifier, used to explain why sign-in is not possible yet. */
export async function findOpenRequest(identifier: string) {
  const [req] = await db
    .select({ status: accountRequests.status, passwordHash: accountRequests.passwordHash })
    .from(accountRequests)
    .where(
      and(
        sql`${accountRequests.activeMarker} = 1`,
        identifier.includes("@") ? eq(accountRequests.email, identifier) : eq(accountRequests.username, identifier),
      ),
    );
  return req ?? null;
}
