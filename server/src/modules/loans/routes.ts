import { and, asc, desc, eq, inArray, isNull, like, lt, or, sql, type SQL } from "drizzle-orm";
import type { MySqlSelect } from "drizzle-orm/mysql-core";
import { Hono } from "hono";
import { z } from "zod";

import { RETURN_CONDITIONS } from "../../../../shared/domain";
import { writeAudit } from "../../audit/audit";
import { hasPermission, type Principal } from "../../auth/principal";
import { db } from "../../db/client";
import { departments, divisions, employees, files, loanReturns, loans, storageLocations } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, invalid, isDuplicateKey, notFound } from "../../lib/errors";
import { likeEscape } from "../../lib/pagination";
import { idParam, optionalTrimmed, pageQuery, parseBody, parseQuery, trimmed } from "../../lib/validate";
import { assertDivision, assertPlaceable, isDate, namesOf, nextNumber, recordMovement, scopeOf } from "../files/service";
import { daysOverdue, endOfOfficeDay, loanRules, officeDate } from "./service";

/**
 * Borrowing and returning binders. Borrowers are always cooperative employees.
 *
 * - Release (lend) and receive: loan.release / loan.receive, limited to the
 *   divisions the role covers (Finance staff lend Finance binders).
 * - Who borrowed a binder is sensitive: only roles with loan.view_borrower
 *   (Administrator, FRSD Head) ever receive the borrower's name. Staff pick the
 *   borrower when lending but afterwards see only "Borrowed, due ...".
 * - "Overdue" is never stored: an open loan past its due date.
 */
export const loanRoutes = new Hono<AppEnv>();

const canSeeBorrower = (p: Principal) => hasPermission(p, "loan.view_borrower");
/** People handling the loan see its purpose and notes; Viewers do not. */
const canSeeDetails = (p: Principal) => canSeeBorrower(p) || hasPermission(p, "loan.release") || hasPermission(p, "loan.receive");

// ---------------------------------------------------------------------------
// Rules and borrower lookup
// ---------------------------------------------------------------------------

/** Default and latest due dates, for the lending form. */
loanRoutes.get("/rules", requirePermission("loan.release"), async (c) => c.json(await loanRules()));

/**
 * Minimal borrower search for lending: name and employee number only, never
 * the directory's contact details. Needs at least two characters.
 */
loanRoutes.get("/borrowers", requirePermission("loan.release"), async (c) => {
  const { q } = parseQuery(c, z.object({ q: z.string().trim().max(100).default("") }));
  if (q.length < 2) return c.json({ items: [] });
  const term = likeEscape(q);
  const items = await db
    .select({ id: employees.id, employeeNo: employees.employeeNo, fullName: employees.fullName })
    .from(employees)
    .where(and(eq(employees.isActive, true), isNull(employees.deletedAt), or(like(employees.fullName, term), like(employees.employeeNo, term))))
    .orderBy(asc(employees.fullName))
    .limit(15);
  return c.json({ items });
});

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

const listQuery = z.object({
  ...pageQuery,
  q: z.string().trim().max(100).optional(),
  /** out: not yet returned (default). overdue: out and past due. returned: closed. */
  state: z.enum(["out", "overdue", "returned", "all"]).default("out"),
  divisionId: z.coerce.number().int().positive().optional(),
  fileId: z.coerce.number().int().positive().optional(),
});

loanRoutes.get("/", requirePermission("loan.view"), async (c) => {
  const q = parseQuery(c, listQuery);
  const principal = c.get("principal");
  const scope = scopeOf(principal, "loan.view");
  const borrowerVisible = canSeeBorrower(principal);
  const detailsVisible = canSeeDetails(principal);
  const now = new Date();

  const inScope = scope === "ALL" ? undefined : scope.length ? inArray(files.divisionId, scope) : sql`false`;
  const base: (SQL | undefined)[] = [inScope, q.divisionId ? eq(files.divisionId, q.divisionId) : undefined, q.fileId ? eq(loans.fileId, q.fileId) : undefined];
  if (q.q) {
    const term = likeEscape(q.q);
    // Staff cannot find a loan by the borrower's name: that would reveal who has it.
    base.push(
      or(
        like(files.fileCode, term),
        like(files.title, term),
        like(loans.loanNo, term),
        borrowerVisible ? like(employees.fullName, term) : undefined,
        borrowerVisible ? like(employees.employeeNo, term) : undefined,
      ),
    );
  }
  const stateCond = {
    out: eq(loans.status, "OPEN"),
    overdue: and(eq(loans.status, "OPEN"), lt(loans.dueAt, now)),
    returned: eq(loans.status, "RETURNED"),
    all: undefined,
  }[q.state];
  const where = and(...base, stateCond);

  const order = q.state === "returned" ? [desc(loanReturns.returnedAt), desc(loans.id)] : q.state === "all" ? [desc(loans.borrowedAt), desc(loans.id)] : [asc(loans.dueAt), asc(loans.id)];

  /** Same joins for the rows and the counts (the search can match the borrower). */
  const withJoins = <T extends MySqlSelect>(qb: T) =>
    qb
      .innerJoin(files, eq(files.id, loans.fileId))
      .innerJoin(divisions, eq(divisions.id, files.divisionId))
      .innerJoin(employees, eq(employees.id, loans.borrowerEmployeeId))
      .innerJoin(departments, eq(departments.id, loans.borrowerDepartmentId))
      .leftJoin(loanReturns, eq(loanReturns.loanId, loans.id));

  const countIn = (cond: SQL | undefined) =>
    withJoins(db.select({ n: sql<number>`count(*)` }).from(loans).$dynamic())
      .where(cond)
      .then((r) => Number((r[0] as { n?: number } | undefined)?.n ?? 0));

  const [rows, total, out, overdue] = await Promise.all([
    db.select({
      id: loans.id,
      loanNo: loans.loanNo,
      fileId: loans.fileId,
      fileCode: files.fileCode,
      fileTitle: files.title,
      fileStatus: files.status,
      divisionCode: divisions.code,
      status: loans.status,
      borrowedAt: loans.borrowedAt,
      dueAt: loans.dueAt,
      purpose: loans.purpose,
      remarks: loans.remarks,
      releasedBy: loans.releasedBy,
      borrowerId: employees.id,
      borrowerNo: employees.employeeNo,
      borrowerName: employees.fullName,
      borrowerDepartment: departments.name,
      returnedAt: loanReturns.returnedAt,
      condition: loanReturns.condition,
      receivedBy: loanReturns.receivedBy,
      returnRemarks: loanReturns.remarks,
    })
      .from(loans)
      .innerJoin(files, eq(files.id, loans.fileId))
      .innerJoin(divisions, eq(divisions.id, files.divisionId))
      .innerJoin(employees, eq(employees.id, loans.borrowerEmployeeId))
      .innerJoin(departments, eq(departments.id, loans.borrowerDepartmentId))
      .leftJoin(loanReturns, eq(loanReturns.loanId, loans.id))
      .where(where)
      .orderBy(...order)
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    countIn(where),
    countIn(and(...base, eq(loans.status, "OPEN"))),
    countIn(and(...base, eq(loans.status, "OPEN"), lt(loans.dueAt, now))),
  ]);

  const names = borrowerVisible ? await namesOf(rows.flatMap((r) => [r.releasedBy, r.receivedBy])) : new Map<number, string>();

  return c.json({
    items: rows.map((r) => ({
      id: r.id,
      loanNo: r.loanNo,
      fileId: r.fileId,
      fileCode: r.fileCode,
      fileTitle: r.fileTitle,
      divisionCode: r.divisionCode,
      status: r.status,
      borrowedAt: r.borrowedAt,
      dueAt: r.dueAt,
      dueDate: officeDate(r.dueAt),
      overdue: r.status === "OPEN" && r.dueAt < now,
      daysOverdue: r.status === "OPEN" ? daysOverdue(r.dueAt) : 0,
      returnedAt: r.returnedAt,
      condition: r.condition,
      ...(detailsVisible ? { purpose: r.purpose, remarks: r.remarks, returnRemarks: r.returnRemarks } : {}),
      ...(borrowerVisible
        ? {
            borrower: { id: r.borrowerId, employeeNo: r.borrowerNo, fullName: r.borrowerName, departmentName: r.borrowerDepartment },
            releasedByName: names.get(r.releasedBy) ?? null,
            receivedByName: r.receivedBy ? (names.get(r.receivedBy) ?? null) : null,
          }
        : {}),
    })),
    page: q.page,
    pageSize: q.pageSize,
    total,
    counts: { out, overdue },
    canSeeBorrower: borrowerVisible,
  });
});

// ---------------------------------------------------------------------------
// Release (lend) and return
// ---------------------------------------------------------------------------

const dateStr = z.string().trim().refine(isDate, "Enter a date as YYYY-MM-DD.");

const releaseSchema = z.object({
  fileId: z.number().int().positive(),
  borrowerEmployeeId: z.number({ error: "Choose who is borrowing the binder." }).int().positive(),
  dueDate: dateStr,
  purpose: trimmed(255),
  remarks: optionalTrimmed(1000),
});

loanRoutes.post("/", requirePermission("loan.release"), async (c) => {
  const body = await parseBody(c, releaseSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  const rules = await loanRules();
  if (body.dueDate < rules.today) throw invalid("The due date is already past.", { dueDate: "Choose today or a later date." });
  if (body.dueDate > rules.latestDueDate) {
    throw invalid(`A binder can be borrowed for at most ${rules.maxDays} days.`, { dueDate: `Choose a date up to ${rules.latestDueDate}.` });
  }

  const result = await db
    .transaction(async (tx) => {
      const [file] = await tx.select().from(files).where(eq(files.id, body.fileId)).for("update");
      if (!file) throw notFound("Binder");
      assertDivision(principal, "loan.release", file.divisionId, "You can only lend binders of your own division.");
      if (file.status === "BORROWED") throw conflict("This binder is already borrowed. It has to be returned first.");
      if (file.status !== "AVAILABLE") throw invalid(`Only a binder that is on its shelf can be lent. This one is ${file.status.toLowerCase().replace("_", " ")}.`);

      const [borrower] = await tx
        .select({ id: employees.id, departmentId: employees.departmentId, divisionId: employees.divisionId, isActive: employees.isActive, deletedAt: employees.deletedAt })
        .from(employees)
        .where(eq(employees.id, body.borrowerEmployeeId));
      if (!borrower || !borrower.isActive || borrower.deletedAt) {
        throw invalid("Choose an active employee as the borrower.", { borrowerEmployeeId: "Choose an active employee." });
      }

      const year = Number(rules.today.slice(0, 4));
      const loanNo = `LN-${year}-${String(await nextNumber(tx, `LOAN:${year}`)).padStart(5, "0")}`;
      const dueAt = endOfOfficeDay(body.dueDate);
      const [res] = await tx.insert(loans).values({
        loanNo,
        fileId: file.id,
        borrowerEmployeeId: borrower.id,
        borrowerDepartmentId: borrower.departmentId,
        borrowerDivisionId: borrower.divisionId,
        purpose: body.purpose,
        dueAt,
        fromLocationId: file.currentLocationId,
        releasedBy: principal.userId,
        remarks: body.remarks ?? null,
      });
      const loanId = res.insertId;
      // The binder keeps its shelf while it is out: that slot is waiting for it.
      await tx.update(files).set({ status: "BORROWED", version: sql`${files.version} + 1` }).where(eq(files.id, file.id));
      await recordMovement(tx, principal, {
        fileId: file.id,
        movementType: "BORROWED",
        fromStatus: "AVAILABLE",
        toStatus: "BORROWED",
        fromLocationId: file.currentLocationId,
        referenceType: "loan",
        referenceId: loanId,
        reason: `Due ${body.dueDate}`,
        remarks: null,
      });
      await writeAudit(
        actor,
        { action: "LOAN_RELEASED", entityType: "loan", entityId: loanId, after: { loanNo, fileCode: file.fileCode, borrowerEmployeeId: borrower.id, dueDate: body.dueDate, purpose: body.purpose } },
        tx,
      );
      return { id: loanId, loanNo, dueDate: body.dueDate };
    })
    .catch((err) => {
      if (isDuplicateKey(err)) throw conflict("This binder was just lent by someone else.");
      throw err;
    });
  return c.json(result, 201);
});

const returnSchema = z.object({
  condition: z.enum(RETURN_CONDITIONS).default("GOOD"),
  /** Empty: back to the place it was taken from. */
  locationId: z.number().int().positive().nullish(),
  remarks: optionalTrimmed(1000),
});

loanRoutes.post("/:id/return", requirePermission("loan.receive"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, returnSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  if (body.condition !== "GOOD" && !body.remarks) {
    throw invalid("Describe what is damaged or missing.", { remarks: "Required when the binder is not in good condition." });
  }

  await db.transaction(async (tx) => {
    const [loan] = await tx.select().from(loans).where(eq(loans.id, id)).for("update");
    if (!loan) throw notFound("Loan");
    const [file] = await tx.select().from(files).where(eq(files.id, loan.fileId)).for("update");
    if (!file) throw notFound("Binder");
    assertDivision(principal, "loan.receive", file.divisionId, "You can only receive binders of your own division.");
    if (loan.status !== "OPEN") throw conflict("This binder was already returned.");

    // Back to its own slot unless another place is chosen.
    const home = file.currentLocationId ?? loan.fromLocationId;
    const target = body.locationId ?? home;
    if (!target) throw invalid("Choose where the binder is put back.", { locationId: "Choose a location." });
    if (target === home) {
      const [cur] = await tx.select({ archivedAt: storageLocations.archivedAt }).from(storageLocations).where(eq(storageLocations.id, target));
      if (cur?.archivedAt) throw invalid("Its location was archived while it was out. Choose where it goes now.", { locationId: "Choose a location." });
    } else {
      await assertPlaceable(tx, target);
    }

    await tx.insert(loanReturns).values({ loanId: id, receivedBy: principal.userId, condition: body.condition, returnLocationId: target, remarks: body.remarks ?? null });
    await tx.update(loans).set({ status: "RETURNED" }).where(eq(loans.id, id));
    await tx.update(files).set({ status: "AVAILABLE", currentLocationId: target, version: sql`${files.version} + 1` }).where(eq(files.id, file.id));
    await recordMovement(tx, principal, {
      fileId: file.id,
      movementType: "RETURNED",
      fromStatus: "BORROWED",
      toStatus: "AVAILABLE",
      fromLocationId: home,
      toLocationId: target,
      referenceType: "loan",
      referenceId: id,
      reason: body.condition === "GOOD" ? null : body.condition === "DAMAGED" ? "Returned damaged" : "Returned incomplete",
      remarks: body.remarks ?? null,
    });
    await writeAudit(
      actor,
      { action: "LOAN_RETURNED", entityType: "loan", entityId: id, after: { loanNo: loan.loanNo, fileCode: file.fileCode, condition: body.condition, locationId: target }, remarks: body.remarks ?? null },
      tx,
    );
  });
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// For the binder page
// ---------------------------------------------------------------------------

/**
 * The binder's open loan (if any), shaped for whoever is asking, plus its
 * past loans for roles that may see borrowers.
 */
export async function loanInfoFor(principal: Principal, fileId: number) {
  if (!hasPermission(principal, "loan.view")) return {};
  const borrowerVisible = canSeeBorrower(principal);
  const detailsVisible = canSeeDetails(principal);
  const now = new Date();

  const rows = await db
    .select({
      id: loans.id,
      loanNo: loans.loanNo,
      status: loans.status,
      borrowedAt: loans.borrowedAt,
      dueAt: loans.dueAt,
      purpose: loans.purpose,
      remarks: loans.remarks,
      releasedBy: loans.releasedBy,
      borrowerNo: employees.employeeNo,
      borrowerName: employees.fullName,
      borrowerDepartment: departments.name,
      returnedAt: loanReturns.returnedAt,
      condition: loanReturns.condition,
      receivedBy: loanReturns.receivedBy,
    })
    .from(loans)
    .innerJoin(employees, eq(employees.id, loans.borrowerEmployeeId))
    .innerJoin(departments, eq(departments.id, loans.borrowerDepartmentId))
    .leftJoin(loanReturns, eq(loanReturns.loanId, loans.id))
    .where(and(eq(loans.fileId, fileId), borrowerVisible ? undefined : eq(loans.status, "OPEN")))
    .orderBy(desc(loans.borrowedAt), desc(loans.id))
    .limit(20);

  const names = borrowerVisible ? await namesOf(rows.flatMap((r) => [r.releasedBy, r.receivedBy])) : new Map<number, string>();
  const shape = (r: (typeof rows)[number]) => ({
    id: r.id,
    loanNo: r.loanNo,
    status: r.status,
    borrowedAt: r.borrowedAt,
    dueAt: r.dueAt,
    dueDate: officeDate(r.dueAt),
    overdue: r.status === "OPEN" && r.dueAt < now,
    daysOverdue: r.status === "OPEN" ? daysOverdue(r.dueAt) : 0,
    returnedAt: r.returnedAt,
    condition: r.condition,
    ...(detailsVisible ? { purpose: r.purpose, remarks: r.remarks } : {}),
    ...(borrowerVisible
      ? {
          borrower: { employeeNo: r.borrowerNo, fullName: r.borrowerName, departmentName: r.borrowerDepartment },
          releasedByName: names.get(r.releasedBy) ?? null,
          receivedByName: r.receivedBy ? (names.get(r.receivedBy) ?? null) : null,
        }
      : {}),
  });
  const open = rows.find((r) => r.status === "OPEN");
  return {
    loan: open ? shape(open) : null,
    ...(borrowerVisible ? { loanHistory: rows.filter((r) => r.status !== "OPEN").map(shape) } : {}),
  };
}

