import { and, eq, isNull, sql } from "drizzle-orm";

import type { PermissionKey, ScopeType } from "../../../shared/permissions";
import { db } from "../db/client";
import { employees, permissions, rolePermissions, roles, userRoles, users } from "../db/schema";

export type Scope = { type: ScopeType; id: number };

export type PrincipalRole = {
  userRoleId: number;
  code: string;
  name: string;
  rank: number;
  scopeType: ScopeType;
  scopeId: number;
};

/** The signed-in user as the server sees it on every request. */
export type Principal = {
  userId: number;
  username: string;
  employeeId: number;
  fullName: string;
  mustChangePassword: boolean;
  sessionId: string;
  roles: PrincipalRole[];
  /** Permission → the scopes it was granted in (from all active roles). */
  permissions: Map<PermissionKey, Scope[]>;
  /** Highest role rank the user holds. */
  maxRank: number;
  /** Holds the highest rank that exists (the FRSD Head). */
  isTop: boolean;
};

export async function loadPrincipal(userId: number, sessionId: string): Promise<Principal | null> {
  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      status: users.status,
      mustChangePassword: users.mustChangePassword,
      employeeId: users.employeeId,
      fullName: employees.fullName,
    })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(and(eq(users.id, userId), isNull(users.deletedAt)));
  if (!user || user.status !== "ACTIVE") return null;

  const grants = await db
    .select({
      userRoleId: userRoles.id,
      code: roles.code,
      name: roles.name,
      rank: roles.rank,
      scopeType: userRoles.scopeType,
      scopeId: userRoles.scopeId,
      permission: permissions.code,
    })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(and(eq(userRoles.userId, userId), isNull(userRoles.revokedAt)));

  const rolesById = new Map<number, PrincipalRole>();
  const perms = new Map<PermissionKey, Scope[]>();
  for (const g of grants) {
    rolesById.set(g.userRoleId, {
      userRoleId: g.userRoleId,
      code: g.code,
      name: g.name,
      rank: g.rank,
      scopeType: g.scopeType,
      scopeId: g.scopeId,
    });
    if (!g.permission) continue;
    const key = g.permission as PermissionKey;
    const list = perms.get(key) ?? [];
    if (!list.some((s) => s.type === g.scopeType && s.id === g.scopeId)) list.push({ type: g.scopeType, id: g.scopeId });
    perms.set(key, list);
  }

  const roleList = [...rolesById.values()];
  const maxRank = roleList.reduce((m, r) => Math.max(m, r.rank), 0);
  const [top] = await db.select({ rank: sql<number>`max(${roles.rank})` }).from(roles);

  return {
    userId: user.id,
    username: user.username,
    employeeId: user.employeeId,
    fullName: user.fullName,
    mustChangePassword: user.mustChangePassword,
    sessionId,
    roles: roleList,
    permissions: perms,
    maxRank,
    isTop: maxRank > 0 && maxRank >= Number(top?.rank ?? 0),
  };
}

export const hasPermission = (p: Principal, key: PermissionKey) => (p.permissions.get(key)?.length ?? 0) > 0;

export const hasGlobal = (p: Principal, key: PermissionKey) =>
  p.permissions.get(key)?.some((s) => s.type === "GLOBAL") ?? false;

/**
 * Division ids the permission reaches, or "ALL" for a global grant.
 * Feature modules use this to filter queries (business rule 7).
 */
export function divisionScope(p: Principal, key: PermissionKey): "ALL" | number[] {
  const scopes = p.permissions.get(key) ?? [];
  if (scopes.some((s) => s.type === "GLOBAL")) return "ALL";
  return scopes.filter((s) => s.type === "DIVISION").map((s) => s.id);
}

/** Can `actor` manage an account whose highest rank is `targetRank`? */
export const canManageRank = (actor: Principal, targetRank: number) => actor.isTop || actor.maxRank > targetRank;
