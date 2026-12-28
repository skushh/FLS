import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  json,
  mysqlEnum,
  mysqlTable,
  smallint,
  text,
  uniqueIndex,
  varchar,
  type AnyMySqlColumn,
} from "drizzle-orm/mysql-core";

import { CATEGORY_FIELD_TYPES, PERIOD_GRANULARITIES } from "../../../../shared/domain";
import { createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";
import { divisions } from "./organization";

/**
 * Category tree. A subcategory is a category with a parent, so any depth is
 * supported (e.g. CV → Regular). Nothing here is hard-coded in the app.
 *
 * - requires_sub_office: files must name a sub-office (CDCR, TDCR).
 * - period_granularity: which reporting period a binder covers (URR/RATE = MONTH).
 */
export const categories = mysqlTable(
  "categories",
  {
    id: pk(),
    divisionId: fkCol("division_id").notNull().references(() => divisions.id),
    parentId: fkCol("parent_id").references((): AnyMySqlColumn => categories.id),
    code: varchar("code", { length: 32 }).notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    requiresSubOffice: boolean("requires_sub_office").notNull().default(false),
    periodGranularity: mysqlEnum("period_granularity", PERIOD_GRANULARITIES).notNull().default("NONE"),
    sortOrder: smallint("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: ts("archived_at"),
    // NULL parents are distinct in a UNIQUE index, so uniqueness uses 0 for top level.
    parentKey: bigint("parent_key", { mode: "number", unsigned: true }).generatedAlwaysAs(
      sql`(coalesce(parent_id, 0))`,
      { mode: "stored" },
    ),
  },
  (t) => [
    uniqueIndex("categories_code_uq").on(t.divisionId, t.parentKey, t.code),
    index("categories_parent_idx").on(t.parentId),
  ],
);

/**
 * Extra metadata fields defined per category (e.g. "Check No. range" for CV).
 * Subcategories inherit their parent's fields. Values are stored in files.metadata
 * and validated against these definitions by the server.
 */
export const categoryFields = mysqlTable(
  "category_fields",
  {
    id: pk(),
    categoryId: fkCol("category_id").notNull().references(() => categories.id),
    fieldKey: varchar("field_key", { length: 48 }).notNull(),
    label: varchar("label", { length: 120 }).notNull(),
    fieldType: mysqlEnum("field_type", CATEGORY_FIELD_TYPES).notNull(),
    isRequired: boolean("is_required").notNull().default(false),
    /** For SELECT: { "choices": ["..."] }. For NUMBER: { "min": 0, "max": 100 }. */
    options: json("options").$type<Record<string, unknown>>(),
    sortOrder: smallint("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: ts("archived_at"),
  },
  (t) => [uniqueIndex("category_fields_key_uq").on(t.categoryId, t.fieldKey)],
);
