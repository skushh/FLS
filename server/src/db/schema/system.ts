import {
  bigint,
  char,
  index,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  varchar,
} from "drizzle-orm/mysql-core";

import { BACKUP_STATUSES, BACKUP_TYPES } from "../../../../shared/domain";
import { createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";
import { users } from "./access";

/**
 * System-wide audit trail. Append-only: database triggers reject UPDATE and
 * DELETE for everyone (business rule 9), and in production the application's
 * MySQL account is granted only SELECT/INSERT on this table (sql/grants.sql).
 *
 * actor_user_id is NULL for events without a signed-in user (e.g. failed
 * sign-in); actor_username keeps the name that was typed / used.
 */
export const auditLogs = mysqlTable(
  "audit_logs",
  {
    id: pk(),
    actorUserId: fkCol("actor_user_id").references(() => users.id),
    actorUsername: varchar("actor_username", { length: 64 }),
    action: varchar("action", { length: 64 }).notNull(),
    entityType: varchar("entity_type", { length: 48 }),
    entityId: varchar("entity_id", { length: 64 }),
    beforeData: json("before_data").$type<Record<string, unknown>>(),
    afterData: json("after_data").$type<Record<string, unknown>>(),
    remarks: text("remarks"),
    ip: varchar("ip", { length: 64 }),
    userAgent: varchar("user_agent", { length: 255 }),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_logs_created_idx").on(t.createdAt),
    index("audit_logs_actor_idx").on(t.actorUserId, t.createdAt),
    index("audit_logs_entity_idx").on(t.entityType, t.entityId),
    index("audit_logs_action_idx").on(t.action, t.createdAt),
  ],
);

/** In-app notifications (overdue alerts, return reminders, head notifications). */
export const notifications = mysqlTable(
  "notifications",
  {
    id: pk(),
    recipientUserId: fkCol("recipient_user_id").notNull().references(() => users.id),
    type: varchar("type", { length: 48 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    body: text("body"),
    entityType: varchar("entity_type", { length: 48 }),
    entityId: varchar("entity_id", { length: 64 }),
    createdAt: createdAt(),
    readAt: ts("read_at"),
  },
  (t) => [index("notifications_recipient_idx").on(t.recipientUserId, t.readAt, t.createdAt)],
);

/** Key/value settings, e.g. default loan days, head-notification rules. */
export const systemSettings = mysqlTable("system_settings", {
  key: varchar("setting_key", { length: 64 }).primaryKey(),
  value: json("value").notNull(),
  description: varchar("description", { length: 255 }),
  updatedBy: fkCol("updated_by").references(() => users.id),
  updatedAt: updatedAt(),
});

/**
 * Gap-free reference number counters (MySQL has no sequences). Incremented
 * inside the same transaction that uses the number, with a row lock.
 * Example key: "FILE:FIN-CV:2026".
 */
export const sequences = mysqlTable("sequences", {
  key: varchar("seq_key", { length: 64 }).primaryKey(),
  nextValue: bigint("next_value", { mode: "number", unsigned: true }).notNull().default(1),
});

/** History of database backups (not report exports — those are never logged here). */
export const backupLogs = mysqlTable(
  "backup_logs",
  {
    id: pk(),
    backupType: mysqlEnum("backup_type", BACKUP_TYPES).notNull(),
    status: mysqlEnum("status", BACKUP_STATUSES).notNull().default("RUNNING"),
    startedAt: createdAt("started_at"),
    finishedAt: ts("finished_at"),
    fileName: varchar("file_name", { length: 255 }),
    storageUri: varchar("storage_uri", { length: 500 }),
    sizeBytes: bigint("size_bytes", { mode: "number", unsigned: true }),
    checksumSha256: char("checksum_sha256", { length: 64 }),
    triggeredBy: fkCol("triggered_by").references(() => users.id),
    errorMessage: text("error_message"),
  },
  (t) => [index("backup_logs_started_idx").on(t.startedAt)],
);
