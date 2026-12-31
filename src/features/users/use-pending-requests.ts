import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/features/auth/auth-context";
import { api } from "@/lib/api";

/**
 * Number of account requests waiting for approval (email confirmed). Shared by
 * the top menu badge and the "Account requests" tab, so both always agree.
 * Only fetched for people who can approve requests.
 */
export function usePendingRequestCount() {
  const { can } = useAuth();
  const allowed = can("user.manage");
  const { data } = useQuery({
    queryKey: ["account-requests", "pending-count"],
    queryFn: () => api.get<{ count: number }>("/account-requests/pending-count"),
    enabled: allowed,
    refetchInterval: 60_000,
  });
  return allowed ? (data?.count ?? 0) : 0;
}
