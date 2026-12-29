import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { DataTable, Pagination, type Column } from "@/components/ui/data-table";
import { Badge, Card, ErrorView, IdentityCell, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { RequirePermission } from "@/features/auth/require-permission";
import { api, type Page } from "@/lib/api";
import { formatDateTime, scopeText } from "@/lib/format";
import { colors, font, spacing } from "@/theme/tokens";
import { AccountRequestsPanel } from "./account-requests-panel";
import { CreateUserDialog } from "./create-user-dialog";
import { useRoles } from "./queries";
import { isLocked, type UserRow } from "./types";

export function UserStatusBadge({ user }: { user: UserRow }) {
  if (user.status === "DISABLED") return <Badge label="Disabled" />;
  if (isLocked(user)) return <Badge label="Locked" tone="danger" />;
  if (user.mustChangePassword) return <Badge label="Awaiting first sign-in" tone="warning" />;
  return <Badge label="Active" tone="success" />;
}

const columns: Column<UserRow>[] = [
  { key: "name", label: "Name", flex: 2.2, render: (u) => <IdentityCell name={u.fullName} detail={u.email ? `@${u.username} · ${u.email}` : `@${u.username} · ${u.employeeNo}`} /> },
  { key: "dept", label: "Department", flex: 1.4, render: (u) => u.departmentName, hideOnNarrow: true },
  {
    key: "roles",
    label: "Roles",
    flex: 2.2,
    render: (u) => (u.roles.length ? u.roles.map((r) => `${r.name} (${scopeText(r.scopeType, r.scopeName)})`).join(", ") : "No role"),
  },
  { key: "status", label: "Status", render: (u) => <UserStatusBadge user={u} /> },
  { key: "last", label: "Last sign-in", flex: 1.3, render: (u) => formatDateTime(u.lastLoginAt), hideOnNarrow: true },
];

function UsersList() {
  const { data: roles = [] } = useRoles();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [roleId, setRoleId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<"accounts" | "requests">("accounts");

  const list = useQuery({
    queryKey: ["users", { q, status, roleId, page }],
    queryFn: () => api.get<Page<UserRow>>("/users", { q, status, roleId, page }),
    placeholderData: keepPreviousData,
    enabled: tab === "accounts",
  });
  const pending = useQuery({
    queryKey: ["account-requests", "pending-count"],
    queryFn: () => api.get<{ count: number }>("/account-requests/pending-count"),
    refetchInterval: 60_000,
  });
  const pendingCount = pending.data?.count ?? 0;

  return (
    <View>
      <PageHeader
        title="User Management"
        subtitle="System accounts, their roles and where each role applies."
        actions={<Button label="New user" icon="plus" onPress={() => setCreating(true)} />}
      />
      <View style={styles.tabs} accessibilityRole="tablist">
        {(
          [
            ["accounts", "Accounts", 0],
            ["requests", "Account requests", pendingCount],
          ] as const
        ).map(([key, label, count]) => {
          const active = tab === key;
          return (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={[styles.tab, active && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
              {count > 0 && (
                <View style={styles.tabCount}>
                  <Text style={styles.tabCountText}>{count}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      {tab === "requests" ? (
        <Card padded={false}>
          <AccountRequestsPanel />
        </Card>
      ) : (
      <Card padded={false}>
        <View style={styles.filters}>
          <View style={styles.search}>
            <TextField icon="search" placeholder="Search name, username, email or employee ID" value={q} onChangeText={(v) => { setQ(v); setPage(1); }} />
          </View>
          <View style={styles.filter}>
            <Select
              value={status}
              placeholder="Any status"
              clearable
              options={[
                { value: "ACTIVE", label: "Active" },
                { value: "LOCKED", label: "Locked" },
                { value: "DISABLED", label: "Disabled" },
              ]}
              onChange={(v) => { setStatus(v); setPage(1); }}
            />
          </View>
          <View style={styles.filter}>
            <Select value={roleId} placeholder="Any role" clearable options={roles.map((r) => ({ value: r.id, label: r.name }))} onChange={(v) => { setRoleId(v); setPage(1); }} />
          </View>
        </View>
        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <>
            <DataTable columns={columns} rows={list.data.items} keyOf={(u) => u.id} onRowPress={(u) => router.push(`/users/${u.id}` as Href)} emptyTitle="No users found" />
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>
      )}
      {creating && <CreateUserDialog visible onClose={() => setCreating(false)} />}
    </View>
  );
}

export default function UsersScreen() {
  return (
    <RequirePermission anyOf={["user.manage"]}>
      <UsersList />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: spacing.xl, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: spacing.xl },
  tab: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 12, marginBottom: -1, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { fontSize: font.size.md, fontWeight: "500", color: colors.muted },
  tabTextActive: { color: colors.ink, fontWeight: "600" },
  tabCount: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.warningSoft, alignItems: "center", justifyContent: "center" },
  tabCountText: { fontSize: 11, fontWeight: "700", color: colors.warning },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, padding: spacing.lg },
  search: { flexGrow: 2, flexBasis: 260 },
  filter: { flexGrow: 1, flexBasis: 180 },
});
