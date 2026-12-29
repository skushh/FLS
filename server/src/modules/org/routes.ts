import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { writeAudit } from "../../audit/audit";
import { db } from "../../db/client";
import { departments, divisions, subOffices } from "../../db/schema";
import { actorOf, type AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { conflict, isDuplicateKey, notFound } from "../../lib/errors";
import { idParam, parseBody, trimmed } from "../../lib/validate";

/**
 * Organization lookups used by dropdowns everywhere (any signed-in user), and
 * department management (employee.manage) for borrowers outside FRSD.
 */
export const orgRoutes = new Hono<AppEnv>();

orgRoutes.get("/departments", async (c) => {
  const rows = await db.select().from(departments).orderBy(asc(departments.name));
  return c.json({ items: rows });
});

orgRoutes.get("/divisions", async (c) => {
  const rows = await db.select().from(divisions).orderBy(asc(divisions.name));
  return c.json({ items: rows });
});

orgRoutes.get("/sub-offices", async (c) => {
  const rows = await db.select().from(subOffices).orderBy(asc(subOffices.sortOrder));
  return c.json({ items: rows });
});

const departmentSchema = z.object({
  code: trimmed(16).transform((v) => v.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9-]+$/, "Use letters, numbers and dashes only.")),
  name: trimmed(120),
});

orgRoutes.post("/departments", requirePermission("employee.manage"), async (c) => {
  const body = await parseBody(c, departmentSchema);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  try {
    const id = await db.transaction(async (tx) => {
      const [res] = await tx.insert(departments).values(body);
      await writeAudit(actor, { action: "DEPARTMENT_CREATED", entityType: "department", entityId: res.insertId, after: body }, tx);
      return res.insertId;
    });
    return c.json({ id }, 201);
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict("A department with this code already exists.", { code: "Already used." });
    throw err;
  }
});

const departmentUpdateSchema = z.object({ name: trimmed(120).optional(), isActive: z.boolean().optional() });

orgRoutes.patch("/departments/:id", requirePermission("employee.manage"), async (c) => {
  const id = idParam(c);
  const body = await parseBody(c, departmentUpdateSchema);
  const actor = actorOf(c.get("principal"), c.get("meta"));
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(departments).where(eq(departments.id, id)).for("update");
    if (!before) throw notFound("Department");
    await tx.update(departments).set(body).where(eq(departments.id, id));
    await writeAudit(
      actor,
      {
        action: "DEPARTMENT_UPDATED",
        entityType: "department",
        entityId: id,
        before: { name: before.name, isActive: before.isActive },
        after: body,
      },
      tx,
    );
  });
  return c.json({ ok: true });
});
