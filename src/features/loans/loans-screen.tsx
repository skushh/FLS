import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { DataTable, Pagination, type Column } from "@/components/ui/data-table";
import { Badge, Card, ErrorView, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { useAuth } from "@/features/auth/auth-context";
import { RequirePermission } from "@/features/auth/require-permission";
import { formatDate } from "@/lib/format";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { ReturnDialog } from "./return-dialog";
import { CONDITION_LABELS, dueText, officeToday, useLoans, type LoanRow, type LoanState } from "./types";

const PAGE_SIZE = 25;

const TABS: { key: LoanState; label: string }[] = [
  { key: "out", label: "Out now" },
  { key: "overdue", label: "Overdue" },
  { key: "returned", label: "Returned" },
];

function LoansView() {
  const { can } = useAuth();
  const [state, setState] = useState<LoanState>("out");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [receiving, setReceiving] = useState<LoanRow | null>(null);
  const list = useLoans({ state, q: q.trim() || undefined, page, pageSize: PAGE_SIZE });
  const today = officeToday();

  const showBorrower = !!list.data?.canSeeBorrower;
  const returned = state === "returned";
  const canReceive = can("loan.receive") && !returned;

  const columns: Column<LoanRow>[] = [
    {
      key: "binder",
      label: "Binder",
      flex: 2.4,
      render: (l) => (
        <View>
          <Text style={styles.code}>{l.fileCode}</Text>
          <Text style={styles.title} numberOfLines={2}>{l.fileTitle}</Text>
        </View>
      ),
    },
    ...(showBorrower
      ? [
          {
            key: "borrower",
            label: "Borrower",
            flex: 1.8,
            render: (l: LoanRow) =>
              l.borrower ? (
                <View>
                  <Text style={styles.cellText} numberOfLines={1}>{l.borrower.fullName}</Text>
                  <Text style={styles.cellMeta} numberOfLines={1}>{l.borrower.employeeNo} · {l.borrower.departmentName}</Text>
                </View>
              ) : (
                "—"
              ),
          },
        ]
      : []),
    { key: "purpose", label: "Purpose", flex: 1.6, hideOnNarrow: true, render: (l) => l.purpose ?? "—" },
    { key: "borrowed", label: "Borrowed", flex: 1, render: (l) => formatDate(l.borrowedAt) },
    returned
      ? {
          key: "returned",
          label: "Returned",
          flex: 1.2,
          render: (l) => (
            <View style={{ gap: 3, alignItems: "flex-start" }}>
              <Text style={styles.cellText}>{formatDate(l.returnedAt)}</Text>
              {l.condition && l.condition !== "GOOD" && <Badge label={CONDITION_LABELS[l.condition]} tone="warning" />}
            </View>
          ),
        }
      : { key: "due", label: "Due back", flex: 1.3, render: (l) => <Badge label={dueText(l, today)} tone={l.overdue ? "danger" : l.dueDate === today ? "warning" : "info"} /> },
    ...(canReceive
      ? [{ key: "act", label: "", flex: 1, align: "right" as const, render: (l: LoanRow) => <Button label="Receive" icon="receive" size="sm" variant="secondary" onPress={() => setReceiving(l)} /> }]
      : []),
  ];

  const counts = list.data?.counts;
  const tabCount = (k: LoanState) => (k === "out" ? counts?.out : k === "overdue" ? counts?.overdue : undefined);

  return (
    <View>
      <PageHeader
        title="Borrowing"
        subtitle={showBorrower ? "Binders lent out, who has them and when they are due." : "Binders lent out and when they are due. Lend a binder from its page in the File Registry."}
        actions={can("loan.release") ? <Button label="Find a binder to lend" icon="binder" variant="secondary" onPress={() => router.push("/files" as Href)} /> : undefined}
      />

      <Card padded={false}>
        <View style={styles.toolbar}>
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((t) => {
              const on = state === t.key;
              const n = tabCount(t.key);
              return (
                <Pressable
                  key={t.key}
                  onPress={() => {
                    setState(t.key);
                    setPage(1);
                  }}
                  style={[styles.tab, on && styles.tabOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
                  {n !== undefined && n > 0 && (
                    <View style={[styles.count, t.key === "overdue" && styles.countDanger]}>
                      <Text style={[styles.countText, t.key === "overdue" && styles.countTextDanger]}>{n}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.search}>
            <TextField
              icon="search"
              placeholder={showBorrower ? "Search by file code, title, loan no. or borrower" : "Search by file code, title or loan no."}
              value={q}
              onChangeText={(v) => {
                setQ(v);
                setPage(1);
              }}
              autoCapitalize="none"
            />
          </View>
        </View>

        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={list.data.items}
              keyOf={(l) => l.id}
              onRowPress={(l) => router.push(`/files/${l.fileId}` as Href)}
              emptyTitle={q.trim() ? "No loan matches" : state === "overdue" ? "Nothing is overdue" : state === "returned" ? "No returns yet" : "No binder is out"}
              emptyMessage={q.trim() ? "Try another search." : state === "out" && can("loan.release") ? "Open a binder in the File Registry and choose Lend." : undefined}
            />
            <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>

      {receiving && (
        <ReturnDialog loan={receiving} fileCode={receiving.fileCode} fileTitle={receiving.fileTitle} homePath={null} onClose={() => setReceiving(null)} />
      )}
    </View>
  );
}

export default function LoansScreen() {
  return (
    <RequirePermission anyOf={["loan.release", "loan.receive", "loan.view_borrower"]}>
      <LoansView />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  tabs: { flexDirection: "row", gap: 4, padding: 4, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  tab: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 7, paddingHorizontal: spacing.md, borderRadius: radius.md },
  tabOn: { backgroundColor: colors.surface, shadowColor: "#0C1224", shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  tabText: { fontSize: font.size.sm, fontWeight: "600", color: colors.muted },
  tabTextOn: { color: colors.ink },
  count: { minWidth: 20, paddingHorizontal: 6, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryTint },
  countDanger: { backgroundColor: colors.dangerSoft },
  countText: { fontSize: font.size.xs, fontWeight: "700", color: colors.primary },
  countTextDanger: { color: colors.danger },
  search: { flexGrow: 1, flexBasis: 280 },
  code: { fontSize: font.size.sm, fontWeight: "700", color: colors.primary, letterSpacing: 0.2 },
  title: { fontSize: font.size.md, fontWeight: "600", color: colors.ink, marginTop: 1 },
  cellText: { fontSize: font.size.md, color: colors.text },
  cellMeta: { fontSize: font.size.xs, color: colors.muted, marginTop: 1 },
});
