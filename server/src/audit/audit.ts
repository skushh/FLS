import { db, type Tx } from "../db/client";
import { auditLogs } from "../db/schema";
import type { Actor } from "../http/env";

/**
 * Audit actions. Keep names stable — reports filter on them.
 */
export type AuditAction =
  | "LOGIN"
  | "LOGIN_FAILED"
  | "LOGIN_LOCKED"
  | "LOGOUT"
  | "PASSWORD_CHANGED"
  | "PASSWORD_RESET"
  | "USER_CREATED"
  | "USER_UPDATED"
  | "USER_STATUS_CHANGED"
  | "USER_UNLOCKED"
  | "ROLE_GRANTED"
  | "ROLE_REVOKED"
  | "ROLE_PERMISSIONS_CHANGED"
  | "EMPLOYEE_CREATED"
  | "EMPLOYEE_UPDATED"
  | "DEPARTMENT_CREATED"
  | "DEPARTMENT_UPDATED"
  | "CATEGORY_CREATED"
  | "CATEGORY_UPDATED"
  | "CATEGORY_ARCHIVED"
  | "CATEGORY_RESTORED"
  | "CATEGORY_FIELD_ADDED"
  | "CATEGORY_FIELD_UPDATED"
  | "CATEGORY_FIELD_ARCHIVED"
  | "CATEGORY_FIELD_RESTORED"
  | "LOCATION_CREATED"
  | "LOCATION_UPDATED"
  | "LOCATION_ARCHIVED"
  | "LOCATION_RESTORED"
  | "LOCATION_DELETED"
  | "FILE_REGISTERED"
  | "FILE_UPDATED"
  | "FILE_ARCHIVED"
  | "FILE_RESTORED"
  | "FILE_MARKED_MISSING"
  | "FILE_MARKED_FOUND"
  | "LOAN_RELEASED"
  | "LOAN_RETURNED"
  | "SIGNUP_REQUESTED"
  | "SIGNUP_EMAIL_VERIFIED"
  | "SIGNUP_APPROVED"
  | "SIGNUP_REJECTED";

export type AuditEntry = {
  action: AuditAction;
  entityType?: string;
  entityId?: string | number;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  remarks?: string | null;
};

/** Fields that must never appear in audit snapshots. */
const REDACT = new Set(["passwordHash", "password", "temporaryPassword", "currentPassword", "newPassword"]);

function clean(data: Record<string, unknown> | null | undefined) {
  if (!data) return null;
  return Object.fromEntries(Object.entries(data).filter(([k]) => !REDACT.has(k)));
}

/**
 * Append an audit entry. Pass the transaction when the audited change runs in
 * one, so the change and its audit record commit (or roll back) together.
 */
export async function writeAudit(actor: Actor, entry: AuditEntry, tx?: Tx) {
  await (tx ?? db).insert(auditLogs).values({
    actorUserId: actor.userId,
    actorUsername: actor.username,
    action: entry.action,
    entityType: entry.entityType ?? null,
    entityId: entry.entityId != null ? String(entry.entityId) : null,
    beforeData: clean(entry.before),
    afterData: clean(entry.after),
    remarks: entry.remarks ?? null,
    ip: actor.ip,
    userAgent: actor.userAgent?.slice(0, 255) ?? null,
  });
}
