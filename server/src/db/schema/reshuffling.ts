import { date, index, mysqlEnum, mysqlTable, text, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

import { RESHUFFLE_STATUSES } from "../../../../shared/domain";
import { createdAt, fkCol, pk, ts, updatedAt } from "./_helpers";
import { users } from "./access";
import { employees, subOffices } from "./organization";

/**
 * A reshuffling activity groups several reassignments with one effective date.
 * DRAFT → APPLIED (assignments written) or DRAFT → CANCELLED.
 * There is no approval step; applying notifies the FRSD Head.
 */
export const reshufflingActivities = mysqlTable(
  "reshuffling_activities",
  {
    id: pk(),
    refNo: varchar("ref_no", { length: 32 }).notNull().unique(),
    title: varchar("title", { length: 160 }).notNull(),
    description: text("description"),
    effectiveDate: date("effective_date", { mode: "string" }).notNull(),
    status: mysqlEnum("status", RESHUFFLE_STATUSES).notNull().default("DRAFT"),
    createdBy: fkCol("created_by").notNull().references(() => users.id),
    appliedBy: fkCol("applied_by").references(() => users.id),
    appliedAt: ts("applied_at"),
    cancelledBy: fkCol("cancelled_by").references(() => users.id),
    cancelledAt: ts("cancelled_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("reshuffling_status_idx").on(t.status, t.effectiveDate)],
);

/**
 * One employee's move inside an activity. from_sub_office_id is a snapshot of
 * the assignment shown when the activity was prepared.
 */
export const reshufflingItems = mysqlTable(
  "reshuffling_items",
  {
    id: pk(),
    activityId: fkCol("activity_id")
      .notNull()
      .references(() => reshufflingActivities.id, { onDelete: "cascade" }),
    employeeId: fkCol("employee_id").notNull().references(() => employees.id),
    fromSubOfficeId: fkCol("from_sub_office_id").references(() => subOffices.id),
    toSubOfficeId: fkCol("to_sub_office_id").notNull().references(() => subOffices.id),
    remarks: text("remarks"),
  },
  (t) => [uniqueIndex("reshuffling_items_employee_uq").on(t.activityId, t.employeeId)],
);
