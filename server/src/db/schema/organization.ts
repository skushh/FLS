import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  foreignKey,
  index,
  mysqlTable,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

import { activeMarkerSql, createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";
import { users } from "./access";
import { reshufflingActivities } from "./reshuffling";

/** Departments of the cooperative (FRSD and others). Borrowers can come from any of them. */
export const departments = mysqlTable("departments", {
  id: pk(),
  code: varchar("code", { length: 16 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Divisions inside a department — FRSD has Finance and CAET. */
export const divisions = mysqlTable(
  "divisions",
  {
    id: pk(),
    departmentId: fkCol("department_id").notNull().references(() => departments.id),
    code: varchar("code", { length: 16 }).notNull().unique(),
    name: varchar("name", { length: 120 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("divisions_department_idx").on(t.departmentId)],
);

/** Sub-offices (APSO, GSO, MSO, LSO, SMSO, MO). */
export const subOffices = mysqlTable("sub_offices", {
  id: pk(),
  code: varchar("code", { length: 16 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  sortOrder: tinyint("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * Cooperative employees. Separate from `users`: every borrower is an employee,
 * but not every employee has a system login.
 */
export const employees = mysqlTable(
  "employees",
  {
    id: pk(),
    employeeNo: varchar("employee_no", { length: 32 }).notNull().unique(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    position: varchar("position", { length: 120 }),
    email: varchar("email", { length: 160 }),
    contactNo: varchar("contact_no", { length: 40 }),
    departmentId: fkCol("department_id").notNull().references(() => departments.id),
    divisionId: fkCol("division_id").references(() => divisions.id),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [
    index("employees_name_idx").on(t.fullName),
    index("employees_department_idx").on(t.departmentId),
    index("employees_division_idx").on(t.divisionId),
  ],
);

/**
 * Effective-dated sub-office assignments. Rows are never overwritten: a
 * reassignment closes the current row (sets effective_to) and opens a new one,
 * so the complete assignment history is preserved (business rule 8).
 */
export const employeeAssignments = mysqlTable(
  "employee_assignments",
  {
    id: pk(),
    employeeId: fkCol("employee_id").notNull().references(() => employees.id),
    subOfficeId: fkCol("sub_office_id").notNull().references(() => subOffices.id),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    effectiveTo: date("effective_to", { mode: "string" }),
    reshufflingActivityId: fkCol("reshuffling_activity_id"),
    assignedBy: fkCol("assigned_by").notNull().references(() => users.id),
    remarks: text("remarks"),
    createdAt: createdAt(),
    openMarker: tinyint("open_marker").generatedAlwaysAs(activeMarkerSql(sql`effective_to is null`), {
      mode: "stored",
    }),
  },
  (t) => [
    // Explicit name: the generated one exceeds MySQL's 64-character limit.
    foreignKey({
      name: "employee_assignments_activity_fk",
      columns: [t.reshufflingActivityId],
      foreignColumns: [reshufflingActivities.id],
    }),
    uniqueIndex("employee_assignments_one_open_uq").on(t.employeeId, t.openMarker),
    index("employee_assignments_employee_idx").on(t.employeeId, t.effectiveFrom),
    index("employee_assignments_sub_office_idx").on(t.subOfficeId),
  ],
);
