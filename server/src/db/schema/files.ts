import { sql } from "drizzle-orm";
import {
  check,
  char,
  date,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  smallint,
  text,
  tinyint,
  varchar,
} from "drizzle-orm/mysql-core";

import { FILE_STATUSES, MOVEMENT_TYPES, TRANSFER_STATUSES } from "../../../../shared/domain";
import { createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";
import { users } from "./access";
import { categories } from "./categories";
import { storageLocations } from "./locations";
import { divisions, subOffices } from "./organization";

/**
 * One row per physical binder.
 *
 * - file_code: human-readable reference printed on the label (e.g. FIN-CV-2026-00012).
 * - qr_token: random, unguessable value encoded in the QR label.
 * - natural_key: computed by the server from the category's rules
 *   (category + sub-office + period + volume) to block duplicate registrations.
 * - current_location_id: denormalized pointer for fast lookups; the history of
 *   locations lives in file_movements and is never overwritten.
 * - version: optimistic locking so two people editing the same record cannot
 *   silently overwrite each other.
 */
export const files = mysqlTable(
  "files",
  {
    id: pk(),
    fileCode: varchar("file_code", { length: 40 }).notNull().unique(),
    qrToken: char("qr_token", { length: 22 }).notNull().unique(),
    naturalKey: varchar("natural_key", { length: 191 }).notNull().unique(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    divisionId: fkCol("division_id").notNull().references(() => divisions.id),
    categoryId: fkCol("category_id").notNull().references(() => categories.id),
    subOfficeId: fkCol("sub_office_id").references(() => subOffices.id),
    periodYear: smallint("period_year", { unsigned: true }),
    periodMonth: tinyint("period_month", { unsigned: true }),
    coverageFrom: date("coverage_from", { mode: "string" }),
    coverageTo: date("coverage_to", { mode: "string" }),
    volumeNo: smallint("volume_no", { unsigned: true }).notNull().default(1),
    documentDate: date("document_date", { mode: "string" }),
    dateReceived: date("date_received", { mode: "string" }),
    status: mysqlEnum("status", FILE_STATUSES).notNull().default("AVAILABLE"),
    currentLocationId: fkCol("current_location_id").references(() => storageLocations.id),
    metadata: json("metadata").$type<Record<string, unknown>>(),
    remarks: text("remarks"),
    registeredBy: fkCol("registered_by").notNull().references(() => users.id),
    updatedBy: fkCol("updated_by").references(() => users.id),
    archivedBy: fkCol("archived_by").references(() => users.id),
    createdAt: createdAt(), // = Date Registered
    updatedAt: updatedAt(),
    archivedAt: ts("archived_at"),
    version: int("version", { unsigned: true }).notNull().default(1),
  },
  (t) => [
    index("files_division_idx").on(t.divisionId, t.status),
    index("files_category_idx").on(t.categoryId, t.periodYear, t.periodMonth),
    index("files_sub_office_idx").on(t.subOfficeId),
    index("files_location_idx").on(t.currentLocationId),
    index("files_status_idx").on(t.status),
    index("files_title_idx").on(t.title),
    // Business rule 2: an AVAILABLE file must have a traceable location.
    check(
      "files_location_required_chk",
      sql`status <> 'AVAILABLE' or current_location_id is not null`,
    ),
    check("files_period_month_chk", sql`period_month is null or period_month between 1 and 12`),
    check(
      "files_coverage_chk",
      sql`coverage_from is null or coverage_to is null or coverage_from <= coverage_to`,
    ),
  ],
);

/**
 * Chronological, append-only history of every binder (registration, transfers,
 * borrowing, returns, archiving, edits...). UPDATE and DELETE are blocked by
 * database triggers (see the custom migration).
 *
 * actor_sub_office_id snapshots the actor's assignment at the time, so history
 * keeps its original context after reshuffling.
 */
export const fileMovements = mysqlTable(
  "file_movements",
  {
    id: pk(),
    fileId: fkCol("file_id").notNull().references(() => files.id),
    movementType: mysqlEnum("movement_type", MOVEMENT_TYPES).notNull(),
    fromLocationId: fkCol("from_location_id").references(() => storageLocations.id),
    toLocationId: fkCol("to_location_id").references(() => storageLocations.id),
    fromStatus: mysqlEnum("from_status", FILE_STATUSES),
    toStatus: mysqlEnum("to_status", FILE_STATUSES),
    /** Previous / new values for edits, as { field: value }. */
    beforeData: json("before_data").$type<Record<string, unknown>>(),
    afterData: json("after_data").$type<Record<string, unknown>>(),
    /** Link to the source record, e.g. ("loan", 42) or ("transfer", 7). */
    referenceType: varchar("reference_type", { length: 32 }),
    referenceId: fkCol("reference_id"),
    actorUserId: fkCol("actor_user_id").notNull().references(() => users.id),
    actorSubOfficeId: fkCol("actor_sub_office_id").references(() => subOffices.id),
    reason: varchar("reason", { length: 255 }),
    remarks: text("remarks"),
    occurredAt: createdAt("occurred_at"),
  },
  (t) => [
    index("file_movements_file_idx").on(t.fileId, t.occurredAt),
    index("file_movements_type_idx").on(t.movementType, t.occurredAt),
    index("file_movements_actor_idx").on(t.actorUserId, t.occurredAt),
    index("file_movements_occurred_idx").on(t.occurredAt),
  ],
);

/**
 * Transfers. Moves within the same storage area complete immediately
 * (status COMPLETED). Moves between storage areas go IN_TRANSIT first and are
 * completed by whoever receives the binder at the destination.
 */
export const transfers = mysqlTable(
  "transfers",
  {
    id: pk(),
    transferNo: varchar("transfer_no", { length: 32 }).notNull().unique(),
    fileId: fkCol("file_id").notNull().references(() => files.id),
    fromLocationId: fkCol("from_location_id").notNull().references(() => storageLocations.id),
    toLocationId: fkCol("to_location_id").notNull().references(() => storageLocations.id),
    status: mysqlEnum("status", TRANSFER_STATUSES).notNull(),
    reason: varchar("reason", { length: 255 }).notNull(),
    remarks: text("remarks"),
    initiatedBy: fkCol("initiated_by").notNull().references(() => users.id),
    initiatedAt: createdAt("initiated_at"),
    completedBy: fkCol("completed_by").references(() => users.id),
    completedAt: ts("completed_at"),
    cancelledBy: fkCol("cancelled_by").references(() => users.id),
    cancelledAt: ts("cancelled_at"),
  },
  (t) => [
    index("transfers_file_idx").on(t.fileId, t.initiatedAt),
    index("transfers_status_idx").on(t.status),
    check("transfers_distinct_chk", sql`from_location_id <> to_location_id`),
  ],
);
