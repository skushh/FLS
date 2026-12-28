import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  primaryKey,
  smallint,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

import { USER_STATUSES } from "../../../../shared/domain";
import { SCOPE_TYPES } from "../../../../shared/permissions";
import { activeMarkerSql, createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";
import { employees } from "./organization";

/** System logins. Each user is exactly one employee. */
export const users = mysqlTable(
  "users",
  {
    id: pk(),
    employeeId: fkCol("employee_id").notNull().unique().references(() => employees.id),
    username: varchar("username", { length: 64 }).notNull().unique(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    status: mysqlEnum("status", USER_STATUSES).notNull().default("ACTIVE"),
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    failedLoginCount: smallint("failed_login_count", { unsigned: true }).notNull().default(0),
    lockedUntil: ts("locked_until"),
    lastLoginAt: ts("last_login_at"),
    passwordChangedAt: ts("password_changed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("users_status_idx").on(t.status)],
);

/** Roles are data, not code. `rank` prevents managing users of a higher rank. */
export const roles = mysqlTable("roles", {
  id: pk(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description"),
  rank: smallint("rank", { unsigned: true }).notNull(),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Permission catalog (kept in sync with shared/permissions.ts by the seed). */
export const permissions = mysqlTable("permissions", {
  id: pk(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  module: varchar("module", { length: 32 }).notNull(),
  description: varchar("description", { length: 255 }).notNull(),
});

export const rolePermissions = mysqlTable(
  "role_permissions",
  {
    roleId: fkCol("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    permissionId: fkCol("permission_id").notNull().references(() => permissions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

/**
 * Role grants with a scope. Revoking sets revoked_at instead of deleting, so
 * the history of who had which access is kept. scope_id is 0 for GLOBAL scope
 * (it points to divisions.id or sub_offices.id otherwise; polymorphic, so it is
 * validated by the service layer).
 */
export const userRoles = mysqlTable(
  "user_roles",
  {
    id: pk(),
    userId: fkCol("user_id").notNull().references(() => users.id),
    roleId: fkCol("role_id").notNull().references(() => roles.id),
    scopeType: mysqlEnum("scope_type", SCOPE_TYPES).notNull().default("GLOBAL"),
    scopeId: int("scope_id", { unsigned: true }).notNull().default(0),
    grantedBy: fkCol("granted_by").references(() => users.id),
    grantedAt: createdAt("granted_at"),
    revokedBy: fkCol("revoked_by").references(() => users.id),
    revokedAt: ts("revoked_at"),
    activeMarker: tinyint("active_marker").generatedAlwaysAs(activeMarkerSql(sql`revoked_at is null`), {
      mode: "stored",
    }),
  },
  (t) => [
    uniqueIndex("user_roles_active_uq").on(t.userId, t.roleId, t.scopeType, t.scopeId, t.activeMarker),
    index("user_roles_user_idx").on(t.userId),
  ],
);

/** Server-side sessions. Only a SHA-256 hash of the token is stored. */
export const sessions = mysqlTable(
  "sessions",
  {
    id: char("id", { length: 64 }).primaryKey(),
    userId: fkCol("user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
    lastSeenAt: ts("last_seen_at").notNull().default(sql`CURRENT_TIMESTAMP(3)`),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
    ip: varchar("ip", { length: 64 }),
    userAgent: varchar("user_agent", { length: 255 }),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);
