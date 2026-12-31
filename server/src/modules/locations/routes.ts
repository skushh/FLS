import { and, asc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { writeAudit } from "../../audit/audit";
import { db, type Tx } from "../../db/client";
import { files, locationTypeRules, locationTypes, storageLocations } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, invalid, isDuplicateKey, notFound } from "../../lib/errors";
import { idParam, optionalTrimmed, parseBody, parseQuery, trimmed } from "../../lib/validate";

/**
 * Physical storage, usually Room → Shelf → Row (also Storage Area, Cabinet, Box, Folder), one
 * tree for the whole department. Which level may sit inside which comes from
 * location_type_rules, so the office can add levels without code changes.
 *
 * Read: location.view or location.manage. Write: location.manage.
 * A location that was never used (nothing inside, no binder ever kept there)
 * can be deleted, e.g. one added by mistake. Anything with history is archived
 * instead, so binder histories always point at a real place.
 */
export const locationRoutes = new Hono<AppEnv>();

const code = trimmed(32)
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]*$/, "Use letters, numbers and dashes only."));

/** Escapes LIKE wildcards so a path is matched literally. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

const canRead = requirePermission("location.view", "location.manage");
const canWrite = requirePermission("location.manage");

async function loadLocation(tx: Tx, id: number) {
  const [row] = await tx.select().from(storageLocations).where(eq(storageLocations.id, id)).for("update");
  if (!row) throw notFound("Location");
  return row;
}

/** Binders whose current location is exactly this one. */
async function filesAt(tx: Tx | typeof db, ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const rows = await tx
    .select({ locationId: files.currentLocationId, n: sql<number>`count(*)` })
    .from(files)
    .where(inArray(files.currentLocationId, ids))
    .groupBy(files.currentLocationId);
  return new Map(rows.map((r) => [r.locationId!, Number(r.n)]));
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

locationRoutes.get("/types", canRead, async (c) => {
  const [types, rules] = await Promise.all([
    db.select().from(locationTypes).orderBy(asc(locationTypes.level)),
    db.select().from(locationTypeRules),
  ]);
  const items = types.map((t) => ({
    ...t,
    parentTypeIds: rules.filter((r) => r.childTypeId === t.id).map((r) => r.parentTypeId),
  }));
  return c.json({ items });
});

const listQuery = z.object({
  includeArchived: z.enum(["true", "false"]).default("false"),
  q: z.string().trim().max(100).optional(),
});

locationRoutes.get("/", canRead, async (c) => {
  const q = parseQuery(c, listQuery);
  const rows = await db
    .select({
      id: storageLocations.id,
      parentId: storageLocations.parentId,
      typeId: storageLocations.typeId,
      typeCode: locationTypes.code,
      typeName: locationTypes.name,
      canHoldFiles: locationTypes.canHoldFiles,
      code: storageLocations.code,
      name: storageLocations.name,
      path: storageLocations.path,
      depth: storageLocations.depth,
      capacity: storageLocations.capacity,
      description: storageLocations.description,
      sortOrder: storageLocations.sortOrder,
      archivedAt: storageLocations.archivedAt,
    })
    .from(storageLocations)
    .innerJoin(locationTypes, eq(locationTypes.id, storageLocations.typeId))
    .where(and(q.includeArchived === "true" ? undefined : isNull(storageLocations.archivedAt)))
    .orderBy(asc(storageLocations.path));
  const counts = await filesAt(db, rows.map((r) => r.id));
  return c.json({ items: rows.map((r) => ({ ...r, fileCount: counts.get(r.id) ?? 0 })) });
});

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

const createSchema = z.object({
  typeId: z.number().int().positive(),
  parentId: z.number().int().positive().nullish(),
  code,
  name: trimmed(120),
  capacity: z.number().int().min(1).max(100000).nullish(),
  description: optionalTrimmed(2000),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

/** May a location of `typeId` be placed under `parent` (or at the top)? */
async function checkPlacement(tx: Tx, typeId: number, parent: typeof storageLocations.$inferSelect | null) {
  const [type] = await tx.select().from(locationTypes).where(eq(locationTypes.id, typeId));
  if (!type) throw invalid("Choose a valid location type.", { typeId: "Choose a valid type." });
  if (!parent) {
    if (!type.isRoot) throw invalid(`A ${type.name} must be placed inside another location.`, { parentId: "Choose where it is." });
    return type;
  }
  if (parent.archivedAt) throw invalid("That location is archived. Restore it first.", { parentId: "Archived." });
  const [rule] = await tx
    .select()
    .from(locationTypeRules)
    .where(and(eq(locationTypeRules.childTypeId, typeId), eq(locationTypeRules.parentTypeId, parent.typeId)));
  if (!rule) {
    const [parentType] = await tx.select({ name: locationTypes.name }).from(locationTypes).where(eq(locationTypes.id, parent.typeId));
    throw invalid(`A ${type.name} cannot be placed inside a ${parentType?.name ?? "location"} of this kind.`, { typeId: "Not allowed here." });
  }
  return type;
}

locationRoutes.post("/", canWrite, async (c) => {
  const body = await parseBody(c, createSchema);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  try {
    const id = await db.transaction(async (tx) => {
      const parent = body.parentId ? await loadLocation(tx, body.parentId) : null;
      await checkPlacement(tx, body.typeId, parent);
      const values = {
        typeId: body.typeId,
        parentId: parent?.id ?? null,
        code: body.code,
        name: body.name,
        path: parent ? `${parent.path}/${body.code}` : body.code,
        depth: parent ? parent.depth + 1 : 0,
        capacity: body.capacity ?? null,
        description: body.description ?? null,
        sortOrder: body.sortOrder ?? 0,
      };
      const [res] = await tx.insert(storageLocations).values(values);
      await writeAudit(actor, { action: "LOCATION_CREATED", entityType: "location", entityId: res.insertId, after: values }, tx);
      return res.insertId;
    });
    return c.json({ id }, 201);
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("This code is already used inside the same location.", { code: "Already used here." });
    throw err;
  }
});

const updateSchema = z.object({
  code: code.optional(),
  name: trimmed(120).optional(),
  capacity: z.number().int().min(1).max(100000).nullish(),
  description: optionalTrimmed(2000),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

locationRoutes.patch("/:id", canWrite, async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, updateSchema);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  try {
    await db.transaction(async (tx) => {
      const before = await loadLocation(tx, id);
      if (before.archivedAt) throw invalid("Restore this location before editing it.");

      if (body.capacity != null) {
        const here = (await filesAt(tx, [id])).get(id) ?? 0;
        if (body.capacity < here) {
          throw invalid(`${here} binders are already here, so the capacity cannot be lower than ${here}.`, { capacity: `At least ${here}.` });
        }
      }

      const changes: Partial<typeof storageLocations.$inferInsert> = {};
      if (body.name !== undefined) changes.name = body.name;
      if (body.capacity !== undefined) changes.capacity = body.capacity;
      if (body.description !== undefined) changes.description = body.description;
      if (body.sortOrder !== undefined) changes.sortOrder = body.sortOrder;

      // A new code changes this location's address and every address inside it.
      if (body.code !== undefined && body.code !== before.code) {
        const parentPath = before.path.slice(0, before.path.length - before.code.length);
        const newPath = `${parentPath}${body.code}`;
        changes.code = body.code;
        changes.path = newPath;
        await tx
          .update(storageLocations)
          .set({ path: sql`concat(${newPath}, substring(${storageLocations.path}, ${before.path.length + 1}))` })
          .where(like(storageLocations.path, `${escapeLike(before.path)}/%`)); // starts with "<old path>/"
      }
      if (!Object.keys(changes).length) return;
      await tx.update(storageLocations).set(changes).where(eq(storageLocations.id, id));
      const beforeSnap = Object.fromEntries(Object.keys(changes).map((k) => [k, before[k as keyof typeof before]]));
      await writeAudit(actor, { action: "LOCATION_UPDATED", entityType: "location", entityId: id, before: beforeSnap, after: changes }, tx);
    });
    return c.json({ ok: true });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("This code is already used inside the same location.", { code: "Already used here." });
    throw err;
  }
});

const remarksSchema = z.object({ remarks: optionalTrimmed(500) });

locationRoutes.post("/:id/archive", canWrite, async (c) => {
  const id = idParam(c);
  const { remarks } = await parseBody(c, remarksSchema);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  await db.transaction(async (tx) => {
    const loc = await loadLocation(tx, id);
    if (loc.archivedAt) return;
    const [child] = await tx
      .select({ id: storageLocations.id })
      .from(storageLocations)
      .where(and(eq(storageLocations.parentId, id), isNull(storageLocations.archivedAt)))
      .limit(1);
    if (child) throw invalid("Archive or empty the locations inside it first.");
    const here = (await filesAt(tx, [id])).get(id) ?? 0;
    if (here > 0) throw invalid(`${here} binder${here === 1 ? " is" : "s are"} still here. Transfer them before archiving this location.`);
    await tx.update(storageLocations).set({ archivedAt: new Date() }).where(eq(storageLocations.id, id));
    await writeAudit(actor, { action: "LOCATION_ARCHIVED", entityType: "location", entityId: id, before: { path: loc.path, name: loc.name }, remarks }, tx);
  });
  return c.json({ ok: true });
});

/** MySQL refuses the delete when any record (binder, history, loan, transfer) still points here. */
const isReferenced = (err: unknown) => (err as { code?: string; cause?: { code?: string } })?.code === "ER_ROW_IS_REFERENCED_2" || (err as { cause?: { code?: string } })?.cause?.code === "ER_ROW_IS_REFERENCED_2";

locationRoutes.delete("/:id", canWrite, async (c) => {
  const id = idParam(c);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  await db
    .transaction(async (tx) => {
      const loc = await loadLocation(tx, id);
      const [child] = await tx.select({ id: storageLocations.id }).from(storageLocations).where(eq(storageLocations.parentId, id)).limit(1);
      if (child) throw invalid("Delete the locations inside it first.");
      const here = (await filesAt(tx, [id])).get(id) ?? 0;
      if (here > 0) throw invalid(`${here} binder${here === 1 ? " is" : "s are"} kept here, so it cannot be deleted.`);
      await tx.delete(storageLocations).where(eq(storageLocations.id, id));
      await writeAudit(actor, { action: "LOCATION_DELETED", entityType: "location", entityId: id, before: { path: loc.path, name: loc.name, typeId: loc.typeId } }, tx);
    })
    .catch((err) => {
      if (isReferenced(err)) throw conflict("Binders were kept here before, so their history points to this location. Archive it instead of deleting it.");
      throw err;
    });
  return c.json({ ok: true });
});

locationRoutes.post("/:id/restore", canWrite, async (c) => {
  const id = idParam(c);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  await db.transaction(async (tx) => {
    const loc = await loadLocation(tx, id);
    if (!loc.archivedAt) return;
    if (loc.parentId) {
      const parent = await loadLocation(tx, loc.parentId);
      if (parent.archivedAt) throw invalid(`Restore "${parent.name}" first.`);
    }
    await tx.update(storageLocations).set({ archivedAt: null }).where(eq(storageLocations.id, id));
    await writeAudit(actor, { action: "LOCATION_RESTORED", entityType: "location", entityId: id, after: { path: loc.path, name: loc.name } }, tx);
  });
  return c.json({ ok: true });
});

