import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { CATEGORY_FIELD_TYPES, PERIOD_GRANULARITIES } from "../../../../shared/domain";
import { writeAudit } from "../../audit/audit";
import { divisionScope } from "../../auth/principal";
import { db, type Tx } from "../../db/client";
import { categories, categoryFields, divisions, files } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, forbidden, invalid, isDuplicateKey, notFound } from "../../lib/errors";
import { idParam, optionalTrimmed, parseBody, parseQuery, trimmed } from "../../lib/validate";
import type { Principal } from "../../auth/principal";

/**
 * Categories and subcategories (any depth), plus the extra fields each one asks
 * for when a binder is registered. Subcategories inherit their parent's fields.
 *
 * Read: any signed-in user (the file registry and its filters need the tree).
 * Write: category.manage, limited to the divisions the role is scoped to.
 *
 * Nothing is ever deleted: categories and fields are archived, so binders that
 * already use them keep their meaning and history.
 */
export const categoryRoutes = new Hono<AppEnv>();

const code = (max: number) =>
  trimmed(max)
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]*$/, "Use letters, numbers and dashes only."));

function assertDivisionAccess(p: Principal, divisionId: number) {
  const scope = divisionScope(p, "category.manage");
  if (scope !== "ALL" && !scope.includes(divisionId)) {
    throw forbidden("You can only manage categories in your own division.");
  }
}

/** Number of registered binders per category (archived binders included: they still use it). */
async function fileCounts(tx: Tx | typeof db, ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const rows = await tx
    .select({ categoryId: files.categoryId, n: sql<number>`count(*)` })
    .from(files)
    .where(inArray(files.categoryId, ids))
    .groupBy(files.categoryId);
  return new Map(rows.map((r) => [r.categoryId, Number(r.n)]));
}

async function loadCategory(tx: Tx, id: number) {
  const [row] = await tx.select().from(categories).where(eq(categories.id, id)).for("update");
  if (!row) throw notFound("Category");
  return row;
}

/** Keys of the active fields on a category and all its ancestors. */
async function inheritedFieldKeys(tx: Tx, categoryId: number | null) {
  const keys = new Set<string>();
  let id = categoryId;
  for (let depth = 0; id && depth < 16; depth++) {
    const fields = await tx
      .select({ key: categoryFields.fieldKey })
      .from(categoryFields)
      .where(and(eq(categoryFields.categoryId, id), isNull(categoryFields.archivedAt)));
    fields.forEach((f) => keys.add(f.key));
    const [cat] = await tx.select({ parentId: categories.parentId }).from(categories).where(eq(categories.id, id));
    id = cat?.parentId ?? null;
  }
  return keys;
}

/** Keys of the active fields on every subcategory below a category. */
async function descendantFieldKeys(tx: Tx, categoryId: number) {
  const keys = new Set<string>();
  let level = [categoryId];
  for (let depth = 0; level.length && depth < 16; depth++) {
    const children = await tx.select({ id: categories.id }).from(categories).where(inArray(categories.parentId, level));
    level = children.map((c) => c.id);
    if (!level.length) break;
    const fields = await tx
      .select({ key: categoryFields.fieldKey })
      .from(categoryFields)
      .where(and(inArray(categoryFields.categoryId, level), isNull(categoryFields.archivedAt)));
    fields.forEach((f) => keys.add(f.key));
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

const listQuery = z.object({
  divisionId: z.coerce.number().int().positive().optional(),
  includeArchived: z.enum(["true", "false"]).default("false"),
});

categoryRoutes.get("/", async (c) => {
  const q = parseQuery(c, listQuery);
  const withArchived = q.includeArchived === "true";
  const rows = await db
    .select({
      id: categories.id,
      divisionId: categories.divisionId,
      divisionName: divisions.name,
      parentId: categories.parentId,
      code: categories.code,
      name: categories.name,
      description: categories.description,
      requiresSubOffice: categories.requiresSubOffice,
      periodGranularity: categories.periodGranularity,
      sortOrder: categories.sortOrder,
      archivedAt: categories.archivedAt,
      updatedAt: categories.updatedAt,
    })
    .from(categories)
    .innerJoin(divisions, eq(divisions.id, categories.divisionId))
    .where(and(q.divisionId ? eq(categories.divisionId, q.divisionId) : undefined, withArchived ? undefined : isNull(categories.archivedAt)))
    .orderBy(asc(divisions.name), asc(categories.sortOrder), asc(categories.name));

  const ids = rows.map((r) => r.id);
  const [counts, fields] = await Promise.all([
    fileCounts(db, ids),
    ids.length
      ? db
          .select()
          .from(categoryFields)
          .where(and(inArray(categoryFields.categoryId, ids), withArchived ? undefined : isNull(categoryFields.archivedAt)))
          .orderBy(asc(categoryFields.sortOrder), asc(categoryFields.id))
      : Promise.resolve([]),
  ]);

  const items = rows.map((r) => ({
    ...r,
    fileCount: counts.get(r.id) ?? 0,
    fields: fields
      .filter((f) => f.categoryId === r.id)
      .map((f) => ({
        id: f.id,
        fieldKey: f.fieldKey,
        label: f.label,
        fieldType: f.fieldType,
        isRequired: f.isRequired,
        options: f.options,
        sortOrder: f.sortOrder,
        archivedAt: f.archivedAt,
      })),
  }));
  return c.json({ items });
});

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const createSchema = z.object({
  divisionId: z.number().int().positive(),
  parentId: z.number().int().positive().nullish(),
  code: code(32),
  name: trimmed(160),
  description: optionalTrimmed(2000),
  requiresSubOffice: z.boolean().optional(),
  periodGranularity: z.enum(PERIOD_GRANULARITIES).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

categoryRoutes.post("/", requirePermission("category.manage"), async (c) => {
  const body = await parseBody(c, createSchema);
  const principal = c.get("principal");
  assertDivisionAccess(principal, body.divisionId);
  const actor = actorOf(principal, c.get("meta"));

  try {
    const id = await db.transaction(async (tx) => {
      const [division] = await tx.select({ id: divisions.id }).from(divisions).where(eq(divisions.id, body.divisionId));
      if (!division) throw invalid("Choose a valid division.", { divisionId: "Choose a valid division." });

      let parent: typeof categories.$inferSelect | undefined;
      if (body.parentId) {
        parent = await loadCategory(tx, body.parentId);
        if (parent.divisionId !== body.divisionId) {
          throw invalid("A subcategory must be in the same division as its parent.", { parentId: "Different division." });
        }
        if (parent.archivedAt) throw invalid("The parent category is archived. Restore it first.", { parentId: "Archived." });
      }

      // A new subcategory starts with its parent's binder rules unless told otherwise.
      const values = {
        divisionId: body.divisionId,
        parentId: body.parentId ?? null,
        code: body.code,
        name: body.name,
        description: body.description ?? null,
        requiresSubOffice: body.requiresSubOffice ?? parent?.requiresSubOffice ?? false,
        periodGranularity: body.periodGranularity ?? parent?.periodGranularity ?? "NONE",
        sortOrder: body.sortOrder ?? 0,
      };
      const [res] = await tx.insert(categories).values(values);
      await writeAudit(actor, { action: "CATEGORY_CREATED", entityType: "category", entityId: res.insertId, after: values }, tx);
      return res.insertId;
    });
    return c.json({ id }, 201);
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("This code is already used at this level of the division.", { code: "Already used." });
    throw err;
  }
});

const updateSchema = createSchema.omit({ divisionId: true, parentId: true }).partial();

categoryRoutes.patch("/:id", requirePermission("category.manage"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, updateSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));

  try {
    await db.transaction(async (tx) => {
      const before = await loadCategory(tx, id);
      assertDivisionAccess(principal, before.divisionId);
      if (before.archivedAt) throw invalid("Restore this category before editing it.");

      // Binders already registered depend on these: their codes, labels and
      // period keys were built from them. Changing them would orphan the binders.
      const count = (await fileCounts(tx, [id])).get(id) ?? 0;
      if (count > 0) {
        const locked: Record<string, string> = {};
        if (body.code !== undefined && body.code !== before.code) locked.code = "Cannot change: binders use this code.";
        if (body.periodGranularity !== undefined && body.periodGranularity !== before.periodGranularity) {
          locked.periodGranularity = "Cannot change: binders are filed by this period.";
        }
        if (body.requiresSubOffice !== undefined && body.requiresSubOffice !== before.requiresSubOffice) {
          locked.requiresSubOffice = "Cannot change: binders are already registered.";
        }
        if (Object.keys(locked).length) {
          throw invalid(`${count} binder${count === 1 ? " is" : "s are"} registered under this category, so its code and filing rules are locked.`, locked);
        }
      }

      const changes = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
      if (!Object.keys(changes).length) return;
      await tx.update(categories).set(changes).where(eq(categories.id, id));
      const beforeSnap = Object.fromEntries(Object.keys(changes).map((k) => [k, before[k as keyof typeof before]]));
      await writeAudit(actor, { action: "CATEGORY_UPDATED", entityType: "category", entityId: id, before: beforeSnap, after: changes }, tx);
    });
    return c.json({ ok: true });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("This code is already used at this level of the division.", { code: "Already used." });
    throw err;
  }
});

const remarksSchema = z.object({ remarks: optionalTrimmed(500) });

categoryRoutes.post("/:id/archive", requirePermission("category.manage"), async (c) => {
  const id = idParam(c);
  const { remarks } = await parseBody(c, remarksSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));

  await db.transaction(async (tx) => {
    const cat = await loadCategory(tx, id);
    assertDivisionAccess(principal, cat.divisionId);
    if (cat.archivedAt) return;
    const [child] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.parentId, id), isNull(categories.archivedAt)))
      .limit(1);
    if (child) throw invalid("Archive its subcategories first.");
    await tx.update(categories).set({ archivedAt: new Date() }).where(eq(categories.id, id));
    await writeAudit(actor, { action: "CATEGORY_ARCHIVED", entityType: "category", entityId: id, before: { code: cat.code, name: cat.name }, remarks }, tx);
  });
  return c.json({ ok: true });
});

categoryRoutes.post("/:id/restore", requirePermission("category.manage"), async (c) => {
  const id = idParam(c);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));

  await db.transaction(async (tx) => {
    const cat = await loadCategory(tx, id);
    assertDivisionAccess(principal, cat.divisionId);
    if (!cat.archivedAt) return;
    if (cat.parentId) {
      const parent = await loadCategory(tx, cat.parentId);
      if (parent.archivedAt) throw invalid(`Restore the parent category "${parent.name}" first.`);
    }
    await tx.update(categories).set({ archivedAt: null }).where(eq(categories.id, id));
    await writeAudit(actor, { action: "CATEGORY_RESTORED", entityType: "category", entityId: id, after: { code: cat.code, name: cat.name } }, tx);
  });
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Category fields
// ---------------------------------------------------------------------------

const fieldOptions = z
  .object({
    choices: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
  })
  .nullish();

const fieldCreateSchema = z.object({
  label: trimmed(120),
  fieldKey: z
    .string()
    .trim()
    .max(48)
    .regex(/^[a-z][a-z0-9_]*$/, "Use lowercase letters, numbers and underscores, starting with a letter.")
    .optional(),
  fieldType: z.enum(CATEGORY_FIELD_TYPES),
  isRequired: z.boolean().default(false),
  options: fieldOptions,
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

/** "Check No. range" → "check_no_range" */
const keyFromLabel = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "f_$1")
    .slice(0, 48) || "field";

function checkOptions(type: (typeof CATEGORY_FIELD_TYPES)[number], options: z.infer<typeof fieldOptions>) {
  if (type === "SELECT") {
    const choices = [...new Set(options?.choices ?? [])];
    if (!choices.length) throw invalid("A choice list needs at least one choice.", { options: "Add at least one choice." });
    return { choices };
  }
  if (type === "NUMBER" && options && (options.min !== undefined || options.max !== undefined)) {
    if (options.min !== undefined && options.max !== undefined && options.min > options.max) {
      throw invalid("The minimum is larger than the maximum.", { options: "Minimum is larger than maximum." });
    }
    return { min: options.min, max: options.max };
  }
  return null;
}

categoryRoutes.post("/:id/fields", requirePermission("category.manage"), async (c) => {
  const categoryId = idParam(c);
  const body = await parseBody(c, fieldCreateSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));

  try {
    const id = await db.transaction(async (tx) => {
      const cat = await loadCategory(tx, categoryId);
      assertDivisionAccess(principal, cat.divisionId);
      if (cat.archivedAt) throw invalid("Restore this category before adding fields.");

      const fieldKey = body.fieldKey ?? keyFromLabel(body.label);
      if ((await inheritedFieldKeys(tx, cat.parentId)).has(fieldKey)) {
        throw conflict("A parent category already has a field with this key; subcategories inherit it.", { fieldKey: "Inherited from a parent." });
      }
      if ((await descendantFieldKeys(tx, categoryId)).has(fieldKey)) {
        throw conflict("A subcategory already has a field with this key. Archive it there first.", { fieldKey: "Used by a subcategory." });
      }
      const values = {
        categoryId,
        fieldKey,
        label: body.label,
        fieldType: body.fieldType,
        isRequired: body.isRequired,
        options: checkOptions(body.fieldType, body.options),
        sortOrder: body.sortOrder ?? 0,
      };
      const [res] = await tx.insert(categoryFields).values(values);
      await writeAudit(actor, { action: "CATEGORY_FIELD_ADDED", entityType: "category", entityId: categoryId, after: values }, tx);
      return res.insertId;
    });
    return c.json({ id }, 201);
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("This category already has a field with this key.", { fieldKey: "Already used." });
    throw err;
  }
});

// The type and key are fixed once created: binders store their values under the key.
const fieldUpdateSchema = z.object({
  label: trimmed(120).optional(),
  isRequired: z.boolean().optional(),
  options: fieldOptions,
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

async function loadField(tx: Tx, principal: Principal, fieldId: number) {
  const [field] = await tx.select().from(categoryFields).where(eq(categoryFields.id, fieldId)).for("update");
  if (!field) throw notFound("Field");
  const cat = await loadCategory(tx, field.categoryId);
  assertDivisionAccess(principal, cat.divisionId);
  return field;
}

categoryRoutes.patch("/fields/:id", requirePermission("category.manage"), async (c) => {
  const fieldId = idParam(c);
  const body = await parseBody(c, fieldUpdateSchema);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));

  await db.transaction(async (tx) => {
    const before = await loadField(tx, principal, fieldId);
    if (before.archivedAt) throw invalid("Restore this field before editing it.");
    const changes: Partial<typeof categoryFields.$inferInsert> = {};
    if (body.label !== undefined) changes.label = body.label;
    if (body.isRequired !== undefined) changes.isRequired = body.isRequired;
    if (body.sortOrder !== undefined) changes.sortOrder = body.sortOrder;
    if (body.options !== undefined) changes.options = checkOptions(before.fieldType, body.options);
    if (!Object.keys(changes).length) return;
    await tx.update(categoryFields).set(changes).where(eq(categoryFields.id, fieldId));
    const beforeSnap = Object.fromEntries(Object.keys(changes).map((k) => [k, before[k as keyof typeof before]]));
    await writeAudit(
      actor,
      { action: "CATEGORY_FIELD_UPDATED", entityType: "category", entityId: before.categoryId, before: { fieldKey: before.fieldKey, ...beforeSnap }, after: { fieldKey: before.fieldKey, ...changes } },
      tx,
    );
  });
  return c.json({ ok: true });
});

categoryRoutes.post("/fields/:id/archive", requirePermission("category.manage"), async (c) => {
  const fieldId = idParam(c);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  await db.transaction(async (tx) => {
    const field = await loadField(tx, principal, fieldId);
    if (field.archivedAt) return;
    await tx.update(categoryFields).set({ archivedAt: new Date() }).where(eq(categoryFields.id, fieldId));
    await writeAudit(actor, { action: "CATEGORY_FIELD_ARCHIVED", entityType: "category", entityId: field.categoryId, before: { fieldKey: field.fieldKey, label: field.label } }, tx);
  });
  return c.json({ ok: true });
});

categoryRoutes.post("/fields/:id/restore", requirePermission("category.manage"), async (c) => {
  const fieldId = idParam(c);
  const principal = c.get("principal");
  const actor = actorOf(principal, c.get("meta"));
  await db.transaction(async (tx) => {
    const field = await loadField(tx, principal, fieldId);
    if (!field.archivedAt) return;
    const cat = await loadCategory(tx, field.categoryId);
    if ((await inheritedFieldKeys(tx, cat.parentId)).has(field.fieldKey)) {
      throw conflict("A parent category now has a field with this key, so this one cannot come back.");
    }
    await tx.update(categoryFields).set({ archivedAt: null }).where(eq(categoryFields.id, fieldId));
    await writeAudit(actor, { action: "CATEGORY_FIELD_RESTORED", entityType: "category", entityId: field.categoryId, after: { fieldKey: field.fieldKey, label: field.label } }, tx);
  });
  return c.json({ ok: true });
});
