import { sql } from "drizzle-orm";
import {
  check,
  index,
  mysqlEnum,
  mysqlTable,
  smallint,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

import { LOAN_STATUSES, REMINDER_CHANNELS, RETURN_CONDITIONS } from "../../../../shared/domain";
import { activeMarkerSql, createdAt, fkCol, pk, ts } from "./_helpers";
import { users } from "./access";
import { files } from "./files";
import { storageLocations } from "./locations";
import { departments, divisions, employees } from "./organization";

/**
 * Borrowing transactions. Borrowers are always cooperative employees.
 *
 * The UNIQUE (file_id, open_marker) index makes it physically impossible for
 * the database to hold two OPEN loans for the same binder (business rule 3),
 * even if two staff members click "Release" at the same moment.
 *
 * "Overdue" is computed (status = OPEN and due_at < now), never stored, so it
 * can never go stale.
 *
 * borrower_department_id / borrower_division_id are snapshots taken at the time
 * of borrowing, so reports stay accurate if the employee later moves.
 */
export const loans = mysqlTable(
  "loans",
  {
    id: pk(),
    loanNo: varchar("loan_no", { length: 32 }).notNull().unique(),
    fileId: fkCol("file_id").notNull().references(() => files.id),
    borrowerEmployeeId: fkCol("borrower_employee_id").notNull().references(() => employees.id),
    borrowerDepartmentId: fkCol("borrower_department_id").notNull().references(() => departments.id),
    borrowerDivisionId: fkCol("borrower_division_id").references(() => divisions.id),
    purpose: varchar("purpose", { length: 255 }).notNull(),
    borrowedAt: createdAt("borrowed_at"),
    dueAt: ts("due_at").notNull(),
    /** Where the binder was taken from — the default return location. */
    fromLocationId: fkCol("from_location_id").references(() => storageLocations.id),
    releasedBy: fkCol("released_by").notNull().references(() => users.id),
    remarks: text("remarks"),
    status: mysqlEnum("status", LOAN_STATUSES).notNull().default("OPEN"),
    reminderCount: smallint("reminder_count", { unsigned: true }).notNull().default(0),
    lastRemindedAt: ts("last_reminded_at"),
    openMarker: tinyint("open_marker").generatedAlwaysAs(activeMarkerSql(sql`status = 'OPEN'`), {
      mode: "stored",
    }),
  },
  (t) => [
    uniqueIndex("loans_one_open_per_file_uq").on(t.fileId, t.openMarker),
    index("loans_borrower_idx").on(t.borrowerEmployeeId, t.borrowedAt),
    index("loans_status_due_idx").on(t.status, t.dueAt),
    index("loans_file_idx").on(t.fileId, t.borrowedAt),
    check("loans_due_after_borrow_chk", sql`due_at > borrowed_at`),
  ],
);

/** Return of a loan (exactly one per loan). A valid return location is mandatory. */
export const loanReturns = mysqlTable("loan_returns", {
  id: pk(),
  loanId: fkCol("loan_id").notNull().unique().references(() => loans.id),
  returnedAt: createdAt("returned_at"),
  receivedBy: fkCol("received_by").notNull().references(() => users.id),
  condition: mysqlEnum("condition", RETURN_CONDITIONS).notNull().default("GOOD"),
  returnLocationId: fkCol("return_location_id").notNull().references(() => storageLocations.id),
  remarks: text("remarks"),
});

/**
 * Return reminders sent by an Administrator or the FRSD Head to a borrower
 * whose binder is not yet returned. Kept as a record for accountability.
 */
export const loanReminders = mysqlTable(
  "loan_reminders",
  {
    id: pk(),
    loanId: fkCol("loan_id").notNull().references(() => loans.id),
    channel: mysqlEnum("channel", REMINDER_CHANNELS).notNull(),
    message: text("message"),
    sentBy: fkCol("sent_by").notNull().references(() => users.id),
    sentAt: createdAt("sent_at"),
  },
  (t) => [index("loan_reminders_loan_idx").on(t.loanId, t.sentAt)],
);

export type Loan = typeof loans.$inferSelect;
export type LoanReturn = typeof loanReturns.$inferSelect;
