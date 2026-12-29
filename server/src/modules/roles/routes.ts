import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { PERMISSION_KEYS, type PermissionKey } from "../../../../shared/permissions";
import { writeAudit } from "../../audit/audit";
import { db } from "../../db/client";
import { permissions, rolePermissions, roles, userRoles } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, invalid, notFound } from "../../lib/errors";
import { idParam, parseBody } from "../../lib/validate";
import { notifyHead } from "../../notifications/notify";

/**
 * Roles and their permissions. Viewing: user.manage (to assign roles) or
 * role.manage. Changing what a role can do: role.manage (FRSD Head only by default).
 */
export const roleRoutes = new Hono<AppEnv>();

roleRoutes.get("/", requirePermission("user.manage", "role.manage"), async (c) => {
  const rows = await db
    .select({
      id: roles.id,
      code: roles.code,
      name: roles.name,
      description: roles.description,
      rank: roles.rank,
      isSystem: roles.isSystem,
      userCount: sql<number>`(select count(distinct ur.user_id) from user_roles ur where ur.role_id = ${roles.id} and ur.revoked_at is null)`,
    })
    .from(roles)
    .orderBy(desc(roles.rank));

  const grants = await db
    .select({ roleId: rolePermissions.roleId, code: permissions.code })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId));
  const byRole = new Map<number, string[]>();
  for (const g of grants) byRole.set(g.roleId, [...(byRole.get(g.roleId) ?? []), g.code]);

  return c.json({
    items: rows.map((r) => ({ ...r, userCount: Number(r.userCount), permissions: (byRole.get(r.id) ?? []).sort() })),
  });
});

roleRoutes.get("/permissions", requirePermission("user.manage", "role.manage"), async (c) => {
  const rows = await db.select().from(permissions).orderBy(asc(permissions.module), asc(permissions.code));
  return c.json({ items: rows });
});

const permissionsSchema = z.object({
  permissions: z
    .array(z.string())
    .refine((list) => list.every((p) => (PERMISSION_KEYS as string[]).includes(p)), "Unknown permission."),
  remarks: z.string().trim().max(255).optional(),
});

roleRoutes.put("/:id/permissions", requirePermission("role.manage"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, permissionsSchema);
  const principal = c.get("principal");

  const result = await db.transaction(async (tx) => {
    const [role] = await tx.select().from(roles).where(eq(roles.id, id)).for("update");
    if (!role) throw notFound("Role");
    const [top] = await tx.select({ rank: sql<number>`max(${roles.rank})` }).from(roles);
    if (role.rank >= Number(top?.rank ?? 0)) {
      throw conflict("The Super Administrator role always has every permission and cannot be changed.");
    }
    if (!principal.isTop && role.rank >= principal.maxRank) throw invalid("You cannot change a role equal to or above your own.");

    const current = await tx
      .select({ code: permissions.code, id: permissions.id })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(rolePermissions.roleId, id));
    const before = current.map((p) => p.code).sort();
    const next = [...new Set(body.permissions)].sort() as PermissionKey[];
    const added = next.filter((p) => !before.includes(p));
    const removed = before.filter((p) => !next.includes(p as PermissionKey));
    if (!added.length && !removed.length) return { added, removed, role };

    if (removed.length) {
      const removeIds = current.filter((p) => removed.includes(p.code)).map((p) => p.id);
      await tx.delete(rolePermissions).where(and(eq(rolePermissions.roleId, id), inArray(rolePermissions.permissionId, removeIds)));
    }
    if (added.length) {
      const addRows = await tx.select({ id: permissions.id }).from(permissions).where(inArray(permissions.code, added));
      await tx.insert(rolePermissions).values(addRows.map((p) => ({ roleId: id, permissionId: p.id })));
    }

    await writeAudit(
      actorOf(principal, c.get("meta")),
      {
        action: "ROLE_PERMISSIONS_CHANGED",
        entityType: "role",
        entityId: id,
        before: { permissions: before },
        after: { permissions: next, added, removed },
        remarks: body.remarks,
      },
      tx,
    );
    const [{ n }] = (await tx
      .select({ n: sql<number>`count(distinct ${userRoles.userId})` })
      .from(userRoles)
      .where(and(eq(userRoles.roleId, id), isNull(userRoles.revokedAt)))) as [{ n: number }];
    await notifyHead(
      tx,
      "ROLE_CHANGED",
      {
        title: `Permissions changed: ${role.name}`,
        body: `${principal.fullName} changed the ${role.name} role (${Number(n)} user(s)). Added: ${added.join(", ") || "none"}. Removed: ${removed.join(", ") || "none"}.`,
        entityType: "role",
        entityId: id,
      },
      principal.userId,
    );
    return { added, removed, role };
  });

  return c.json({ added: result.added, removed: result.removed });
});
