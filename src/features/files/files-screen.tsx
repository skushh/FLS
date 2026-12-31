import { router, type Href } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/button";
import { DataTable, Pagination, type Column } from "@/components/ui/data-table";
import { Badge, Card, ErrorView, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { useAuth } from "@/features/auth/auth-context";
import { RequirePermission } from "@/features/auth/require-permission";
import { useCategories } from "@/features/categories/types";
import { usePlaceNames } from "@/features/locations/types";
import { useDivisions, useSubOffices } from "@/features/org/queries";
import { useIsWide } from "@/hooks/use-layout";
import { colors, font, spacing } from "@/theme/tokens";
import type { FileStatus } from "@shared/domain";
import { dayText } from "@/features/loans/types";
import { FileFormDialog } from "./file-form";
import { periodText, STATUS_LABELS, STATUS_TONES, useFiles, type FileSummary } from "./types";

/** "Shelf 1 › Row 1" with the room underneath. */
function PlaceCell({ path }: { path: string }) {
  const place = usePlaceNames();
  return (
    <View>
      <Text style={styles.cellText} numberOfLines={2}>{place.inside(path)}</Text>
      {path.includes("/") && <Text style={styles.cellMeta} numberOfLines={1}>{place.top(path)}</Text>}
    </View>
  );
}

export function FileStatusBadge({ status }: { status: FileStatus }) {
  return <Badge label={STATUS_LABELS[status]} tone={STATUS_TONES[status]} />;
}

const columns: Column<FileSummary>[] = [
  {
    key: "binder",
    label: "Binder",
    flex: 2.6,
    render: (f) => (
      <View>
        <Text style={styles.code}>{f.fileCode}</Text>
        <Text style={styles.title} numberOfLines={2}>{f.title}</Text>
      </View>
    ),
  },
  { key: "category", label: "Category", flex: 1.6, render: (f) => f.categoryLabel },
  { key: "period", label: "Period", flex: 1.1, render: (f) => periodText(f) },
  { key: "sub", label: "Sub-office", flex: 0.8, render: (f) => f.subOfficeCode ?? "—", hideOnNarrow: true },
  {
    key: "location",
    label: "Location",
    flex: 1.6,
    render: (f) =>
      f.locationPath ? <PlaceCell path={f.locationPath} /> : "—",
  },
  {
    key: "status",
    label: "Status",
    flex: 1.1,
    render: (f) =>
      f.status === "BORROWED" && f.dueDate ? (
        <View style={{ gap: 3, alignItems: "flex-start" }}>
          {f.overdue ? <Badge label="Overdue" tone="danger" /> : <FileStatusBadge status={f.status} />}
          <Text style={styles.cellMeta}>Due {dayText(f.dueDate)}</Text>
        </View>
      ) : (
        <FileStatusBadge status={f.status} />
      ),
  },
];

const PAGE_SIZE = 25;

function FilesView() {
  const { can } = useAuth();
  const wide = useIsWide();
  const [q, setQ] = useState("");
  const [divisionId, setDivisionId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [subOfficeId, setSubOfficeId] = useState<number | null>(null);
  const [status, setStatus] = useState<FileStatus | null>(null);
  const [periodYear, setPeriodYear] = useState("");
  const [page, setPage] = useState(1);
  const [registering, setRegistering] = useState(false);
  const reset = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };

  const year = /^\d{4}$/.test(periodYear) ? Number(periodYear) : null;
  const list = useFiles({ q: q.trim() || undefined, divisionId, categoryId, subOfficeId, status, periodYear: year, page, pageSize: PAGE_SIZE });
  const { data: categories = [] } = useCategories(false);
  const { data: divisions = [] } = useDivisions();
  const { data: subOffices = [] } = useSubOffices();

  const viewScope = list.data?.scope.view ?? "ALL";
  const createScope = list.data?.scope.create ?? [];
  const canCreate = can("file.create") && (createScope === "ALL" || createScope.length > 0);
  const visibleDivisions = divisions.filter((d) => viewScope === "ALL" || viewScope.includes(d.id));

  const categoryOptions = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    return categories
      .filter((c) => (viewScope === "ALL" || viewScope.includes(c.divisionId)) && (!divisionId || c.divisionId === divisionId))
      .map((c) => {
        const parent = c.parentId ? byId.get(c.parentId) : undefined;
        return { value: c.id, label: parent ? `${parent.name} › ${c.name}` : c.name, hint: c.code };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [categories, viewScope, divisionId]);

  const filtered = !!(q.trim() || divisionId || categoryId || subOfficeId || status || year);
  const clearAll = () => {
    setQ("");
    setDivisionId(null);
    setCategoryId(null);
    setSubOfficeId(null);
    setStatus(null);
    setPeriodYear("");
    setPage(1);
  };

  return (
    <View>
      <PageHeader
        title="File Registry"
        subtitle={can("file.create") ? "Every physical binder: where it is kept and whether it is on its shelf." : "Search binders and see whether they are on their shelf."}
        actions={canCreate ? <Button label="Register binder" icon="plus" onPress={() => setRegistering(true)} /> : undefined}
      />
      {registering && <FileFormDialog mode="create" createScope={createScope} onClose={() => setRegistering(false)} />}

      <Card padded={false}>
        <View style={styles.toolbar}>
          <View style={styles.search}>
            <TextField icon="search" placeholder="Search by file code, title or description" value={q} onChangeText={reset(setQ)} autoCapitalize="none" />
          </View>
          {visibleDivisions.length > 1 && (
            <View style={styles.filter}>
              <Select value={divisionId} placeholder="All divisions" clearable options={visibleDivisions.map((d) => ({ value: d.id, label: d.name }))}
                onChange={(v) => { setDivisionId(v); setCategoryId(null); setPage(1); }} />
            </View>
          )}
          <View style={[styles.filter, styles.filterWide]}>
            <Select value={categoryId} placeholder="All categories" clearable options={categoryOptions} onChange={reset(setCategoryId)} />
          </View>
          <View style={styles.filter}>
            <Select value={subOfficeId} placeholder="All sub-offices" clearable options={subOffices.map((s) => ({ value: s.id, label: s.name, hint: s.code }))} onChange={reset(setSubOfficeId)} />
          </View>
          <View style={styles.filterYear}>
            <TextField placeholder="Year" keyboardType="number-pad" maxLength={4} value={periodYear} onChangeText={(v) => reset(setPeriodYear)(v.replace(/[^0-9]/g, ""))} />
          </View>
          <View style={styles.filter}>
            <Select<FileStatus>
              value={status}
              placeholder="On file (not archived)"
              clearable
              options={(Object.keys(STATUS_LABELS) as FileStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
              onChange={reset(setStatus)}
            />
          </View>
        </View>
        <View style={styles.summaryRow}>
          <Text style={styles.summary}>
            {list.data ? `${list.data.total} ${list.data.total === 1 ? "binder" : "binders"}${filtered ? " match" : ""}` : " "}
          </Text>
          {filtered && <Button label="Clear filters" size="sm" variant="ghost" onPress={clearAll} />}
        </View>

        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <>
            <DataTable
              columns={wide ? columns : columns.filter((c) => c.key !== "sub")}
              rows={list.data.items}
              keyOf={(f) => f.id}
              onRowPress={(f) => router.push(`/files/${f.id}` as Href)}
              emptyTitle={filtered ? "No binder matches" : "No binders registered yet"}
              emptyMessage={filtered ? "Try fewer filters or another search." : canCreate ? "Register the first binder with the button above." : undefined}
            />
            <Pagination page={page} pageSize={PAGE_SIZE} total={list.data.total} onChange={setPage} />
          </>
        )}
      </Card>
    </View>
  );
}

export default function FilesScreen() {
  return (
    <RequirePermission anyOf={["file.view"]}>
      <FilesView />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: spacing.md, padding: spacing.lg, paddingBottom: spacing.sm },
  search: { flexGrow: 3, flexBasis: 280 },
  filter: { flexGrow: 1, flexBasis: 170 },
  filterWide: { flexBasis: 220 },
  filterYear: { flexBasis: 90, flexGrow: 0 },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 36, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  summary: { fontSize: font.size.sm, color: colors.muted },
  code: { fontSize: font.size.sm, fontWeight: "700", color: colors.primary, letterSpacing: 0.2 },
  title: { fontSize: font.size.md, fontWeight: "600", color: colors.ink, marginTop: 1 },
  cellText: { fontSize: font.size.md, color: colors.text },
  cellMeta: { fontSize: font.size.xs, color: colors.muted, marginTop: 1 },
});
