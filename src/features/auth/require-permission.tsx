import type { PropsWithChildren } from "react";

import { EmptyState } from "@/components/ui/feedback";
import type { PermissionKey } from "@shared/permissions";
import { useAuth } from "./auth-context";

/**
 * Hides a screen from users without access (e.g. someone typing the URL).
 * Purely for a clear message — the API refuses the data regardless.
 */
export function RequirePermission({ anyOf, children }: PropsWithChildren<{ anyOf: PermissionKey[] }>) {
  const { can } = useAuth();
  if (!can(...anyOf)) {
    return <EmptyState icon="lock" title="No access" message="Your role does not include this page. Contact the administrator if you need it." />;
  }
  return <>{children}</>;
}
