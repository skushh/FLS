import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { SCOPE_TYPES } from "../../../../shared/permissions";
import { writeAudit } from "../../audit/audit";
import { db } from "../../db/client";
import { accountRequests, departments, divisions, employees, userRoles, users } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, duplicateKeyName, isDuplicateKey, notFound } from "../../lib/errors";
import { sendMailSafely } from "../../lib/mailer";
import { offsetOf, toPage } from "../../lib/pagination";
import { idParam, pageQuery, parseBody, parseQuery } from "../../lib/validate";
import { env } from "../../env";
import { notifyHead } from "../../notifications/notify";
import { checkGrantableRole, checkScope, scopeLabel } from "../users/service";

/**
 * Review of self sign-up requests (user.manage).
 * Approving creates the employee record (or links the existing one with the
 * same employee ID), the user account with the password the applicant chose,
 * and the role grant — all in one transaction.
 */
export const accountRequestRoutes = new Hono<AppEnv>();
accountRequestRoutes.use("*", requirePermission("user.manage"));

const listQuery = z.object({
  status: z.enum(["open", "PENDING_VERIFICATION", "PENDING_APPROVAL", "APPROVED", "REJECTED", "EXPIRED"]).default("PENDING_APPROVAL"),
  ...pageQuery,
});

accountRequestRoutes.get("/", async (c) => {
  const q = parseQuery(c, listQuery);
  const where =
    q.status === "open"
      ? inArray(accountRequests.status, ["PENDING_VERIFICATION", "PENDING_APPROVAL"])
      : eq(accountRequests.status, q.status);
  const [rows, [count]] = await Promise.all([
    db
      .select({
        id: accountRequests.id,
        employeeNo: accountRequests.employeeNo,
        fullName: accountRequests.fullName,
        email: accountRequests.email,
        username: accountRequests.username,
        position: accountRequests.position,
        status: accountRequests.status,
        requestedAt: accountRequests.requestedAt,
        emailVerifiedAt: accountRequests.emailVerifiedAt,
        decidedAt: accountRequests.decidedAt,
        decisionRemarks: accountRequests.decisionRemarks,
        departmentId: accountRequests.departmentId,
        departmentName: departments.name,
        divisionId: accountRequests.divisionId,
        divisionName: divisions.name,
        // An employee already registered under this ID (the account will be linked to it).
        existingEmployeeId: employees.id,
        existingEmployeeName: employees.fullName,
        existingEmployeeActive: employees.isActive,
        existingAccountId: users.id,
      })
      .from(accountRequests)
      .innerJoin(departments, eq(departments.id, accountRequests.departmentId))
      .leftJoin(divisions, eq(divisions.id, accountRequests.divisionId))
      .leftJoin(employees, and(eq(employees.employeeNo, accountRequests.employeeNo), isNull(employees.deletedAt)))
      .leftJoin(users, and(eq(users.employeeId, employees.id), isNull(users.deletedAt)))
      .where(where)
      .orderBy(desc(accountRequests.id))
      .limit(q.pageSize)
      .offset(offsetOf(q.page, q.pageSize)),
    db.select({ n: sql<number>`count(*)` }).from(accountRequests).where(where),
  ]);
  return c.json(toPage(rows, Number(count?.n ?? 0), q.page, q.pageSize));
});

/** Number of requests waiting for a decision (for the badge in User Management). */
accountRequestRoutes.get("/pending-count", async (c) => {
  const [row] = await db.select({ n: sql<number>`count(*)` }).from(accountRequests).where(eq(accountRequests.status, "PENDING_APPROVAL"));
  return c.json({ count: Number(row?.n ?? 0) });
});

const approveSchema = z.object({
  roleId: z.number().int().positive(),
  scopeType: z.enum(SCOPE_TYPES),
  scopeId: z.number().int().positive().nullish(),
  remarks: z.string().trim().max(255).optional(),
});

const signInUrl = () => `${env.APP_URL.replace(/\/$/, "")}/sign-in`;

accountRequestRoutes.post("/:id/approve", async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, approveSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));

  try {
    const result = await db.transaction(async (tx) => {
      const [req] = await tx.select().from(accountRequests).where(eq(accountRequests.id, id)).for("update");
      if (!req) throw notFound("Account request");
      if (req.status !== "PENDING_APPROVAL") {
        throw conflict(req.status === "PENDING_VERIFICATION" ? "The applicant has not confirmed their email yet." : "This request has already been decided.");
      }

      const role = await checkGrantableRole(tx, principal, body.roleId);
      const scopeId = await checkScope(tx, body.scopeType, body.scopeId);

      // Link to the existing employee record with this ID, or create one.
      const [existing] = await tx
        .select({ id: employees.id, isActive: employees.isActive, email: employees.email })
        .from(employees)
        .where(and(eq(employees.employeeNo, req.employeeNo), isNull(employees.deletedAt)));
      let employeeId: number;
      if (existing) {
        if (!existing.isActive) throw conflict("The employee record with this ID is inactive. Reactivate it in Employees first.");
        const [hasUser] = await tx.select({ id: users.id }).from(users).where(and(eq(users.employeeId, existing.id), isNull(users.deletedAt)));
        if (hasUser) throw conflict("This employee already has an account. Reject this request.");
        employeeId = existing.id;
        if (!existing.email) await tx.update(employees).set({ email: req.email }).where(eq(employees.id, existing.id));
      } else {
        const [emp] = await tx.insert(employees).values({
          employeeNo: req.employeeNo,
          fullName: req.fullName,
          email: req.email,
          position: req.position,
          departmentId: req.departmentId,
          divisionId: req.divisionId,
        });
        employeeId = emp.insertId;
      }

      // The applicant already chose (and confirmed) their own password: no forced change.
      const [userRes] = await tx.insert(users).values({
        employeeId,
        username: req.username,
        email: req.email,
        passwordHash: req.passwordHash,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      });
      const userId = userRes.insertId;
      await tx.insert(userRoles).values({ userId, roleId: role.id, scopeType: body.scopeType, scopeId, grantedBy: principal.userId });

      await tx
        .update(accountRequests)
        .set({ status: "APPROVED", decidedBy: principal.userId, decidedAt: new Date(), decisionRemarks: body.remarks ?? null, userId })
        .where(eq(accountRequests.id, id));

      const label = `${role.name} (${await scopeLabel(tx, body.scopeType, scopeId)})`;
      await writeAudit(
        actor,
        {
          action: "SIGNUP_APPROVED",
          entityType: "account_request",
          entityId: id,
          after: { userId, employeeId, username: req.username, role: label, linkedExistingEmployee: !!existing },
          remarks: body.remarks,
        },
        tx,
      );
      await notifyHead(
        tx,
        "ROLE_CHANGED",
        {
          title: "Account request approved",
          body: `${principal.fullName} approved "${req.username}" (${req.fullName}) as ${label}.`,
          entityType: "user",
          entityId: userId,
        },
        principal.userId,
      );
      return { userId, email: req.email, fullName: req.fullName, username: req.username, label };
    });

    await sendMailSafely({
      to: result.email,
      subject: "Your account is ready – FRSD File Library System",
      greeting: `Hello ${result.fullName},`,
      paragraphs: [
        `Your account request was approved. Sign in as "${result.username}" (or with this email address) using the password you chose.`,
        `Your access: ${result.label}.`,
      ],
      action: { label: "Sign in to FLS", url: signInUrl() },
    });
    return c.json({ userId: result.userId });
  } catch (err) {
    if (isDuplicateKey(err)) {
      const key = duplicateKeyName(err) ?? "";
      if (key.includes("email")) throw conflict("Another account already uses this email.");
      if (key.includes("employee_no")) throw conflict("This employee ID was just registered by someone else. Refresh and try again.");
      throw conflict("This username was taken by another account in the meantime. Reject the request and ask the applicant to apply again.");
    }
    throw err;
  }
});

accountRequestRoutes.post("/:id/reject", async (c) => {
  const id = idParam(c);
  const { remarks } = await parseBody(c, z.object({ remarks: z.string().trim().min(1, "Give a reason; it is sent to the applicant.").max(255) }));
  const actor = actorOf(c.get("principal"), c.get("meta"));

  const req = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(accountRequests).where(eq(accountRequests.id, id)).for("update");
    if (!r) throw notFound("Account request");
    if (r.status !== "PENDING_APPROVAL" && r.status !== "PENDING_VERIFICATION") throw conflict("This request has already been decided.");
    await tx
      .update(accountRequests)
      .set({ status: "REJECTED", decidedBy: actor.userId, decidedAt: new Date(), decisionRemarks: remarks, verifyTokenHash: null })
      .where(eq(accountRequests.id, id));
    await writeAudit(actor, { action: "SIGNUP_REJECTED", entityType: "account_request", entityId: id, before: { status: r.status }, remarks }, tx);
    return r;
  });

  await sendMailSafely({
    to: req.email,
    subject: "Your account request – FRSD File Library System",
    greeting: `Hello ${req.fullName},`,
    paragraphs: ["Your account request was not approved.", `Reason: ${remarks}`, "For questions, please contact the FRSD Secretary."],
  });
  return c.json({ ok: true });
});

