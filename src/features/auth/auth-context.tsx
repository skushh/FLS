import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, use, useCallback, useEffect, useMemo, type PropsWithChildren } from "react";

import type { PermissionKey } from "@shared/permissions";
import { api, ApiError, setAuthErrorListener } from "@/lib/api";
import { tokenStore } from "@/lib/token-store";

export type SessionUser = {
  id: number;
  username: string;
  employeeId: number;
  fullName: string;
  mustChangePassword: boolean;
  roles: { code: string; name: string; scopeType: string; scopeId: number }[];
  permissions: PermissionKey[];
  maxRank: number;
  isTop: boolean;
};

/** Mirrors the server rule: grant a role only below your own rank, unless you are the top role. */
export const canGrantRank = (user: SessionUser | null, rank: number) => !!user && (user.isTop || rank < user.maxRank);

type Status = "loading" | "signedOut" | "signedIn";

type AuthValue = {
  status: Status;
  user: SessionUser | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  /** UI convenience only — the server re-checks every permission. */
  can: (...keys: PermissionKey[]) => boolean;
};

const AuthContext = createContext<AuthValue | null>(null);
const SESSION_KEY = ["session"] as const;

export function useAuth() {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

/** Current session from the server (cookie on web, secure-store token on native); null when signed out. */
async function fetchSession(): Promise<SessionUser | null> {
  try {
    return (await api.get<{ user: SessionUser }>("/auth/me")).user;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.code === "NETWORK")) return null;
    throw err;
  }
}

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: Infinity, retry: false });

  /**
   * Drops every other cached query (never show one user's data to the next)
   * and sets the session. The session entry itself is updated in place, not
   * removed: removing it while the start-up check is in flight would leave the
   * screen subscribed to a query that never finishes ("Checking session…" forever).
   */
  const resetTo = useCallback(
    (user: SessionUser | null) => {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
      queryClient.setQueryData(SESSION_KEY, user);
    },
    [queryClient],
  );

  const clearLocal = useCallback(async () => {
    await tokenStore.clear();
    resetTo(null);
  }, [resetTo]);

  const refresh = useCallback(async () => {
    await queryClient.fetchQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: 0 });
  }, [queryClient]);

  // React to an expired session or a forced password change from any request.
  useEffect(() => {
    setAuthErrorListener((error) => {
      if (error.status === 401) void clearLocal();
      else if (error.code === "PASSWORD_CHANGE_REQUIRED") void refresh();
    });
    return () => setAuthErrorListener(null);
  }, [clearLocal, refresh]);

  const signIn = useCallback(
    async (username: string, password: string) => {
      const res = await api.post<{ user: SessionUser; token?: string }>("/auth/login", { username, password });
      if (res.token) await tokenStore.set(res.token);
      resetTo(res.user);
    },
    [resetTo],
  );

  const signOut = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // Signing out locally still matters if the server is unreachable.
    }
    await clearLocal();
  }, [clearLocal]);

  const user = session.data ?? null;
  const status: Status = session.isPending ? "loading" : user ? "signedIn" : "signedOut";

  const value = useMemo<AuthValue>(() => {
    const perms = new Set(user?.permissions ?? []);
    return { status, user, signIn, signOut, refresh, can: (...keys) => keys.some((k) => perms.has(k)) };
  }, [status, user, signIn, signOut, refresh]);

  return <AuthContext value={value}>{children}</AuthContext>;
}
