import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";

import { Button } from "@/components/ui/button";
import { DataTable, Pagination, type Column } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { Badge, Card, ErrorView, Field, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { RequirePermission } from "@/features/auth/require-permission";
import { api, type Page } from "@/lib/api";
import { formatDateTime, localDayRange } from "@/lib/format";
import { colors, font, radius, spacing } from "@/theme/tokens";

type AuditEntry = {
  id: number;
  actorUserId: number | null;
  actorUsername: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  remarks: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
};

const actionTone = (a: string) =>
  a.includes("FAILED") || a.includes("LOCKED") || a.includes("REVOKED") ? "danger" : a.includes("CREATED") || a === "LOGIN" ? "success" : a.includes("ROLE") ? "warning" : "neutral";

const readable = (a: string) => a.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const columns: Column<AuditEntry>[] = [
  { key: "time", label: "When", flex: 1.3, render: (e) => formatDateTime(e.createdAt) },
  { key: "user", label: "User", render: (e) => e.actorUsername ?? "system" },
  { key: "action", label: "Action", flex: 1.4, render: (e) => <Badge label={readable(e.action)} tone={actionTone(e.action)} /> },
  { key: "record", label: "Record", render: (e) => (e.entityType ? `${e.entityType} #${e.entityId}` : "—") },
  { key: "remarks", label: "Remarks", flex: 2, render: (e) => e.remarks, hideOnNarrow: true },
];

function Json({ value }: { value: unknown }) {
  return (
    <ScrollView horizontal style={styles.json}>
      <Text style={styles.jsonText}>{value == null ? "—" : JSON.stringify(value, null, 2)}</Text>
    </ScrollView>
  );
}

function AuditLogs() {
  const [q, setQ] = useState("");
  const [action, setAction] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditEntry | null>(null);

  const actions = useQuery({ queryKey: ["audit", "actions"], queryFn: () => api.get<{ items: string[] }>("/audit-logs/actions"), select: (d) => d.items });
  const range = localDayRange(from, to);
  const list = useQuery({
    queryKey: ["audit", { q, action, range, page }],
    queryFn: () => api.get<Page<AuditEntry>>("/audit-logs", { q, action, from: range.from, to: range.to, page }),
    placeholderData: keepPreviousData,
  });
  const reset = () => {
    setQ("");
    setAction(null);
    setFrom("");
    setTo("");
    setPage(1);
  };

  return (
    <View>
      <PageHeader title="Audit Logs" subtitle="Every sign-in and change made in the system. Entries can never be edited or deleted." />
      <Card padded={false}>
        <View style={styles.filters}>
          <View style={styles.search}>
            <TextField icon="search" placeholder="Search user or remarks" value={q} onChangeText={(v) => { setQ(v); setPage(1); }} />
          </View>
          <View style={styles.filter}>
            <Select value={action} placeholder="Any action" clearable options={(actions.data ?? []).map((a) => ({ value: a, label: readable(a) }))} onChange={(v) => { setAction(v); setPage(1); }} />
          </View>
          <View style={styles.date}>
            <TextField placeholder="From (YYYY-MM-DD)" value={from} onChangeText={(v) => { setFrom(v); setPage(1); }} />
          </View>
          <View style={styles.date}>
            <TextField placeholder="To (YYYY-MM-DD)" value={to} onChangeText={(v) => { setTo(v); setPage(1); }} />
          </View>
          <Button label="Clear filters" variant="ghost" onPress={reset} />
        </View>
        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <>
            <DataTable columns={columns} rows={list.data.items} keyOf={(e) => e.id} onRowPress={setOpen} emptyTitle="No matching entries" />
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>

      {open && (
        <Dialog visible onClose={() => setOpen(null)} title={readable(open.action)} subtitle={formatDateTime(open.createdAt)} width={680}>
          <View style={styles.fields}>
            <Field label="User" value={open.actorUsername ?? "system"} />
            <Field label="Record" value={open.entityType ? `${open.entityType} #${open.entityId}` : "—"} />
            <Field label="IP address" value={open.ip} />
          </View>
          {open.remarks && <Field label="Remarks" value={open.remarks} />}
          <Field label="Previous values" value={<Json value={open.beforeData} />} />
          <Field label="New values" value={<Json value={open.afterData} />} />
          <Field label="Device" value={open.userAgent} />
        </Dialog>
      )}
    </View>
  );
}

export default function AuditLogsScreen() {
  return (
    <RequirePermission anyOf={["audit.view"]}>
      <AuditLogs />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.md, padding: spacing.lg },
  search: { flexGrow: 2, flexBasis: 220 },
  filter: { flexGrow: 1, flexBasis: 180 },
  date: { flexGrow: 1, flexBasis: 150 },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  json: { backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, padding: spacing.md, maxHeight: 220 },
  jsonText: { fontFamily: "monospace", fontSize: font.size.xs, color: colors.text },
});
