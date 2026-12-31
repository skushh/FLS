import { and, eq, gte, lt, sql } from "drizzle-orm";

import { db } from "../../db/client";
import { employees, files, loans, notifications } from "../../db/schema";
import { getSetting } from "../../lib/settings";
import { notifyHead } from "../../notifications/notify";

/**
 * Due dates are whole days in the office's time zone (Philippines, UTC+8, no
 * daylight saving). A binder due "15 January" is overdue from 16 January.
 */
const OFFICE_OFFSET_MS = 8 * 3600_000;
const DAY_MS = 86_400_000;

/** Today's date in the office, as YYYY-MM-DD. */
export const officeToday = (now = Date.now()) => new Date(now + OFFICE_OFFSET_MS).toISOString().slice(0, 10);

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The last moment of a due date in the office (stored in UTC). */
export const endOfOfficeDay = (date: string) => new Date(Date.parse(`${date}T23:59:59.999+08:00`));

/** The due date (YYYY-MM-DD, office time) of a stored due moment. */
export const officeDate = (d: Date) => officeToday(d.getTime());

/** Whole days late, counted from the day after the due date. */
export const daysOverdue = (dueAt: Date, now = Date.now()) =>
  Math.max(0, Math.round((Date.parse(`${officeToday(now)}T00:00:00Z`) - Date.parse(`${officeDate(dueAt)}T00:00:00Z`)) / DAY_MS));

export async function loanRules() {
  const defaultDays = Number(await getSetting<number>("loans.default_days", 5)) || 5;
  const maxDays = Math.max(defaultDays, Number(await getSetting<number>("loans.max_days", 30)) || 30);
  const today = officeToday();
  return { defaultDays, maxDays, today, defaultDueDate: addDays(today, defaultDays), latestDueDate: addDays(today, maxDays) };
}

/**
 * Tells the FRSD Head once about each binder that is past its due date.
 * The notification itself is the "already told" marker: one per loan, found
 * by the binder it points at and the time the loan started.
 */
export async function notifyOverdueLoans(now = new Date()) {
  const overdue = await db
    .select({
      id: loans.id,
      loanNo: loans.loanNo,
      fileId: loans.fileId,
      borrowedAt: loans.borrowedAt,
      dueAt: loans.dueAt,
      fileCode: files.fileCode,
      title: files.title,
      borrower: employees.fullName,
      employeeNo: employees.employeeNo,
    })
    .from(loans)
    .innerJoin(files, eq(files.id, loans.fileId))
    .innerJoin(employees, eq(employees.id, loans.borrowerEmployeeId))
    .where(and(eq(loans.status, "OPEN"), lt(loans.dueAt, now)));

  let sent = 0;
  for (const l of overdue) {
    await db.transaction(async (tx) => {
      const [told] = await tx
        .select({ n: sql<number>`count(*)` })
        .from(notifications)
        .where(
          and(
            eq(notifications.type, "LOAN_OVERDUE"),
            eq(notifications.entityType, "file"),
            eq(notifications.entityId, String(l.fileId)),
            gte(notifications.createdAt, l.borrowedAt),
          ),
        );
      if (Number(told?.n ?? 0) > 0) return;
      await notifyHead(
        tx,
        "LOAN_OVERDUE",
        {
          title: `Overdue: ${l.fileCode}`,
          body: `"${l.title}" was due back on ${officeDate(l.dueAt)}. Borrowed by ${l.borrower} (${l.employeeNo}), loan ${l.loanNo}.`,
          entityType: "file",
          entityId: l.fileId,
        },
        null,
      );
      sent++;
    });
  }
  return sent;
}

/** Checks for overdue binders now and then every 15 minutes while the server runs. */
export function startOverdueWatcher() {
  const run = () => notifyOverdueLoans().catch((err) => console.error("Overdue check failed:", err));
  void run();
  const timer = setInterval(run, 15 * 60_000);
  timer.unref();
  return timer;
}
