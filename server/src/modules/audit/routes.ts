import { and, desc, eq, gte, like, lt, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { db } from "../../db/client";
import { auditLogs } from "../../db/schema";
import type { AppEnv } from "../../http/env";
import { requirePermission } from "../../http/middleware";
import { likeEscape, offsetOf, toPage } from "../../lib/pagination";
import { pageQuery, parseQuery } from "../../lib/validate";

/** Read-only view of the append-only audit trail (audit.view). */
export const auditRoutes = new Hono<AppEnv>();
auditRoutes.use("*", requirePermission("audit.view"));

/**
 * from/to are ISO timestamps computed by the app from the user's local
 * calendar days (the office is UTC+8), so "today" means the local day.
 * `to` is exclusive.
 */
const instant = z.iso.datetime({ offset: true });

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  action: z.string().trim().max(64).optional(),
  entityType: z.string().trim().max(48).optional(),
  entityId: z.string().trim().max(64).optional(),
  from: instant.optional(),
  to: instant.optional(),
  ...pageQuery,
});

auditRoutes.get("/", async (c) => {
  const q = parseQuery(c, listQuery);
  const where = and(
    q.q ? or(like(auditLogs.actorUsername, likeEscape(q.q)), like(auditLogs.remarks, likeEscape(q.q))) : undefined,
    q.action ? eq(auditLogs.action, q.action) : undefined,
    q.entityType ? eq(auditLogs.entityType, q.entityType) : undefined,
    q.entityId ? eq(auditLogs.entityId, q.entityId) : undefined,
    q.from ? gte(auditLogs.createdAt, new Date(q.from)) : undefined,
    q.to ? lt(auditLogs.createdAt, new Date(q.to)) : undefined,
  );
  const [items, [count]] = await Promise.all([
    db
      .select()
      .from(auditLogs)
      .where(where)
      .orderBy(desc(auditLogs.id))
      .limit(q.pageSize)
      .offset(offsetOf(q.page, q.pageSize)),
    db.select({ n: sql<number>`count(*)` }).from(auditLogs).where(where),
  ]);
  return c.json(toPage(items, Number(count?.n ?? 0), q.page, q.pageSize));
});

/** Distinct action names, for the filter dropdown. */
auditRoutes.get("/actions", async (c) => {
  const rows = await db.selectDistinct({ action: auditLogs.action }).from(auditLogs).orderBy(auditLogs.action);
  return c.json({ items: rows.map((r) => r.action) });
});
