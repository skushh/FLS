import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import type { PeriodGranularity } from "../../../../shared/domain";
import type { PermissionKey } from "../../../../shared/permissions";
import { divisionScope, type Principal } from "../../auth/principal";
import { db, type Tx } from "../../db/client";
import {
  categories,
  categoryFields,
  employeeAssignments,
  employees,
  fileMovements,
  files,
  locationTypes,
  sequences,
  storageLocations,
  users,
} from "../../db/schema";
import { forbidden, invalid, notFound } from "../../lib/errors";

type Conn = Tx | typeof db;
type Category = typeof categories.$inferSelect;
type Field = typeof categoryFields.$inferSelect;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Division ids a permission reaches for this user ("ALL" for a global grant). */
export const scopeOf = (p: Principal, key: PermissionKey) => divisionScope(p, key);

/** Stops anyone acting on binders outside the divisions their role covers. */
export function assertDivision(p: Principal, key: PermissionKey, divisionId: number, message = "This binder belongs to another division.") {
  const scope = divisionScope(p, key);
  if (scope !== "ALL" && !scope.includes(divisionId)) throw forbidden(message);
}

/** The category and its ancestors, root first. */
export async function categoryChain(tx: Conn, categoryId: number): Promise<Category[]> {
  const chain: Category[] = [];
  let id: number | null = categoryId;
  for (let depth = 0; id && depth < 16; depth++) {
    const [cat]: Category[] = await tx.select().from(categories).where(eq(categories.id, id));
    if (!cat) break;
    chain.unshift(cat);
    id = cat.parentId;
  }
  if (!chain.length) throw notFound("Category");
  return chain;
}

/** "Check Vouchers › Regular" */
export const chainLabel = (chain: Pick<Category, "name">[]) => chain.map((c) => c.name).join(" › ");

/** Every category id at or below the given one (for "this category and its subcategories" filters). */
export async function categoryAndBelow(tx: Conn, categoryId: number) {
  const ids = [categoryId];
  let level = [categoryId];
  for (let depth = 0; level.length && depth < 16; depth++) {
    const rows = await tx.select({ id: categories.id }).from(categories).where(inArray(categories.parentId, level));
    level = rows.map((r) => r.id);
    ids.push(...level);
  }
  return ids;
}

/** Extra fields a binder in this category fills in: its own plus every ancestor's, root first. */
export async function fieldsFor(tx: Conn, chain: Category[], includeArchived = false): Promise<Field[]> {
  if (!chain.length) return [];
  const rows = await tx
    .select()
    .from(categoryFields)
    .where(and(inArray(categoryFields.categoryId, chain.map((c) => c.id)), includeArchived ? undefined : isNull(categoryFields.archivedAt)))
    .orderBy(asc(categoryFields.sortOrder), asc(categoryFields.id));
  const order = new Map(chain.map((c, i) => [c.id, i]));
  return rows.sort((a, b) => order.get(a.categoryId)! - order.get(b.categoryId)!);
}

// ---------------------------------------------------------------------------
// Periods, keys and codes
// ---------------------------------------------------------------------------

export type Period = { periodYear: number | null; periodMonth: number | null; documentDate: string | null };

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/**
 * Checks the period a binder covers against its category's filing rule and
 * returns the normalized values. Fields that do not apply are cleared.
 */
export function normalizePeriod(granularity: PeriodGranularity, input: Partial<Period>): Period {
  const year = input.periodYear ?? null;
  const month = input.periodMonth ?? null;
  const date = input.documentDate ?? null;
  switch (granularity) {
    case "MONTH":
      if (!year || !month) {
        throw invalid("This category is filed by month. Choose the month and year.", {
          ...(!month ? { periodMonth: "Choose the month." } : {}),
          ...(!year ? { periodYear: "Enter the year." } : {}),
        });
      }
      return { periodYear: year, periodMonth: month, documentDate: date };
    case "YEAR":
      if (!year) throw invalid("This category is filed by year. Enter the year.", { periodYear: "Enter the year." });
      return { periodYear: year, periodMonth: null, documentDate: date };
    case "DAY":
      if (!date || !isDate(date)) throw invalid("This category is filed by day. Enter the date.", { documentDate: "Enter the date." });
      return { periodYear: Number(date.slice(0, 4)), periodMonth: Number(date.slice(5, 7)), documentDate: date };
    default:
      return { periodYear: year, periodMonth: month, documentDate: date };
  }
}

/** "March 2026", "2026", "15 March 2026", or null when the category has no period. */
export function periodLabel(granularity: PeriodGranularity, p: Period) {
  if (granularity === "DAY" && p.documentDate) {
    const [y, m, d] = p.documentDate.split("-").map(Number);
    return `${d} ${MONTHS[m! - 1]} ${y}`;
  }
  if (granularity === "MONTH" && p.periodYear && p.periodMonth) return `${MONTHS[p.periodMonth - 1]} ${p.periodYear}`;
  if ((granularity === "YEAR" || granularity === "MONTH") && p.periodYear) return String(p.periodYear);
  return null;
}

/**
 * The binder's identity: category + sub-office + period + volume. Two binders
 * with the same identity cannot both be registered. Categories without a
 * period have no natural identity, so their key is unique per binder.
 */
export function naturalKey(category: Category, subOfficeId: number | null, p: Period, volumeNo: number, qrToken: string) {
  const sub = subOfficeId ?? 0;
  switch (category.periodGranularity) {
    case "MONTH":
      return `${category.id}:${sub}:${p.periodYear}-${String(p.periodMonth).padStart(2, "0")}:v${volumeNo}`;
    case "YEAR":
      return `${category.id}:${sub}:${p.periodYear}:v${volumeNo}`;
    case "DAY":
      return `${category.id}:${sub}:${p.documentDate}:v${volumeNo}`;
    default:
      return `${category.id}:${sub}:none:${qrToken}`;
  }
}

/** Suggested title when none is typed: "Check Vouchers › Regular · APSO · March 2026 · Vol. 2". */
export function defaultTitle(chain: Category[], subOfficeCode: string | null, period: string | null, volumeNo: number) {
  return [chainLabel(chain), subOfficeCode, period, volumeNo > 1 ? `Vol. ${volumeNo}` : null].filter(Boolean).join(" · ").slice(0, 255);
}

/**
 * Gap-free counter, locked for the rest of the transaction. A failed
 * registration rolls the counter back with it, so numbers are never skipped.
 */
export async function nextNumber(tx: Tx, key: string) {
  await tx.insert(sequences).values({ key, nextValue: 1 }).onDuplicateKeyUpdate({ set: { key: sql`seq_key` } });
  const [row] = await tx.select().from(sequences).where(eq(sequences.key, key)).for("update");
  await tx.update(sequences).set({ nextValue: row!.nextValue + 1 }).where(eq(sequences.key, key));
  return row!.nextValue;
}

/** FIN-CV-2026-00012: division, top-level category, year, running number. */
export async function newFileCode(tx: Tx, divisionCode: string, rootCategoryCode: string, year: number) {
  const prefix = `${divisionCode}-${rootCategoryCode.slice(0, 12)}`;
  const n = await nextNumber(tx, `FILE:${prefix}:${year}`);
  return `${prefix}-${year}-${String(n).padStart(5, "0")}`;
}

// ---------------------------------------------------------------------------
// Extra field values
// ---------------------------------------------------------------------------

/**
 * Validates the values typed for a category's extra fields. Values kept for
 * fields that were later archived are carried over untouched from `previous`.
 */
export function checkMetadata(fields: Field[], input: Record<string, unknown> | null | undefined, previous?: Record<string, unknown> | null) {
  const out: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  const active = new Set(fields.map((f) => f.fieldKey));
  for (const [k, v] of Object.entries(previous ?? {})) if (!active.has(k)) out[k] = v;

  for (const f of fields) {
    const raw = input?.[f.fieldKey];
    const empty = raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");
    if (empty) {
      if (f.isRequired) errors[`metadata.${f.fieldKey}`] = `${f.label} is required.`;
      continue;
    }
    const opts = (f.options ?? {}) as { choices?: string[]; min?: number; max?: number };
    switch (f.fieldType) {
      case "TEXT": {
        const s = String(raw).trim();
        if (s.length > 500) errors[`metadata.${f.fieldKey}`] = "Use 500 characters or fewer.";
        else out[f.fieldKey] = s;
        break;
      }
      case "NUMBER": {
        const n = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, ""));
        if (!Number.isFinite(n)) errors[`metadata.${f.fieldKey}`] = "Enter a number.";
        else if (opts.min !== undefined && n < opts.min) errors[`metadata.${f.fieldKey}`] = `Must be at least ${opts.min}.`;
        else if (opts.max !== undefined && n > opts.max) errors[`metadata.${f.fieldKey}`] = `Must be at most ${opts.max}.`;
        else out[f.fieldKey] = n;
        break;
      }
      case "DATE": {
        const s = String(raw).trim();
        if (!isDate(s)) errors[`metadata.${f.fieldKey}`] = "Enter a date as YYYY-MM-DD.";
        else out[f.fieldKey] = s;
        break;
      }
      case "SELECT": {
        const s = String(raw);
        if (!(opts.choices ?? []).includes(s)) errors[`metadata.${f.fieldKey}`] = "Choose one of the listed options.";
        else out[f.fieldKey] = s;
        break;
      }
      case "BOOLEAN":
        if (typeof raw !== "boolean") errors[`metadata.${f.fieldKey}`] = "Choose yes or no.";
        else out[f.fieldKey] = raw;
        break;
    }
  }
  if (Object.keys(errors).length) throw invalid("Please correct the highlighted fields.", errors);
  return Object.keys(out).length ? out : null;
}

export { isDate };

// ---------------------------------------------------------------------------
// Locations and history
// ---------------------------------------------------------------------------

/**
 * A location a binder can be put in: active, a kind that holds binders, and
 * not full. Locked so two people cannot fill the last slot at the same time.
 */
export async function assertPlaceable(tx: Tx, locationId: number, field = "locationId") {
  const [loc] = await tx
    .select({
      id: storageLocations.id,
      name: storageLocations.name,
      path: storageLocations.path,
      capacity: storageLocations.capacity,
      archivedAt: storageLocations.archivedAt,
      canHoldFiles: locationTypes.canHoldFiles,
      typeName: locationTypes.name,
    })
    .from(storageLocations)
    .innerJoin(locationTypes, eq(locationTypes.id, storageLocations.typeId))
    .where(eq(storageLocations.id, locationId))
    .for("update");
  if (!loc) throw invalid("Choose a storage location.", { [field]: "Choose a storage location." });
  if (loc.archivedAt) throw invalid(`${loc.name} is archived. Choose another location.`, { [field]: "Archived location." });
  if (!loc.canHoldFiles) {
    throw invalid(`A ${loc.typeName.toLowerCase()} holds other locations, not binders. Choose a cabinet, shelf, box or folder inside it.`, { [field]: "Cannot hold binders." });
  }
  if (loc.capacity != null) {
    const [{ n }] = (await tx.select({ n: sql<number>`count(*)` }).from(files).where(eq(files.currentLocationId, locationId))) as [{ n: number }];
    if (Number(n) >= loc.capacity) throw invalid(`${loc.name} is full (${loc.capacity} binders). Choose another location.`, { [field]: "This location is full." });
  }
  return loc;
}

/** The actor's sub-office today, kept on each history entry so reshuffling never rewrites the past. */
async function actorSubOffice(tx: Tx, employeeId: number) {
  const [row] = await tx
    .select({ id: employeeAssignments.subOfficeId })
    .from(employeeAssignments)
    .where(and(eq(employeeAssignments.employeeId, employeeId), isNull(employeeAssignments.effectiveTo)));
  return row?.id ?? null;
}

/** Full names for user ids (two aliases of one table in a join confuse drizzle's row types). */
export async function namesOf(ids: (number | null)[]) {
  const wanted = [...new Set(ids.filter((v): v is number => v != null))];
  if (!wanted.length) return new Map<number, string>();
  const rows = await db
    .select({ id: users.id, name: employees.fullName })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(inArray(users.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export async function recordMovement(
  tx: Tx,
  principal: Principal,
  entry: Omit<typeof fileMovements.$inferInsert, "actorUserId" | "actorSubOfficeId" | "id" | "occurredAt">,
) {
  await tx.insert(fileMovements).values({ ...entry, actorUserId: principal.userId, actorSubOfficeId: await actorSubOffice(tx, principal.employeeId) });
}
