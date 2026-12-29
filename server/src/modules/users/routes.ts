import { and, asc, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { SCOPE_TYPES } from "../../../../shared/permissions";
import { revokeUserSessions } from "../../auth/sessions";
import { writeAudit } from "../../audit/audit";
import { db } from "../../db/client";
import { departments, employees, roles, userRoles, users } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, duplicateKeyName, invalid, isDuplicateKey, notFound } from "../../lib/errors";
import { likeEscape, offsetOf, toPage } from "../../lib/pagination";
import { hashPassword, passwordProblems } from "../../lib/password";
import { idParam, pageQuery, parseBody, parseQuery } from "../../lib/validate";
import { notifyHead } from "../../notifications/notify";
import {
  assertNotLastSuperAdmin,
  checkGrantableRole,
  checkScope,
  lockManageableUser,
  scopeLabel,
} from "./service";

/** User accounts and role grants. Everything here requires user.manage. */
export const userRoutes = new Hono<AppEnv>();
userRoutes.use("*", requirePermission("user.manage"));

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "DISABLED", "LOCKED"]).optional(),
  roleId: z.coerce.number().int().positive().optional(),
  ...pageQuery,
});

/** Active grants for a set of users, with readable scope names. */
async function grantsFor(userIds: number[]) {
  if (!userIds.length) return new Map<number, unknown[]>();
  const rows = await db
    .select({
      userRoleId: userRoles.id,
      userId: userRoles.userId,
      roleId: roles.id,
      code: roles.code,
      name: roles.name,
      rank: roles.rank,
      scopeType: userRoles.scopeType,
      scopeId: userRoles.scopeId,
      scopeName: sql<string | null>`case ${userRoles.scopeType}
        when 'DIVISION' then (select name from divisions where id = ${userRoles.scopeId})
        when 'SUB_OFFICE' then (select name from sub_offices where id = ${userRoles.scopeId})
        else null end`,
      grantedAt: userRoles.grantedAt,
    })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(inArray(userRoles.userId, userIds), isNull(userRoles.revokedAt)))
    .orderBy(sql`${roles.rank} desc`);
  const map = new Map<number, unknown[]>();
  for (const { userId, ...g } of rows) map.set(userId, [...(map.get(userId) ?? []), g]);
  return map;
}

const userColumns = {
  id: users.id,
  username: users.username,
  email: users.email,
  status: users.status,
  mustChangePassword: users.mustChangePassword,
  lockedUntil: users.lockedUntil,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  employeeId: employees.id,
  employeeNo: employees.employeeNo,
  fullName: employees.fullName,
  position: employees.position,
  departmentName: departments.name,
};

userRoutes.get("/", async (c) => {
  const q = parseQuery(c, listQuery);
  const now = new Date();
  const where = and(
    isNull(users.deletedAt),
    q.q
      ? or(
          like(users.username, likeEscape(q.q)),
          like(users.email, likeEscape(q.q)),
          like(employees.fullName, likeEscape(q.q)),
          like(employees.employeeNo, likeEscape(q.q)),
        )
      : undefined,
    q.status === "LOCKED" ? sql`${users.lockedUntil} > ${now}` : q.status ? eq(users.status, q.status) : undefined,
    q.roleId
      ? sql`exists (select 1 from user_roles ur where ur.user_id = ${users.id} and ur.role_id = ${q.roleId} and ur.revoked_at is null)`
      : undefined,
  );
  const from = db
    .select(userColumns)
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(where);

  const [rows, [count]] = await Promise.all([
    from.orderBy(asc(employees.fullName)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize)),
    db
      .select({ n: sql<number>`count(*)` })
      .from(users)
      .innerJoin(employees, eq(employees.id, users.employeeId))
      .where(where),
  ]);
  const grants = await grantsFor(rows.map((r) => r.id));
  const items = rows.map((r) => ({ ...r, roles: grants.get(r.id) ?? [] }));
  return c.json(toPage(items, Number(count?.n ?? 0), q.page, q.pageSize));
});

userRoutes.get("/:id", async (c) => {
  const id = idParam(c);
  const [row] = await db
    .select(userColumns)
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .innerJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(eq(users.id, id), isNull(users.deletedAt)));
  if (!row) throw notFound("User");
  const grants = await grantsFor([id]);
  return c.json({ ...row, roles: grants.get(id) ?? [] });
});

const grantSchema = z.object({
  roleId: z.number().int().positive(),
  scopeType: z.enum(SCOPE_TYPES),
  scopeId: z.number().int().positive().nullish(),
});

const password = z.string().min(1, "Enter a temporary password.").max(256);

const createSchema = z.object({
  employeeId: z.number().int().positive(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Use at least 3 characters.")
    .max(64)
    .regex(/^[a-z0-9._-]+$/, "Use letters, numbers, dots, dashes or underscores only."),
  /** Optional; lets the user sign in with their email too. */
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(160)
    .transform((v) => (v === "" ? null : v))
    .pipe(z.email("Enter a valid email address.").nullable())
    .nullish(),
  temporaryPassword: password,
  roles: z.array(grantSchema).min(1, "Give the account at least one role."),
});

function checkPassword(pw: string, field: string) {
  const problems = passwordProblems(pw);
  if (problems.length) throw invalid(problems.join(" "), { [field]: problems.join(" ") });
}

userRoutes.post("/", async (c) => {
  const body = await parseBody(c, createSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  checkPassword(body.temporaryPassword, "temporaryPassword");
  const passwordHash = await hashPassword(body.temporaryPassword);

  try {
    const id = await db.transaction(async (tx) => {
      const [emp] = await tx
        .select({ id: employees.id, isActive: employees.isActive, fullName: employees.fullName })
        .from(employees)
        .where(and(eq(employees.id, body.employeeId), isNull(employees.deletedAt)));
      if (!emp) throw invalid("Choose a valid employee.", { employeeId: "Choose a valid employee." });
      if (!emp.isActive) throw invalid("This employee is inactive.", { employeeId: "Employee is inactive." });

      const [res] = await tx
        .insert(users)
        .values({ employeeId: emp.id, username: body.username, email: body.email ?? null, passwordHash, mustChangePassword: true });
      const userId = res.insertId;

      const granted: string[] = [];
      for (const g of body.roles) {
        const role = await checkGrantableRole(tx, principal, g.roleId);
        const scopeId = await checkScope(tx, g.scopeType, g.scopeId);
        await tx.insert(userRoles).values({ userId, roleId: role.id, scopeType: g.scopeType, scopeId, grantedBy: principal.userId });
        granted.push(`${role.name} (${await scopeLabel(tx, g.scopeType, scopeId)})`);
      }

      await writeAudit(
        actor,
        {
          action: "USER_CREATED",
          entityType: "user",
          entityId: userId,
          after: { username: body.username, email: body.email ?? null, employee: emp.fullName, roles: granted },
        },
        tx,
      );
      await notifyHead(
        tx,
        "ROLE_CHANGED",
        {
          title: "New user account",
          body: `${principal.fullName} created account "${body.username}" for ${emp.fullName}: ${granted.join(", ")}.`,
          entityType: "user",
          entityId: userId,
        },
        principal.userId,
      );
      return userId;
    });
    return c.json({ id }, 201);
  } catch (err) {
    if (isDuplicateKey(err)) {
      const key = duplicateKeyName(err) ?? "";
      if (key.includes("employee")) throw conflict("This employee already has an account.", { employeeId: "Already has an account." });
      if (key.includes("email")) throw conflict("Another account already uses this email.", { email: "Already used." });
      throw conflict("This username is already taken.", { username: "Already taken." });
    }
    throw err;
  }
});

const statusSchema = z.object({
  status: z.enum(["ACTIVE", "DISABLED"]),
  remarks: z.string().trim().max(255).optional(),
});

userRoutes.patch("/:id/status", async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, statusSchema);
  const principal = c.get("principal");
  await db.transaction(async (tx) => {
    const user = await lockManageableUser(tx, principal, id);
    if (user.status === body.status) return;
    if (body.status === "DISABLED") {
      await assertNotLastSuperAdmin(tx, id);
      await revokeUserSessions(id, undefined, tx);
    }
    await tx.update(users).set({ status: body.status }).where(eq(users.id, id));
    await writeAudit(
      actorOf(principal, c.get("meta")),
      {
        action: "USER_STATUS_CHANGED",
        entityType: "user",
        entityId: id,
        before: { status: user.status },
        after: { status: body.status },
        remarks: body.remarks,
      },
      tx,
    );
  });
  return c.json({ ok: true });
});

userRoutes.post("/:id/unlock", async (c) => {
  const id = idParam(c);
  const principal = c.get("principal");
  await db.transaction(async (tx) => {
    const user = await lockManageableUser(tx, principal, id);
    await tx.update(users).set({ lockedUntil: null, failedLoginCount: 0 }).where(eq(users.id, id));
    await writeAudit(
      actorOf(principal, c.get("meta")),
      { action: "USER_UNLOCKED", entityType: "user", entityId: id, before: { lockedUntil: user.lockedUntil } },
      tx,
    );
  });
  return c.json({ ok: true });
});

userRoutes.post("/:id/reset-password", async (c) => {
  const id = idParam(c);
  const { temporaryPassword } = await parseBody(c, z.object({ temporaryPassword: password }));
  checkPassword(temporaryPassword, "temporaryPassword");
  const principal = c.get("principal");
  const passwordHash = await hashPassword(temporaryPassword);
  await db.transaction(async (tx) => {
    await lockManageableUser(tx, principal, id);
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: true, lockedUntil: null, failedLoginCount: 0 })
      .where(eq(users.id, id));
    await revokeUserSessions(id, undefined, tx);
    await writeAudit(
      actorOf(principal, c.get("meta")),
      { action: "PASSWORD_RESET", entityType: "user", entityId: id, remarks: "Temporary password set; change required at next sign-in" },
      tx,
    );
  });
  return c.json({ ok: true });
});

userRoutes.post("/:id/roles", async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, grantSchema);
  const principal = c.get("principal");
  try {
    await db.transaction(async (tx) => {
      const user = await lockManageableUser(tx, principal, id);
      const role = await checkGrantableRole(tx, principal, body.roleId);
      const scopeId = await checkScope(tx, body.scopeType, body.scopeId);
      await tx.insert(userRoles).values({ userId: id, roleId: role.id, scopeType: body.scopeType, scopeId, grantedBy: principal.userId });
      const label = `${role.name} (${await scopeLabel(tx, body.scopeType, scopeId)})`;
      await writeAudit(
        actorOf(principal, c.get("meta")),
        { action: "ROLE_GRANTED", entityType: "user", entityId: id, after: { role: role.code, scopeType: body.scopeType, scopeId, label } },
        tx,
      );
      await notifyHead(
        tx,
        "ROLE_CHANGED",
        { title: "Role granted", body: `${principal.fullName} granted ${label} to "${user.username}".`, entityType: "user", entityId: id },
        principal.userId,
      );
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("The user already has this role for this scope.");
    throw err;
  }
  return c.json({ ok: true }, 201);
});

userRoutes.delete("/:id/roles/:grantId", async (c) => {
  const id = idParam(c);
  const grantId = idParam(c, "grantId");
  const principal = c.get("principal");
  await db.transaction(async (tx) => {
    const user = await lockManageableUser(tx, principal, id);
    const [grant] = await tx
      .select({ id: userRoles.id, roleId: userRoles.roleId, code: roles.code, name: roles.name, rank: roles.rank, scopeType: userRoles.scopeType, scopeId: userRoles.scopeId })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(and(eq(userRoles.id, grantId), eq(userRoles.userId, id), isNull(userRoles.revokedAt)));
    if (!grant) throw notFound("Role assignment");
    await checkGrantableRole(tx, principal, grant.roleId);
    if (grant.code === "SUPER_ADMIN") await assertNotLastSuperAdmin(tx, id);

    await tx.update(userRoles).set({ revokedAt: new Date(), revokedBy: principal.userId }).where(eq(userRoles.id, grantId));
    const label = `${grant.name} (${await scopeLabel(tx, grant.scopeType, grant.scopeId)})`;
    await writeAudit(
      actorOf(principal, c.get("meta")),
      { action: "ROLE_REVOKED", entityType: "user", entityId: id, before: { role: grant.code, scopeType: grant.scopeType, scopeId: grant.scopeId, label } },
      tx,
    );
    await notifyHead(
      tx,
      "ROLE_CHANGED",
      { title: "Role revoked", body: `${principal.fullName} revoked ${label} from "${user.username}".`, entityType: "user", entityId: id },
      principal.userId,
    );
  });
  return c.json({ ok: true });
});
