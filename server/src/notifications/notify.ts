import { and, eq, isNull, ne } from "drizzle-orm";

import type { Tx } from "../db/client";
import { notifications, permissions, rolePermissions, roles, userRoles, users } from "../db/schema";
import { getSetting } from "../lib/settings";

/** Events that may notify the FRSD Head (configured in notifications.head_events). */
export type HeadEvent =
  | "FILE_ARCHIVED"
  | "FILE_MARKED_MISSING"
  | "TRANSFER_CROSS_AREA"
  | "RESHUFFLE_APPLIED"
  | "ROLE_CHANGED"
  | "LOAN_OVERDUE";

/**
 * Notifies every active user holding a permission (e.g. everyone who can
 * review account requests). Used for work that is waiting on someone.
 */
export async function notifyPermissionHolders(
  tx: Tx,
  permissionCode: string,
  message: { type: string; title: string; body: string; entityType?: string; entityId?: string | number },
) {
  const recipients = await tx
    .selectDistinct({ id: users.id })
    .from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), isNull(userRoles.revokedAt)))
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(and(eq(permissions.code, permissionCode), eq(users.status, "ACTIVE"), isNull(users.deletedAt)));
  if (!recipients.length) return;
  await tx.insert(notifications).values(
    recipients.map((r) => ({
      recipientUserId: r.id,
      type: message.type,
      title: message.title,
      body: message.body,
      entityType: message.entityType ?? null,
      entityId: message.entityId != null ? String(message.entityId) : null,
    })),
  );
}

/**
 * Replaces approvals: sensitive operations go through immediately, and every
 * active Super Administrator is notified with the details. The actor is not
 * notified of their own action.
 */
export async function notifyHead(
  tx: Tx,
  event: HeadEvent,
  message: { title: string; body: string; entityType?: string; entityId?: string | number },
  actorUserId: number | null,
) {
  const enabled = await getSetting<string[]>("notifications.head_events", []);
  if (!enabled.includes(event)) return;

  const heads = await tx
    .selectDistinct({ id: users.id })
    .from(users)
    .innerJoin(userRoles, and(eq(userRoles.userId, users.id), isNull(userRoles.revokedAt)))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(
      and(
        eq(roles.code, "SUPER_ADMIN"),
        eq(users.status, "ACTIVE"),
        isNull(users.deletedAt),
        actorUserId ? ne(users.id, actorUserId) : undefined,
      ),
    );
  if (!heads.length) return;

  await tx.insert(notifications).values(
    heads.map((h) => ({
      recipientUserId: h.id,
      type: event,
      title: message.title,
      body: message.body,
      entityType: message.entityType ?? null,
      entityId: message.entityId != null ? String(message.entityId) : null,
    })),
  );
}
