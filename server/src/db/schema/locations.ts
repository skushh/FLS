import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  int,
  mysqlTable,
  primaryKey,
  smallint,
  text,
  tinyint,
  uniqueIndex,
  varchar,
  type AnyMySqlColumn,
} from "drizzle-orm/mysql-core";

import { createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";

/**
 * Location levels: Storage Area → Room → Cabinet → Shelf → Box → Folder.
 * Stored as data so the office can add a level (e.g. "Rack") without code changes.
 */
export const locationTypes = mysqlTable("location_types", {
  id: pk(),
  code: varchar("code", { length: 16 }).notNull().unique(),
  name: varchar("name", { length: 60 }).notNull(),
  level: tinyint("level", { unsigned: true }).notNull(),
  /** May a location of this type exist without a parent (top of the tree)? */
  isRoot: boolean("is_root").notNull().default(false),
  /** May binders be placed directly in a location of this type? */
  canHoldFiles: boolean("can_hold_files").notNull().default(true),
});

/**
 * Which location type may sit inside which. Several parents may be allowed, so
 * a Folder can be inside a Box or directly on a Shelf.
 */
export const locationTypeRules = mysqlTable(
  "location_type_rules",
  {
    childTypeId: fkCol("child_type_id").notNull().references(() => locationTypes.id),
    parentTypeId: fkCol("parent_type_id").notNull().references(() => locationTypes.id),
  },
  (t) => [primaryKey({ columns: [t.childTypeId, t.parentTypeId] })],
);

/**
 * Every physical location as one tree (adjacency list).
 * `path` is the materialized chain of codes, e.g. "MAIN/R1/C02/S3", kept up to
 * date by the service layer; it makes "everything under this cabinet" a
 * simple prefix query and gives a human-readable address for labels.
 */
export const storageLocations = mysqlTable(
  "storage_locations",
  {
    id: pk(),
    typeId: fkCol("type_id").notNull().references(() => locationTypes.id),
    parentId: fkCol("parent_id").references((): AnyMySqlColumn => storageLocations.id),
    code: varchar("code", { length: 32 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    path: varchar("path", { length: 500 }).notNull(),
    depth: tinyint("depth", { unsigned: true }).notNull().default(0),
    /** Maximum number of binders that fit here (NULL = not tracked). */
    capacity: int("capacity", { unsigned: true }),
    description: text("description"),
    sortOrder: smallint("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: ts("archived_at"),
    parentKey: bigint("parent_key", { mode: "number", unsigned: true }).generatedAlwaysAs(
      sql`(coalesce(parent_id, 0))`,
      { mode: "stored" },
    ),
  },
  (t) => [
    uniqueIndex("storage_locations_code_uq").on(t.parentKey, t.code),
    uniqueIndex("storage_locations_path_uq").on(t.path),
    index("storage_locations_parent_idx").on(t.parentId),
    index("storage_locations_type_idx").on(t.typeId),
  ],
);
