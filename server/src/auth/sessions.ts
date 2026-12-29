import { and, eq, gt, isNull, ne } from "drizzle-orm";

import { db, type Tx } from "../db/client";
import { sessions } from "../db/schema";
import type { RequestMeta } from "../http/env";
import { getSetting } from "../lib/settings";
import { newSessionToken, sha256Hex } from "../lib/tokens";

const TOUCH_INTERVAL_MS = 5 * 60_000;

/** Creates a session and returns the raw token (shown to the client once, never stored). */
export async function createSession(userId: number, meta: RequestMeta, tx?: Tx) {
  const hours = await getSetting<number>("security.session_hours", 12);
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + hours * 3_600_000);
  await (tx ?? db).insert(sessions).values({
    id: sha256Hex(token),
    userId,
    expiresAt,
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 255) ?? null,
  });
  return { token, expiresAt };
}

/** Returns the session for a raw token if it is valid, refreshing last_seen_at occasionally. */
export async function resolveSession(token: string) {
  const id = sha256Hex(token);
  const [s] = await db
    .select({ id: sessions.id, userId: sessions.userId, lastSeenAt: sessions.lastSeenAt })
    .from(sessions)
    .where(and(eq(sessions.id, id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())));
  if (!s) return null;
  if (Date.now() - s.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, id));
  }
  return { sessionId: s.id, userId: s.userId };
}

export async function revokeSession(sessionId: string) {
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId));
}

/** Signs a user out everywhere (optionally keeping the current session). */
export async function revokeUserSessions(userId: number, exceptSessionId?: string, tx?: Tx) {
  await (tx ?? db)
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        exceptSessionId ? ne(sessions.id, exceptSessionId) : undefined,
      ),
    );
}
