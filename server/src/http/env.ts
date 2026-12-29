import type { Principal } from "../auth/principal";

export type RequestMeta = { ip: string | null; userAgent: string | null };

/** Per-request values available through c.get(...). */
export type AppEnv = {
  Variables: {
    meta: RequestMeta;
    principal: Principal;
  };
};

/** Who did something — passed to audit and history writers. */
export type Actor = { userId: number | null; username: string | null } & RequestMeta;

export const actorOf = (principal: Principal, meta: RequestMeta): Actor => ({
  userId: principal.userId,
  username: principal.username,
  ...meta,
});
