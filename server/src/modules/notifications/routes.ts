import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { db } from "../../db/client";
import { notifications } from "../../db/schema";
import type { AppEnv } from "../../http/env";
import { notFound } from "../../lib/errors";
import { idParam, pageQuery, parseQuery } from "../../lib/validate";
import { offsetOf, toPage } from "../../lib/pagination";

/** The signed-in user's own notifications. Nobody can read another user's. */
export const notificationRoutes = new Hono<AppEnv>();

notificationRoutes.get("/", async (c) => {
  const userId = c.get("principal").userId;
  const q = parseQuery(c, z.object({ unread: z.enum(["true", "false"]).optional(), ...pageQuery }));
  const where = and(eq(notifications.recipientUserId, userId), q.unread === "true" ? isNull(notifications.readAt) : undefined);
  const [items, [count], [unread]] = await Promise.all([
    db.select().from(notifications).where(where).orderBy(desc(notifications.id)).limit(q.pageSize).offset(offsetOf(q.page, q.pageSize)),
    db.select({ n: sql<number>`count(*)` }).from(notifications).where(where),
    db
      .select({ n: sql<number>`count(*)` })
      .from(notifications)
      .where(and(eq(notifications.recipientUserId, userId), isNull(notifications.readAt))),
  ]);
  return c.json({ ...toPage(items, Number(count?.n ?? 0), q.page, q.pageSize), unreadCount: Number(unread?.n ?? 0) });
});

notificationRoutes.post("/:id/read", async (c) => {
  const id = idParam(c);
  const userId = c.get("principal").userId;
  const [res] = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, userId), isNull(notifications.readAt)));
  if (res.affectedRows === 0) {
    const [exists] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, userId)));
    if (!exists) throw notFound("Notification");
  }
  return c.json({ ok: true });
});

notificationRoutes.post("/read-all", async (c) => {
  const userId = c.get("principal").userId;
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.recipientUserId, userId), isNull(notifications.readAt)));
  return c.json({ ok: true });
});
