import { and, eq, isNull, sql } from "drizzle-orm";

import { DEFAULT_ROLES, PERMISSION_KEYS, PERMISSIONS, permissionModule } from "../../../../shared/permissions";
import { hashPassword, passwordProblems } from "../../lib/password";
import { db, pool, type Tx } from "../client";
import * as s from "../schema";
import { CATEGORIES, DEPARTMENTS, DIVISIONS, LOCATION_TYPES, SETTINGS, SUB_OFFICES } from "./data";

/**
 * Idempotent seed: inserts missing reference data and never overwrites records
 * an administrator has edited (`onDuplicateKeyUpdate` with a no-op).
 */

type CodedTable = typeof s.departments | typeof s.divisions | typeof s.locationTypes | typeof s.permissions;

/** Map of code → id for a reference table. */
async function idsByCode(tx: Tx, table: CodedTable): Promise<Map<string, number>> {
  const rows = await tx.select({ id: table.id, code: table.code }).from(table);
  return new Map(rows.map((r) => [r.code, r.id]));
}

async function seedOrganization(tx: Tx) {
  for (const d of DEPARTMENTS) {
    await tx.insert(s.departments).values(d).onDuplicateKeyUpdate({ set: { code: sql`code` } });
  }
  const deptIds = await idsByCode(tx, s.departments);

  for (const d of DIVISIONS) {
    await tx
      .insert(s.divisions)
      .values({ code: d.code, name: d.name, departmentId: deptIds.get(d.department)! })
      .onDuplicateKeyUpdate({ set: { code: sql`code` } });
  }

  for (const [i, so] of SUB_OFFICES.entries()) {
    await tx
      .insert(s.subOffices)
      .values({ ...so, sortOrder: i + 1 })
      .onDuplicateKeyUpdate({ set: { code: sql`code` } });
  }
}

async function seedCategories(tx: Tx) {
  const divisionIds = await idsByCode(tx, s.divisions);

  for (const [divisionCode, list] of Object.entries(CATEGORIES)) {
    const divisionId = divisionIds.get(divisionCode)!;
    for (const [i, cat] of list.entries()) {
      await tx
        .insert(s.categories)
        .values({
          divisionId,
          code: cat.code,
          name: cat.name,
          periodGranularity: cat.period,
          requiresSubOffice: cat.requiresSubOffice ?? false,
          sortOrder: i + 1,
        })
        .onDuplicateKeyUpdate({ set: { code: sql`code` } });

      if (!cat.children?.length) continue;
      const [parent] = await tx
        .select({ id: s.categories.id })
        .from(s.categories)
        .where(and(eq(s.categories.divisionId, divisionId), isNull(s.categories.parentId), eq(s.categories.code, cat.code)));

      for (const [j, child] of cat.children.entries()) {
        await tx
          .insert(s.categories)
          .values({
            divisionId,
            parentId: parent!.id,
            code: child.code,
            name: child.name,
            periodGranularity: cat.period,
            requiresSubOffice: cat.requiresSubOffice ?? false,
            sortOrder: j + 1,
          })
          .onDuplicateKeyUpdate({ set: { code: sql`code` } });
      }
    }
  }
}

async function seedLocationTypes(tx: Tx) {
  for (const t of LOCATION_TYPES) {
    const { parents: _parents, ...row } = t;
    await tx.insert(s.locationTypes).values(row).onDuplicateKeyUpdate({ set: { code: sql`code` } });
  }
  const typeIds = await idsByCode(tx, s.locationTypes);
  for (const t of LOCATION_TYPES) {
    for (const parent of t.parents) {
      await tx
        .insert(s.locationTypeRules)
        .values({ childTypeId: typeIds.get(t.code)!, parentTypeId: typeIds.get(parent)! })
        .onDuplicateKeyUpdate({ set: { childTypeId: sql`child_type_id` } });
    }
  }
}

async function seedAccessControl(tx: Tx) {
  // Permission catalog: always kept in sync with shared/permissions.ts.
  for (const code of PERMISSION_KEYS) {
    await tx
      .insert(s.permissions)
      .values({ code, module: permissionModule(code), description: PERMISSIONS[code] })
      .onDuplicateKeyUpdate({ set: { description: PERMISSIONS[code], module: permissionModule(code) } });
  }
  const permIds = await idsByCode(tx, s.permissions);

  for (const role of DEFAULT_ROLES) {
    const [existing] = await tx.select({ id: s.roles.id }).from(s.roles).where(eq(s.roles.code, role.code));
    let roleId = existing?.id;
    const isNew = !roleId;
    if (!roleId) {
      const [res] = await tx.insert(s.roles).values({
        code: role.code,
        name: role.name,
        description: role.description,
        rank: role.rank,
        isSystem: true,
      });
      roleId = res.insertId;
    }

    // Grants are applied only when the role is first created, so later changes
    // made by the FRSD Head are respected. The exception is "ALL" (Super
    // Administrator), which always receives newly added permissions.
    if (isNew || role.grants === "ALL") {
      const keys = role.grants === "ALL" ? PERMISSION_KEYS : role.grants;
      for (const key of keys) {
        await tx
          .insert(s.rolePermissions)
          .values({ roleId, permissionId: permIds.get(key)! })
          .onDuplicateKeyUpdate({ set: { roleId: sql`role_id` } });
      }
    }
  }
}

async function seedSettings(tx: Tx) {
  for (const st of SETTINGS) {
    await tx
      .insert(s.systemSettings)
      .values({ key: st.key, value: st.value, description: st.description })
      .onDuplicateKeyUpdate({ set: { key: sql`setting_key` } });
  }
}

/** Creates the first Super Administrator, only when no user exists yet. */
async function seedSuperAdmin(tx: Tx) {
  const [{ count }] = (await tx.select({ count: sql<number>`count(*)` }).from(s.users)) as [{ count: number }];
  if (Number(count) > 0) return "skipped (users already exist)";

  const username = process.env.SEED_SUPERADMIN_USERNAME?.trim();
  const password = process.env.SEED_SUPERADMIN_PASSWORD ?? "";
  const employeeNo = process.env.SEED_SUPERADMIN_EMPLOYEE_NO?.trim();
  const fullName = process.env.SEED_SUPERADMIN_FULL_NAME?.trim();
  if (!username || !password || !employeeNo || !fullName) {
    return "skipped — set SEED_SUPERADMIN_* in server/.env and run the seed again";
  }
  const problems = passwordProblems(password);
  if (problems.length) throw new Error(`SEED_SUPERADMIN_PASSWORD is too weak: ${problems.join(" ")}`);

  const deptIds = await idsByCode(tx, s.departments);
  await tx
    .insert(s.employees)
    .values({ employeeNo, fullName, position: "FRSD Head", departmentId: deptIds.get("FRSD")! })
    .onDuplicateKeyUpdate({ set: { employeeNo: sql`employee_no` } });
  const [employee] = await tx.select({ id: s.employees.id }).from(s.employees).where(eq(s.employees.employeeNo, employeeNo));

  const [userRes] = await tx.insert(s.users).values({
    employeeId: employee!.id,
    username: username.toLowerCase(),
    passwordHash: await hashPassword(password),
    mustChangePassword: true,
  });
  const [role] = await tx.select({ id: s.roles.id }).from(s.roles).where(eq(s.roles.code, "SUPER_ADMIN"));
  await tx.insert(s.userRoles).values({ userId: userRes.insertId, roleId: role!.id, scopeType: "GLOBAL", scopeId: 0 });

  await tx.insert(s.auditLogs).values({
    actorUserId: null,
    actorUsername: "system",
    action: "USER_SEEDED",
    entityType: "user",
    entityId: String(userRes.insertId),
    afterData: { username: username.toLowerCase(), role: "SUPER_ADMIN", employeeNo },
    remarks: "Initial Super Administrator created by the database seed",
  });
  return `created '${username.toLowerCase()}' (must change password on first sign-in)`;
}

try {
  const result = await db.transaction(async (tx) => {
    await seedOrganization(tx);
    await seedCategories(tx);
    await seedLocationTypes(tx);
    await seedAccessControl(tx);
    await seedSettings(tx);
    return seedSuperAdmin(tx);
  });

  const [counts] = await db.select({ n: sql<number>`count(*)` }).from(s.categories);
  console.log("Seed complete.");
  console.log(`  categories: ${counts?.n}`);
  console.log(`  super administrator: ${result}`);
} catch (err) {
  console.error("Seed failed:", err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
