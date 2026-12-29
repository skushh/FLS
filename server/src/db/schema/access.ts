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

import { ACCOUNT_REQUEST_STATUSES, USER_STATUSES } from "../../../../shared/domain";
import { SCOPE_TYPES } from "../../../../shared/permissions";
import { activeMarkerSql, createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";
import { departments, divisions, employees } from "./organization";

/** System logins. Each user is exactly one employee. */
export const users = mysqlTable(
  "users",
  {
    id: pk(),
    employeeId: fkCol("employee_id").notNull().unique().references(() => employees.id),
    username: varchar("username", { length: 64 }).notNull().unique(),
    /** Sign-in alternative to the username, and where account emails are sent. Stored lower-case. */
    email: varchar("email", { length: 160 }).unique(),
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

/**
 * Self sign-up requests. Nothing is created in `users` or `employees` until an
 * Administrator approves the request, so an unvetted sign-up never has access.
 *
 * - The chosen password is stored only as a hash and moved to the new user on approval.
 * - Only a SHA-256 hash of the email verification token is stored.
 * - `active_marker` (1 while pending, NULL when decided/expired) keeps usernames
 *   and emails unique among open requests while allowing re-applying after a rejection.
 */
export const accountRequests = mysqlTable(
  "account_requests",
  {
    id: pk(),
    employeeNo: varchar("employee_no", { length: 32 }).notNull(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    email: varchar("email", { length: 160 }).notNull(),
    username: varchar("username", { length: 64 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    departmentId: fkCol("department_id").notNull().references(() => departments.id),
    divisionId: fkCol("division_id").references(() => divisions.id),
    position: varchar("position", { length: 120 }),
    status: mysqlEnum("status", ACCOUNT_REQUEST_STATUSES).notNull().default("PENDING_VERIFICATION"),
    verifyTokenHash: char("verify_token_hash", { length: 64 }),
    verifyExpiresAt: ts("verify_expires_at"),
    emailVerifiedAt: ts("email_verified_at"),
    requestedAt: createdAt("requested_at"),
    requestIp: varchar("request_ip", { length: 64 }),
    decidedBy: fkCol("decided_by").references(() => users.id),
    decidedAt: ts("decided_at"),
    decisionRemarks: varchar("decision_remarks", { length: 255 }),
    userId: fkCol("user_id").references(() => users.id),
    activeMarker: tinyint("active_marker").generatedAlwaysAs(
      activeMarkerSql(sql`status in ('PENDING_VERIFICATION','PENDING_APPROVAL')`),
      { mode: "stored" },
    ),
  },
  (t) => [
    uniqueIndex("account_requests_username_uq").on(t.username, t.activeMarker),
    uniqueIndex("account_requests_email_uq").on(t.email, t.activeMarker),
    uniqueIndex("account_requests_token_uq").on(t.verifyTokenHash),
    index("account_requests_status_idx").on(t.status, t.requestedAt),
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
