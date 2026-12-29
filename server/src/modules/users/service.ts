import { and, eq, isNull, ne, sql } from "drizzle-orm";

import type { ScopeType } from "../../../../shared/permissions";
import type { Principal } from "../../auth/principal";
import { canManageRank } from "../../auth/principal";
import type { Tx } from "../../db/client";
import { divisions, roles, subOffices, userRoles, users } from "../../db/schema";
import { conflict, forbidden, invalid, notFound } from "../../lib/errors";

/** Highest active role rank of a user (0 when they hold no role). */
export async function userMaxRank(tx: Tx, userId: number) {
  const [row] = await tx
    .select({ rank: sql<number>`coalesce(max(${roles.rank}), 0)` })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(userRoles.userId, userId), isNull(userRoles.revokedAt)));
  return Number(row?.rank ?? 0);
}

/** Loads a user for modification, enforcing rank and self-protection rules. */
export async function lockManageableUser(tx: Tx, actor: Principal, userId: number, opts: { allowSelf?: boolean } = {}) {
  const [user] = await tx
    .select()
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .for("update");
  if (!user) throw notFound("User");
  if (!opts.allowSelf && user.id === actor.userId) {
    throw forbidden("You cannot change your own account access. Ask another administrator.");
  }
  if (user.id !== actor.userId && !canManageRank(actor, await userMaxRank(tx, user.id))) {
    throw forbidden("You cannot manage an account with an equal or higher role.");
  }
  return user;
}

/** Rejects granting a role the actor is not senior enough to give. */
export async function checkGrantableRole(tx: Tx, actor: Principal, roleId: number) {
  const [role] = await tx.select().from(roles).where(eq(roles.id, roleId));
  if (!role) throw invalid("Choose a valid role.", { roleId: "Choose a valid role." });
  if (!actor.isTop && role.rank >= actor.maxRank) {
    throw forbidden(`You cannot grant the ${role.name} role.`);
  }
  return role;
}

/** Validates the scope of a grant and normalizes GLOBAL to id 0. */
export async function checkScope(tx: Tx, scopeType: ScopeType, scopeId: number | null | undefined) {
  if (scopeType === "GLOBAL") return 0;
  if (!scopeId) throw invalid("Choose where this role applies.", { scopeId: "Required for this scope." });
  const table = scopeType === "DIVISION" ? divisions : subOffices;
  const [row] = await tx.select({ id: table.id }).from(table).where(eq(table.id, scopeId));
  if (!row) throw invalid("The chosen division or sub-office does not exist.", { scopeId: "Not found." });
  return scopeId;
}

/**
 * Never leave the system without an active FRSD Head: blocks disabling or
 * revoking the last active Super Administrator.
 */
export async function assertNotLastSuperAdmin(tx: Tx, userId: number) {
  const holds = await tx
    .select({ id: userRoles.id })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(userRoles.userId, userId), eq(roles.code, "SUPER_ADMIN"), isNull(userRoles.revokedAt)));
  if (!holds.length) return;

  const [others] = await tx
    .select({ n: sql<number>`count(distinct ${users.id})` })
    .from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), isNull(userRoles.revokedAt)))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(roles.code, "SUPER_ADMIN"), eq(users.status, "ACTIVE"), isNull(users.deletedAt), ne(users.id, userId)));
  if (Number(others?.n ?? 0) === 0) {
    throw conflict("This is the only active Super Administrator. Assign another one first.");
  }
}

/** Human-readable scope label for audit entries and the UI. */
export async function scopeLabel(tx: Tx, scopeType: ScopeType, scopeId: number) {
  if (scopeType === "GLOBAL") return "All divisions";
  const table = scopeType === "DIVISION" ? divisions : subOffices;
  const [row] = await tx.select({ name: table.name }).from(table).where(eq(table.id, scopeId));
  return row?.name ?? `#${scopeId}`;
}
