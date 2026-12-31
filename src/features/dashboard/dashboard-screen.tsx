import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import type { PressState } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/feedback";
import { Icon, type IconName } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useAuth } from "@/features/auth/auth-context";
import { visibleNav } from "@/features/shell/nav";
import { useIsWide } from "@/hooks/use-layout";
import type { LoanPage } from "@/features/loans/types";
import { api, type Page } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { colors, font, radius, shadow, spacing } from "@/theme/tokens";

type AuditEntry = { id: number; actorUsername: string | null; action: string; entityType: string | null; remarks: string | null; createdAt: string };

const readable = (a: string) => a.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function StatCard({ label, value, icon, hint, loading }: { label: string; value: number | undefined; icon: IconName; hint: string; loading?: boolean }) {
  return (
    <View style={styles.stat}>
      <View style={styles.statTop}>
        <Text style={styles.statLabel}>{label}</Text>
        <View style={styles.statIcon}>
          <Icon name={icon} size={17} color={colors.primary} />
        </View>
      </View>
      <Text style={styles.statValue}>{loading || value === undefined ? "—" : value.toLocaleString("en-PH")}</Text>
      <Text style={styles.statHint}>{hint}</Text>
    </View>
  );
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

/** Modules still to be delivered, shown so users know what is coming. */
const UPCOMING = ["File Transfers", "Reshuffling", "Reports"];

export default function DashboardScreen() {
  const { user, can } = useAuth();
  const wide = useIsWide();
  const shortcuts = visibleNav(can)
    .flatMap((s) => s.items)
    .filter((i) => i.match !== "/");

  const users = useQuery({ queryKey: ["users", "count"], queryFn: () => api.get<Page<unknown>>("/users", { pageSize: 1 }), enabled: can("user.manage") });
  const employees = useQuery({
    queryKey: ["employees", "count"],
    queryFn: () => api.get<Page<unknown>>("/employees", { pageSize: 1 }),
    enabled: can("employee.manage"),
  });
  const today = useQuery({
    queryKey: ["audit", "today"],
    queryFn: () => api.get<Page<unknown>>("/audit-logs", { pageSize: 1, from: startOfToday() }),
    enabled: can("audit.view"),
  });
  const recent = useQuery({ queryKey: ["audit", "recent"], queryFn: () => api.get<Page<AuditEntry>>("/audit-logs", { pageSize: 6 }), enabled: can("audit.view") });
  const binders = useQuery({ queryKey: ["files", "list", { pageSize: 1 }], queryFn: () => api.get<Page<unknown>>("/files", { pageSize: 1 }), enabled: can("file.view") });
  const missing = useQuery({
    queryKey: ["files", "list", { status: "MISSING", pageSize: 1 }],
    queryFn: () => api.get<Page<unknown>>("/files", { status: "MISSING", pageSize: 1 }),
    enabled: can("file.view"),
  });
  const lending = can("loan.release", "loan.receive", "loan.view_borrower");
  const loans = useQuery({
    queryKey: ["loans", "list", { state: "out", pageSize: 1 }],
    queryFn: () => api.get<LoanPage>("/loans", { state: "out", pageSize: 1 }),
    enabled: lending,
  });
  const unread = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () => api.get<{ unreadCount: number }>("/notifications", { unread: "true", pageSize: 1 }),
  });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const dateLabel = new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date());

  return (
    <View style={{ gap: spacing.xl }}>
      <PageHeader eyebrow={dateLabel} title={`${greeting}, ${user?.fullName.split(" ")[0] ?? ""}`} subtitle="Here is an overview of the File Library System." />

      <View style={styles.stats}>
        {can("file.view") && <StatCard label="Binders on file" value={binders.data?.total} icon="binder" hint="Registered, not archived" loading={binders.isPending} />}
        {can("file.view") && <StatCard label="Missing binders" value={missing.data?.total} icon="alert" hint="Not where the system says" loading={missing.isPending} />}
        {lending && <StatCard label="Binders out" value={loans.data?.counts.out} icon="lend" hint="Lent and not yet returned" loading={loans.isPending} />}
        {lending && <StatCard label="Overdue" value={loans.data?.counts.overdue} icon="clock" hint="Past their due date" loading={loans.isPending} />}
        {can("user.manage") && <StatCard label="User accounts" value={users.data?.total} icon="users" hint="People who can sign in" loading={users.isPending} />}
        {can("employee.manage") && (
          <StatCard label="Employees" value={employees.data?.total} icon="idCard" hint="Active in the directory" loading={employees.isPending} />
        )}
        {can("audit.view") && <StatCard label="Activity today" value={today.data?.total} icon="list" hint="Sign-ins and changes" loading={today.isPending} />}
        <StatCard label="Unread notifications" value={unread.data?.unreadCount} icon="bell" hint="Alerts addressed to you" loading={unread.isPending} />
      </View>

      <View style={[styles.columns, !wide && styles.columnsStacked]}>
        <View style={styles.mainCol}>
          {can("audit.view") ? (
            <Card>
              <CardHeader title="Recent activity" subtitle="Latest entries in the audit log" />
              {(recent.data?.items ?? []).map((e, i) => (
                <View key={e.id} style={[styles.activity, i === 0 && styles.activityFirst]}>
                  <View style={styles.activityDot} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.activityTitle}>
                      <Text style={styles.activityActor}>{e.actorUsername ?? "system"}</Text> · {readable(e.action)}
                    </Text>
                    {!!e.remarks && (
                      <Text style={styles.activityRemarks} numberOfLines={1}>
                        {e.remarks}
                      </Text>
                    )}
                  </View>
                  <Text style={styles.activityTime}>{formatDateTime(e.createdAt)}</Text>
                </View>
              ))}
              {recent.data?.items.length === 0 && <Text style={styles.muted}>No activity yet.</Text>}
              <Pressable onPress={() => router.navigate("/audit-logs" as Href)} style={styles.viewAll} accessibilityRole="link">
                <Text style={styles.viewAllText}>View full audit log</Text>
                <Icon name="chevronRight" size={15} color={colors.primary} />
              </Pressable>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Your access" />
              <View style={styles.badges}>
                {user?.roles.length ? user.roles.map((r) => <Badge key={`${r.code}-${r.scopeId}`} label={r.name} tone="success" />) : <Badge label="No role assigned" tone="warning" />}
              </View>
            </Card>
          )}
        </View>

        <View style={styles.sideCol}>
          {shortcuts.length > 0 && (
            <Card padded={false}>
              <View style={styles.sideHead}>
                <CardHeader title="Quick access" />
              </View>
              {shortcuts.map((item) => (
                <Pressable
                  key={item.label}
                  onPress={() => router.navigate(item.href as Href)}
                  style={(s: PressState) => [styles.shortcut, (s.hovered || s.pressed) && styles.shortcutHover]}
                  accessibilityRole="link"
                >
                  <View style={styles.shortcutIcon}>
                    <Icon name={item.icon} size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.shortcutLabel}>{item.label}</Text>
                    <Text style={styles.shortcutDesc}>{item.description}</Text>
                  </View>
                  <Icon name="chevronRight" size={16} color={colors.placeholder} />
                </Pressable>
              ))}
            </Card>
          )}
          <Card>
            <CardHeader title="Library modules" subtitle="Being added in the coming phases" />
            <View style={styles.badges}>
              {UPCOMING.map((m) => (
                <Badge key={m} label={m} dot={false} />
              ))}
            </View>
          </Card>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  stat: { flexGrow: 1, flexBasis: 150, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.divider, padding: spacing.xl, ...shadow.sm },
  statTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statLabel: { fontSize: font.size.sm, color: colors.muted, fontWeight: "500" },
  statIcon: { width: 34, height: 34, borderRadius: radius.md, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  statValue: { fontSize: font.size.display, fontWeight: "600", color: colors.ink, letterSpacing: -0.8, marginTop: spacing.sm },
  statHint: { fontSize: font.size.xs, color: colors.subtle, marginTop: 4 },
  columns: { flexDirection: "row", gap: spacing.xl, alignItems: "flex-start" },
  columnsStacked: { flexDirection: "column", alignItems: "stretch" },
  mainCol: { flex: 1.6, minWidth: 0, alignSelf: "stretch" },
  sideCol: { flex: 1, minWidth: 0, gap: spacing.xl, alignSelf: "stretch" },
  activity: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 13, borderTopWidth: 1, borderTopColor: colors.divider },
  activityFirst: { borderTopWidth: 0, paddingTop: 2 },
  activityDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primarySoft, borderWidth: 2, borderColor: colors.primary },
  activityTitle: { fontSize: font.size.md, color: colors.text },
  activityActor: { fontWeight: "600", color: colors.ink },
  activityRemarks: { fontSize: font.size.xs, color: colors.muted, marginTop: 2 },
  activityTime: { fontSize: font.size.xs, color: colors.subtle },
  viewAll: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: spacing.md, alignSelf: "flex-start" },
  viewAllText: { fontSize: font.size.sm, color: colors.primary, fontWeight: "600" },
  muted: { color: colors.muted, fontSize: font.size.sm },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  sideHead: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, marginBottom: -spacing.sm },
  shortcut: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xl, borderTopWidth: 1, borderTopColor: colors.divider },
  shortcutHover: { backgroundColor: colors.surfaceAlt },
  shortcutIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.primaryTint, alignItems: "center", justifyContent: "center" },
  shortcutLabel: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  shortcutDesc: { fontSize: font.size.xs, color: colors.muted, marginTop: 2 },
});
