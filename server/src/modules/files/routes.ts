import { aliasedTable, and, asc, desc, eq, inArray, like, ne, or, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import QRCode from "qrcode";
import { z } from "zod";

import { FILE_STATUSES } from "../../../../shared/domain";
import { writeAudit } from "../../audit/audit";
import { hasPermission, type Principal } from "../../auth/principal";
import { db, type Tx } from "../../db/client";
import { categories, divisions, employees, fileMovements, files, locationTypes, storageLocations, subOffices, users } from "../../db/schema";
import { env } from "../../env";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { notifyHead } from "../../notifications/notify";
import { conflict, invalid, isDuplicateKey, notFound } from "../../lib/errors";
import { likeEscape } from "../../lib/pagination";
import { newQrToken } from "../../lib/tokens";
import { idParam, optionalTrimmed, pageQuery, parseBody, parseQuery, trimmed } from "../../lib/validate";
import {
  assertDivision,
  assertPlaceable,
  categoryAndBelow,
  categoryChain,
  chainLabel,
  checkMetadata,
  defaultTitle,
  fieldsFor,
  isDate,
  naturalKey,
  newFileCode,
  normalizePeriod,
  periodLabel,
  recordMovement,
  scopeOf,
} from "./service";

/**
 * File registry: one record per physical binder.
 *
 * - View: file.view, limited to the divisions the role covers (Viewers are global).
 * - Register / edit: file.create / file.update, same division limit.
 * - Archive, mark missing: file.archive / file.mark_missing. The FRSD Head is
 *   notified instead of approving (no approval steps).
 *
 * Every change also writes the binder's own history (file_movements), which is
 * append-only, and the system audit log.
 */
export const fileRoutes = new Hono<AppEnv>();

const year = z.number().int().min(1950, "Enter a year from 1950.").max(2100, "Enter a year up to 2100.");
const dateStr = z.string().trim().refine(isDate, "Enter a date as YYYY-MM-DD.");
const optionalDate = z
  .union([dateStr, z.literal("")])
  .transform((v) => (v === "" ? null : v))
  .nullish();

/** Labels for every category, built once per request (the tree is small). */
async function categoryLabels() {
  const rows = await db.select({ id: categories.id, parentId: categories.parentId, name: categories.name, code: categories.code }).from(categories);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const label = (id: number) => {
    const names: string[] = [];
    let cur = byId.get(id);
    for (let d = 0; cur && d < 16; d++) {
      names.unshift(cur.name);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return names.join(" › ");
  };
  return { label };
}

const loc = aliasedTable(storageLocations, "loc");

/** Same columns for the list and the details. */
const summaryColumns = {
  id: files.id,
  fileCode: files.fileCode,
  title: files.title,
  divisionId: files.divisionId,
  divisionCode: divisions.code,
  divisionName: divisions.name,
  categoryId: files.categoryId,
  categoryCode: categories.code,
  periodGranularity: categories.periodGranularity,
  subOfficeId: files.subOfficeId,
  subOfficeCode: subOffices.code,
  subOfficeName: subOffices.name,
  periodYear: files.periodYear,
  periodMonth: files.periodMonth,
  documentDate: files.documentDate,
  volumeNo: files.volumeNo,
  status: files.status,
  locationId: files.currentLocationId,
  locationName: loc.name,
  locationPath: loc.path,
  createdAt: files.createdAt,
  updatedAt: files.updatedAt,
};

const summaryQuery = () =>
  db
    .select(summaryColumns)
    .from(files)
    .innerJoin(divisions, eq(divisions.id, files.divisionId))
    .innerJoin(categories, eq(categories.id, files.categoryId))
    .leftJoin(subOffices, eq(subOffices.id, files.subOfficeId))
    .leftJoin(loc, eq(loc.id, files.currentLocationId));

type SummaryRow = Awaited<ReturnType<typeof summaryQuery>>[number];

function present(r: SummaryRow, label: (id: number) => string) {
  const { periodGranularity, ...rest } = r;
  return {
    ...rest,
    categoryLabel: label(r.categoryId),
    periodLabel: periodLabel(periodGranularity, r),
  };
}

/** Loads a binder for a change, checking the division the actor may touch. */
async function loadForChange(tx: Tx, principal: Principal, id: number, key: Parameters<typeof assertDivision>[1]) {
  const [row] = await tx.select().from(files).where(eq(files.id, id)).for("update");
  if (!row) throw notFound("Binder");
  assertDivision(principal, key, row.divisionId);
  return row;
}

// ---------------------------------------------------------------------------
// Search and details
// ---------------------------------------------------------------------------

const listQuery = z.object({
  ...pageQuery,
  q: z.string().trim().max(100).optional(),
  divisionId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  subOfficeId: z.coerce.number().int().positive().optional(),
  locationId: z.coerce.number().int().positive().optional(),
  periodYear: z.coerce.number().int().min(1950).max(2100).optional(),
  /** Omitted: everything except archived binders. */
  status: z.enum(FILE_STATUSES).optional(),
  sort: z.enum(["recent", "code", "title", "period"]).default("recent"),
});

fileRoutes.get("/", requirePermission("file.view"), async (c) => {
  const q = parseQuery(c, listQuery);
  const principal = c.get("principal");
  const viewScope = scopeOf(principal, "file.view");

  const where: (SQL | undefined)[] = [
    viewScope === "ALL" ? undefined : viewScope.length ? inArray(files.divisionId, viewScope) : sql`false`,
    q.divisionId ? eq(files.divisionId, q.divisionId) : undefined,
    q.subOfficeId ? eq(files.subOfficeId, q.subOfficeId) : undefined,
    q.periodYear ? eq(files.periodYear, q.periodYear) : undefined,
    q.status ? eq(files.status, q.status) : ne(files.status, "ARCHIVED"),
  ];
  if (q.categoryId) where.push(inArray(files.categoryId, await categoryAndBelow(db, q.categoryId)));
  if (q.locationId) {
    const [place] = await db.select({ path: storageLocations.path }).from(storageLocations).where(eq(storageLocations.id, q.locationId));
    if (!place) throw invalid("Unknown location.", { locationId: "Unknown location." });
    const inside = db
      .select({ id: storageLocations.id })
      .from(storageLocations)
      .where(or(eq(storageLocations.id, q.locationId), like(storageLocations.path, `${place.path.replace(/[\\%_]/g, (m) => `\\${m}`)}/%`)));
    where.push(inArray(files.currentLocationId, inside));
  }
  if (q.q) {
    const term = likeEscape(q.q);
    where.push(or(like(files.fileCode, term), like(files.title, term), like(files.description, term), like(files.remarks, term)));
  }

  const order = {
    recent: [desc(files.createdAt), desc(files.id)],
    code: [asc(files.fileCode)],
    title: [asc(files.title), asc(files.id)],
    period: [desc(files.periodYear), desc(files.periodMonth), desc(files.documentDate), asc(files.fileCode)],
  }[q.sort];

  const cond = and(...where);
  const [rows, [count], labels] = await Promise.all([
    summaryQuery()
      .where(cond)
      .orderBy(...order)
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ n: sql<number>`count(*)` }).from(files).where(cond),
    categoryLabels(),
  ]);

  return c.json({
    items: rows.map((r) => present(r, labels.label)),
    page: q.page,
    pageSize: q.pageSize,
    total: Number(count?.n ?? 0),
    /** What this user may do, so the app can offer only the divisions that will be accepted. */
    scope: { view: viewScope, create: hasPermission(principal, "file.create") ? scopeOf(principal, "file.create") : [] },
  });
});

/** QR label scan → binder id. Out-of-scope binders read as not found. */
fileRoutes.get("/by-qr/:token", requirePermission("file.view"), async (c) => {
  const token = c.req.param("token");
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) throw notFound("Binder");
  const [row] = await db.select({ id: files.id, divisionId: files.divisionId }).from(files).where(eq(files.qrToken, token));
  const scope = scopeOf(c.get("principal"), "file.view");
  if (!row || (scope !== "ALL" && !scope.includes(row.divisionId))) throw notFound("Binder");
  return c.json({ id: row.id });
});

/** Full names for user ids (two aliases of one table in a join confuse drizzle's row types). */
async function namesOf(ids: (number | null)[]) {
  const wanted = [...new Set(ids.filter((v): v is number => v != null))];
  if (!wanted.length) return new Map<number, string>();
  const rows = await db
    .select({ id: users.id, name: employees.fullName })
    .from(users)
    .innerJoin(employees, eq(employees.id, users.employeeId))
    .where(inArray(users.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function loadVisible(principal: Principal, id: number) {
  const [row] = await summaryQuery().where(eq(files.id, id));
  if (!row) throw notFound("Binder");
  const scope = scopeOf(principal, "file.view");
  if (scope !== "ALL" && !scope.includes(row.divisionId)) throw notFound("Binder");
  return row;
}

fileRoutes.get("/:id", requirePermission("file.view"), async (c) => {
  const id = idParam(c);
  const principal = c.get("principal");
  const summary = await loadVisible(principal, id);

  const [extra] = await db
    .select({
      description: files.description,
      coverageFrom: files.coverageFrom,
      coverageTo: files.coverageTo,
      dateReceived: files.dateReceived,
      metadata: files.metadata,
      remarks: files.remarks,
      archivedAt: files.archivedAt,
      version: files.version,
      registeredBy: files.registeredBy,
      updatedBy: files.updatedBy,
      locationTypeName: locationTypes.name,
    })
    .from(files)
    .leftJoin(storageLocations, eq(storageLocations.id, files.currentLocationId))
    .leftJoin(locationTypes, eq(locationTypes.id, storageLocations.typeId))
    .where(eq(files.id, id));
  if (!extra) throw notFound("Binder");
  const { registeredBy, updatedBy, ...details } = extra;
  const names = await namesOf([registeredBy, updatedBy]);

  const chain = await categoryChain(db, summary.categoryId);
  const leaf = chain[chain.length - 1]!;
  const allFields = await fieldsFor(db, chain, true);
  const metadata = details.metadata ?? {};
  // Archived fields are shown only when this binder still has a value for them.
  const fields = allFields
    .filter((f) => !f.archivedAt || metadata[f.fieldKey] !== undefined)
    .map((f) => ({ id: f.id, fieldKey: f.fieldKey, label: f.label, fieldType: f.fieldType, isRequired: f.isRequired, options: f.options, archived: !!f.archivedAt }));

  let movements: unknown[] | undefined;
  if (hasPermission(principal, "movement.view")) {
    const fromLoc = aliasedTable(storageLocations, "from_loc");
    const toLoc = aliasedTable(storageLocations, "to_loc");
    movements = await db
      .select({
        id: fileMovements.id,
        movementType: fileMovements.movementType,
        fromPath: fromLoc.path,
        toPath: toLoc.path,
        fromStatus: fileMovements.fromStatus,
        toStatus: fileMovements.toStatus,
        beforeData: fileMovements.beforeData,
        afterData: fileMovements.afterData,
        reason: fileMovements.reason,
        remarks: fileMovements.remarks,
        actorName: employees.fullName,
        actorSubOffice: subOffices.code,
        occurredAt: fileMovements.occurredAt,
      })
      .from(fileMovements)
      .innerJoin(users, eq(users.id, fileMovements.actorUserId))
      .innerJoin(employees, eq(employees.id, users.employeeId))
      .leftJoin(subOffices, eq(subOffices.id, fileMovements.actorSubOfficeId))
      .leftJoin(fromLoc, eq(fromLoc.id, fileMovements.fromLocationId))
      .leftJoin(toLoc, eq(toLoc.id, fileMovements.toLocationId))
      .where(eq(fileMovements.fileId, id))
      .orderBy(desc(fileMovements.occurredAt), desc(fileMovements.id))
      .limit(200);
  }

  return c.json({
    ...present(summary, () => chainLabel(chain)),
    ...details,
    registeredByName: names.get(registeredBy) ?? null,
    updatedByName: updatedBy ? (names.get(updatedBy) ?? null) : null,
    metadata,
    category: { id: leaf.id, code: leaf.code, name: leaf.name, periodGranularity: leaf.periodGranularity, requiresSubOffice: leaf.requiresSubOffice },
    fields,
    movements,
  });
});

/** Everything printed on the binder's label, with the QR code as SVG. */
fileRoutes.get("/:id/label", requirePermission("file.print_label"), async (c) => {
  const id = idParam(c);
  const principal = c.get("principal");
  const summary = await loadVisible(principal, id);
  assertDivision(principal, "file.print_label", summary.divisionId);
  const [{ qrToken }] = (await db.select({ qrToken: files.qrToken }).from(files).where(eq(files.id, id))) as [{ qrToken: string }];
  const qrUrl = `${env.APP_URL.replace(/\/$/, "")}/q/${qrToken}`;
  const qrSvg = await QRCode.toString(qrUrl, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#12243F", light: "#FFFFFF" } });
  const chain = await categoryChain(db, summary.categoryId);
  return c.json({ ...present(summary, () => chainLabel(chain)), qrUrl, qrSvg });
});

// ---------------------------------------------------------------------------
// Register and edit
// ---------------------------------------------------------------------------

const createSchema = z.object({
  categoryId: z.number().int().positive(),
  subOfficeId: z.number().int().positive().nullish(),
  periodYear: year.nullish(),
  periodMonth: z.number().int().min(1).max(12).nullish(),
  documentDate: optionalDate,
  coverageFrom: optionalDate,
  coverageTo: optionalDate,
  volumeNo: z.number().int().min(1).max(999).default(1),
  title: optionalTrimmed(255),
  description: optionalTrimmed(2000),
  dateReceived: optionalDate,
  locationId: z.number({ error: "Choose where the binder is kept." }).int().positive(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
  remarks: optionalTrimmed(2000),
});

function checkCoverage(from?: string | null, to?: string | null) {
  if (from && to && from > to) throw invalid("The coverage ends before it starts.", { coverageTo: "Must be on or after the start." });
}

async function subOfficeFor(tx: Tx, required: boolean, subOfficeId: number | null | undefined) {
  if (!subOfficeId) {
    if (required) throw invalid("This category is filed per sub-office. Choose the sub-office.", { subOfficeId: "Choose the sub-office." });
    return null;
  }
  const [sub] = await tx.select().from(subOffices).where(eq(subOffices.id, subOfficeId));
  if (!sub) throw invalid("Choose a valid sub-office.", { subOfficeId: "Choose a valid sub-office." });
  return sub;
}

/** Explains a duplicate registration by naming the binder that already exists. */
async function duplicateMessage(tx: Tx | typeof db, key: string) {
  const [dup] = await tx.select({ fileCode: files.fileCode, status: files.status }).from(files).where(eq(files.naturalKey, key));
  return dup
    ? `This binder is already registered as ${dup.fileCode}${dup.status === "ARCHIVED" ? " (archived)" : ""}. If it is a second binder for the same period, give it the next volume number.`
    : "This binder is already registered.";
}

fileRoutes.post("/", requirePermission("file.create"), async (c) => {
  const body = await parseBody(c, createSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  checkCoverage(body.coverageFrom, body.coverageTo);

  const result = await db.transaction(async (tx) => {
    const chain = await categoryChain(tx, body.categoryId).catch(() => {
      throw invalid("Choose a category.", { categoryId: "Choose a category." });
    });
    const category = chain[chain.length - 1]!;
    if (chain.some((cat) => cat.archivedAt)) throw invalid("This category is archived. Choose another.", { categoryId: "Archived category." });
    assertDivision(principal, "file.create", category.divisionId, "You can only register binders for your own division.");

    const [division] = await tx.select().from(divisions).where(eq(divisions.id, category.divisionId));
    const sub = await subOfficeFor(tx, category.requiresSubOffice, body.subOfficeId);
    const period = normalizePeriod(category.periodGranularity, body);
    const metadata = checkMetadata(await fieldsFor(tx, chain), body.metadata);
    const location = await assertPlaceable(tx, body.locationId);

    const qrToken = newQrToken();
    const key = naturalKey(category, sub?.id ?? null, period, body.volumeNo, qrToken);
    const [dup] = await tx.select({ id: files.id }).from(files).where(eq(files.naturalKey, key));
    if (dup) throw conflict(await duplicateMessage(tx, key), { volumeNo: "Already registered. Use the next volume." });

    const fileCode = await newFileCode(tx, division!.code, chain[0]!.code, period.periodYear ?? new Date().getFullYear());
    const values = {
      fileCode,
      qrToken,
      naturalKey: key,
      title: body.title ?? defaultTitle(chain, sub?.code ?? null, periodLabel(category.periodGranularity, period), body.volumeNo),
      description: body.description ?? null,
      divisionId: category.divisionId,
      categoryId: category.id,
      subOfficeId: sub?.id ?? null,
      ...period,
      coverageFrom: body.coverageFrom ?? null,
      coverageTo: body.coverageTo ?? null,
      volumeNo: body.volumeNo,
      dateReceived: body.dateReceived ?? null,
      status: "AVAILABLE" as const,
      currentLocationId: location.id,
      metadata,
      remarks: body.remarks ?? null,
      registeredBy: principal.userId,
    };
    const [res] = await tx.insert(files).values(values);
    const id = res.insertId;
    await recordMovement(tx, principal, { fileId: id, movementType: "REGISTERED", toLocationId: location.id, toStatus: "AVAILABLE" });
    const { qrToken: _omit, naturalKey: _key, ...audited } = values;
    await writeAudit(actor, { action: "FILE_REGISTERED", entityType: "file", entityId: id, after: { ...audited, locationPath: location.path } }, tx);
    return { id, fileCode };
  }).catch(async (err) => {
    if (isDuplicateKey(err)) throw conflict("This binder was just registered by someone else. Search for it before registering again.");
    throw err;
  });
  return c.json(result, 201);
});

// Spelled out (not createSchema.partial()) so no default can fill in a field the user did not send.
// The category and location are fixed here: the category built the file code, and moves go through transfers.
const updateSchema = z.object({
  version: z.number().int().positive(),
  title: trimmed(255).optional(),
  description: optionalTrimmed(2000),
  subOfficeId: z.number().int().positive().nullish(),
  periodYear: year.nullish(),
  periodMonth: z.number().int().min(1).max(12).nullish(),
  documentDate: optionalDate,
  coverageFrom: optionalDate,
  coverageTo: optionalDate,
  volumeNo: z.number().int().min(1).max(999).optional(),
  dateReceived: optionalDate,
  metadata: z.record(z.string(), z.unknown()).nullish(),
  remarks: optionalTrimmed(2000),
});

/** Fields compared for the history entry. */
const TRACKED = ["title", "description", "subOfficeId", "periodYear", "periodMonth", "documentDate", "coverageFrom", "coverageTo", "volumeNo", "dateReceived", "metadata", "remarks"] as const;

fileRoutes.patch("/:id", requirePermission("file.update"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, updateSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));

  await db
    .transaction(async (tx) => {
      const before = await loadForChange(tx, principal, id, "file.update");
      if (before.version !== body.version) {
        throw conflict("Someone else changed this binder while you were editing. Reload it to see their changes, then edit again.");
      }
      if (before.status === "ARCHIVED") throw invalid("Restore this binder before editing it.");

      const chain = await categoryChain(tx, before.categoryId);
      const category = chain[chain.length - 1]!;
      const pick = <K extends keyof typeof body & keyof typeof before>(k: K) => (body[k] !== undefined ? body[k] : before[k]);

      const sub = await subOfficeFor(tx, category.requiresSubOffice, pick("subOfficeId") as number | null);
      const period = normalizePeriod(category.periodGranularity, {
        periodYear: pick("periodYear") as number | null,
        periodMonth: pick("periodMonth") as number | null,
        documentDate: pick("documentDate") as string | null,
      });
      const coverageFrom = pick("coverageFrom") as string | null;
      const coverageTo = pick("coverageTo") as string | null;
      checkCoverage(coverageFrom, coverageTo);
      const volumeNo = (pick("volumeNo") as number) ?? 1;
      const metadata = body.metadata !== undefined ? checkMetadata(await fieldsFor(tx, chain), body.metadata, before.metadata) : before.metadata;

      const next = {
        title: pick("title") as string,
        description: pick("description") as string | null,
        subOfficeId: sub?.id ?? null,
        ...period,
        coverageFrom,
        coverageTo,
        volumeNo,
        dateReceived: pick("dateReceived") as string | null,
        metadata,
        remarks: pick("remarks") as string | null,
      };
      const changed = TRACKED.filter((k) => JSON.stringify(next[k] ?? null) !== JSON.stringify(before[k] ?? null));
      if (!changed.length) return;

      const key = naturalKey(category, next.subOfficeId, period, volumeNo, before.qrToken);
      if (key !== before.naturalKey) {
        const [dup] = await tx.select({ id: files.id }).from(files).where(and(eq(files.naturalKey, key), ne(files.id, id)));
        if (dup) throw conflict(await duplicateMessage(tx, key), { volumeNo: "Already registered. Use another volume." });
      }

      await tx
        .update(files)
        .set({ ...next, naturalKey: key, updatedBy: principal.userId, version: sql`${files.version} + 1` })
        .where(eq(files.id, id));
      const beforeSnap = Object.fromEntries(changed.map((k) => [k, before[k]]));
      const afterSnap = Object.fromEntries(changed.map((k) => [k, next[k]]));
      await recordMovement(tx, principal, { fileId: id, movementType: "DETAILS_UPDATED", beforeData: beforeSnap, afterData: afterSnap, remarks: null });
      await writeAudit(actor, { action: "FILE_UPDATED", entityType: "file", entityId: id, before: { fileCode: before.fileCode, ...beforeSnap }, after: afterSnap }, tx);
    })
    .catch((err) => {
      if (isDuplicateKey(err)) throw conflict("Another binder with the same category, period and volume was just saved. Use another volume.");
      throw err;
    });
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Archive, missing / found
// ---------------------------------------------------------------------------

const remarksSchema = z.object({ remarks: optionalTrimmed(500) });
const requiredRemarks = z.object({ remarks: trimmed(500) });
const placeSchema = z.object({ remarks: optionalTrimmed(500), locationId: z.number().int().positive().nullish() });

fileRoutes.post("/:id/archive", requirePermission("file.archive"), async (c) => {
  const id = idParam(c);
  const { remarks } = await parseBody(c, remarksSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  await db.transaction(async (tx) => {
    const file = await loadForChange(tx, principal, id, "file.archive");
    if (file.status === "ARCHIVED") return;
    if (file.status !== "AVAILABLE") throw invalid(`Only a binder that is on its shelf can be archived. This one is ${file.status.toLowerCase().replace("_", " ")}.`);
    await tx.update(files).set({ status: "ARCHIVED", archivedAt: new Date(), archivedBy: principal.userId, version: sql`${files.version} + 1` }).where(eq(files.id, id));
    await recordMovement(tx, principal, { fileId: id, movementType: "ARCHIVED", fromStatus: file.status, toStatus: "ARCHIVED", fromLocationId: file.currentLocationId, remarks });
    await writeAudit(actor, { action: "FILE_ARCHIVED", entityType: "file", entityId: id, before: { fileCode: file.fileCode, status: file.status }, remarks }, tx);
    await notifyHead(tx, "FILE_ARCHIVED", { title: `Binder archived: ${file.fileCode}`, body: `${principal.fullName} archived "${file.title}".${remarks ? ` Reason: ${remarks}` : ""}`, entityType: "file", entityId: id }, principal.userId);
  });
  return c.json({ ok: true });
});

/** Puts a binder back on a shelf: its old place, or a new one when that is gone or chosen. */
async function placeBack(tx: Tx, file: typeof files.$inferSelect, locationId: number | null | undefined) {
  const target = locationId ?? file.currentLocationId;
  if (!target) throw invalid("Choose where the binder is kept now.", { locationId: "Choose a location." });
  if (target === file.currentLocationId) {
    const [cur] = await tx.select({ archivedAt: storageLocations.archivedAt }).from(storageLocations).where(eq(storageLocations.id, target));
    if (cur?.archivedAt) throw invalid("Its last location is archived. Choose where the binder is kept now.", { locationId: "Choose a location." });
    return target;
  }
  return (await assertPlaceable(tx, target)).id;
}

fileRoutes.post("/:id/restore", requirePermission("file.archive"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, placeSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  await db.transaction(async (tx) => {
    const file = await loadForChange(tx, principal, id, "file.archive");
    if (file.status !== "ARCHIVED") return;
    const to = await placeBack(tx, file, body.locationId);
    await tx.update(files).set({ status: "AVAILABLE", archivedAt: null, archivedBy: null, currentLocationId: to, version: sql`${files.version} + 1` }).where(eq(files.id, id));
    await recordMovement(tx, principal, { fileId: id, movementType: "RESTORED", fromStatus: "ARCHIVED", toStatus: "AVAILABLE", fromLocationId: file.currentLocationId, toLocationId: to, remarks: body.remarks });
    await writeAudit(actor, { action: "FILE_RESTORED", entityType: "file", entityId: id, after: { fileCode: file.fileCode, locationId: to }, remarks: body.remarks }, tx);
  });
  return c.json({ ok: true });
});

fileRoutes.post("/:id/missing", requirePermission("file.mark_missing"), async (c) => {
  const id = idParam(c);
  const { remarks } = await parseBody(c, requiredRemarks);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  await db.transaction(async (tx) => {
    const file = await loadForChange(tx, principal, id, "file.mark_missing");
    if (file.status === "MISSING") return;
    if (file.status !== "AVAILABLE") throw invalid(`Only a binder that should be on its shelf can be marked missing. This one is ${file.status.toLowerCase().replace("_", " ")}.`);
    await tx.update(files).set({ status: "MISSING", version: sql`${files.version} + 1` }).where(eq(files.id, id));
    await recordMovement(tx, principal, { fileId: id, movementType: "MARKED_MISSING", fromStatus: file.status, toStatus: "MISSING", fromLocationId: file.currentLocationId, remarks });
    await writeAudit(actor, { action: "FILE_MARKED_MISSING", entityType: "file", entityId: id, before: { fileCode: file.fileCode, status: file.status }, remarks }, tx);
    await notifyHead(tx, "FILE_MARKED_MISSING", { title: `Binder missing: ${file.fileCode}`, body: `${principal.fullName} could not find "${file.title}". ${remarks}`, entityType: "file", entityId: id }, principal.userId);
  });
  return c.json({ ok: true });
});

fileRoutes.post("/:id/found", requirePermission("file.mark_missing"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, placeSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  await db.transaction(async (tx) => {
    const file = await loadForChange(tx, principal, id, "file.mark_missing");
    if (file.status !== "MISSING") return;
    const to = await placeBack(tx, file, body.locationId);
    await tx.update(files).set({ status: "AVAILABLE", currentLocationId: to, version: sql`${files.version} + 1` }).where(eq(files.id, id));
    await recordMovement(tx, principal, { fileId: id, movementType: "MARKED_FOUND", fromStatus: "MISSING", toStatus: "AVAILABLE", fromLocationId: file.currentLocationId, toLocationId: to, remarks: body.remarks });
    await writeAudit(actor, { action: "FILE_MARKED_FOUND", entityType: "file", entityId: id, after: { fileCode: file.fileCode, locationId: to }, remarks: body.remarks }, tx);
  });
  return c.json({ ok: true });
});
