import { and, asc, eq, isNull, like, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { writeAudit } from "../../audit/audit";
import { db, type Tx } from "../../db/client";
import { departments, divisions, employees, users } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, invalid, isDuplicateKey, notFound } from "../../lib/errors";
import { likeEscape, offsetOf, toPage } from "../../lib/pagination";
import { idParam, optionalTrimmed, pageQuery, parseBody, parseQuery, trimmed } from "../../lib/validate";

/**
 * Employee directory. Every borrower and every system user is an employee.
 * Read: employee.view (or user.manage, to pick an employee for a new account).
 * Write: employee.manage.
 */
export const employeeRoutes = new Hono<AppEnv>();

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  divisionId: z.coerce.number().int().positive().optional(),
  active: z.enum(["true", "false", "all"]).default("true"),
  withoutAccount: z.enum(["true", "false"]).optional(),
  ...pageQuery,
});

const employeeColumns = {
  id: employees.id,
  employeeNo: employees.employeeNo,
  fullName: employees.fullName,
  position: employees.position,
  email: employees.email,
  contactNo: employees.contactNo,
  departmentId: employees.departmentId,
  departmentName: departments.name,
  divisionId: employees.divisionId,
  divisionName: divisions.name,
  isActive: employees.isActive,
  userId: users.id,
  username: users.username,
};

employeeRoutes.get("/", requirePermission("employee.view", "user.manage"), async (c) => {
  const q = parseQuery(c, listQuery);
  const where = and(
    isNull(employees.deletedAt),
    q.q ? or(like(employees.fullName, likeEscape(q.q)), like(employees.employeeNo, likeEscape(q.q))) : undefined,
    q.departmentId ? eq(employees.departmentId, q.departmentId) : undefined,
    q.divisionId ? eq(employees.divisionId, q.divisionId) : undefined,
    q.active === "all" ? undefined : eq(employees.isActive, q.active === "true"),
    q.withoutAccount === "true" ? isNull(users.id) : undefined,
  );
  const base = db
    .select(employeeColumns)
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(divisions, eq(divisions.id, employees.divisionId))
    .leftJoin(users, and(eq(users.employeeId, employees.id), isNull(users.deletedAt)))
    .where(where);

  const [items, [count]] = await Promise.all([
    base.orderBy(asc(employees.fullName)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize)),
    db
      .select({ n: sql<number>`count(*)` })
      .from(employees)
      .leftJoin(users, and(eq(users.employeeId, employees.id), isNull(users.deletedAt)))
      .where(where),
  ]);
  return c.json(toPage(items, Number(count?.n ?? 0), q.page, q.pageSize));
});

employeeRoutes.get("/:id", requirePermission("employee.view", "user.manage"), async (c) => {
  const id = idParam(c);
  const [row] = await db
    .select(employeeColumns)
    .from(employees)
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .leftJoin(divisions, eq(divisions.id, employees.divisionId))
    .leftJoin(users, and(eq(users.employeeId, employees.id), isNull(users.deletedAt)))
    .where(and(eq(employees.id, id), isNull(employees.deletedAt)));
  if (!row) throw notFound("Employee");
  return c.json(row);
});

const employeeSchema = z.object({
  employeeNo: trimmed(32),
  fullName: trimmed(160),
  position: optionalTrimmed(120),
  email: z
    .string()
    .trim()
    .max(160)
    .transform((v) => (v === "" ? null : v))
    .pipe(z.email("Enter a valid email address.").nullable())
    .nullish(),
  contactNo: optionalTrimmed(40),
  departmentId: z.number().int().positive(),
  divisionId: z.number().int().positive().nullish(),
});

/** A division, when given, must belong to the chosen department. */
async function checkDivision(tx: Tx, departmentId: number, divisionId: number | null | undefined) {
  const [dept] = await tx.select({ id: departments.id }).from(departments).where(eq(departments.id, departmentId));
  if (!dept) throw invalid("Choose a valid department.", { departmentId: "Choose a valid department." });
  if (!divisionId) return;
  const [div] = await tx.select({ departmentId: divisions.departmentId }).from(divisions).where(eq(divisions.id, divisionId));
  if (!div || div.departmentId !== departmentId) {
    throw invalid("This division is not part of the chosen department.", { divisionId: "Not part of the department." });
  }
}

employeeRoutes.post("/", requirePermission("employee.manage"), async (c) => {
  const body = await parseBody(c, employeeSchema);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  try {
    const id = await db.transaction(async (tx) => {
      await checkDivision(tx, body.departmentId, body.divisionId);
      const [res] = await tx.insert(employees).values({ ...body, divisionId: body.divisionId ?? null });
      await writeAudit(actor, { action: "EMPLOYEE_CREATED", entityType: "employee", entityId: res.insertId, after: body }, tx);
      return res.insertId;
    });
    return c.json({ id }, 201);
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("This employee number is already registered.", { employeeNo: "Already registered." });
    throw err;
  }
});

const employeeUpdateSchema = employeeSchema.partial().extend({ isActive: z.boolean().optional() });

employeeRoutes.patch("/:id", requirePermission("employee.manage"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, employeeUpdateSchema);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  try {
    await db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(employees)
        .where(and(eq(employees.id, id), isNull(employees.deletedAt)))
        .for("update");
      if (!before) throw notFound("Employee");

      if (body.departmentId !== undefined || body.divisionId !== undefined) {
        await checkDivision(tx, body.departmentId ?? before.departmentId, body.divisionId === undefined ? before.divisionId : body.divisionId);
      }
      if (body.isActive === false && before.isActive) {
        const [account] = await tx
          .select({ status: users.status })
          .from(users)
          .where(and(eq(users.employeeId, id), isNull(users.deletedAt)));
        if (account?.status === "ACTIVE") {
          throw conflict("This employee still has an active system account. Disable the account first.");
        }
      }

      await tx.update(employees).set(body).where(eq(employees.id, id));
      const changedKeys = Object.keys(body) as (keyof typeof body)[];
      await writeAudit(
        actor,
        {
          action: "EMPLOYEE_UPDATED",
          entityType: "employee",
          entityId: id,
          before: Object.fromEntries(changedKeys.map((k) => [k, before[k as keyof typeof before]])),
          after: body,
        },
        tx,
      );
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("This employee number is already registered.", { employeeNo: "Already registered." });
    throw err;
  }
  return c.json({ ok: true });
});
