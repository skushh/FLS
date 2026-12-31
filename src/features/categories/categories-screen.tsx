import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { PressState } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge, Card, EmptyState, ErrorView, LoadingView, PageHeader } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { TextField } from "@/components/ui/text-field";
import { useAuth } from "@/features/auth/auth-context";
import { RequirePermission } from "@/features/auth/require-permission";
import { useDivisions } from "@/features/org/queries";
import { useIsWide } from "@/hooks/use-layout";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { CategoryDialog, type CategoryDialogTarget } from "./category-dialog";
import { PERIOD_LABELS, useCategories, type Category } from "./types";

function CategoryRow({
  category,
  depth,
  childCount,
  expanded,
  onToggle,
  onOpen,
}: {
  category: Category;
  depth: number;
  childCount: number;
  expanded: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const wide = useIsWide();
  const archived = !!category.archivedAt;
  const fieldCount = category.fields.filter((f) => !f.archivedAt).length;
  // The expand arrow and the row are sibling buttons (a button may not contain another).
  return (
    <View style={[styles.row, { paddingLeft: spacing.lg + depth * (wide ? 28 : 16) }]}>
      {childCount > 0 ? (
        <Pressable onPress={onToggle} hitSlop={8} style={styles.chevron} accessibilityRole="button"
          accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${category.name}`}>
          <Icon name={expanded ? "chevronDown" : "chevronRight"} size={16} color={colors.muted} />
        </Pressable>
      ) : (
        <View style={styles.chevron}>{depth > 0 && <View style={styles.leaf} />}</View>
      )}
      <Pressable
        onPress={onOpen}
        style={(s: PressState) => [styles.rowMain, (s.hovered || s.pressed) && styles.rowHover]}
        accessibilityRole="button"
        accessibilityLabel={`${category.name}, open`}
      >
      <View style={[styles.code, !wide && styles.codeCompact, archived && styles.codeArchived]}>
        <Text style={styles.codeText} numberOfLines={1}>{category.code}</Text>
      </View>
      <View style={styles.main}>
        <Text style={[styles.name, archived && styles.nameArchived]} numberOfLines={1}>{category.name}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[
            PERIOD_LABELS[category.periodGranularity],
            category.requiresSubOffice ? "per sub-office" : null,
            fieldCount ? `${fieldCount} extra field${fieldCount === 1 ? "" : "s"}` : null,
            childCount ? `${childCount} subcategor${childCount === 1 ? "y" : "ies"}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      {archived && <Badge label="Archived" />}
      <View style={styles.count}>
        <Text style={styles.countNumber}>{category.fileCount}</Text>
        <Text style={styles.countLabel}>{category.fileCount === 1 ? "binder" : "binders"}</Text>
      </View>
      <Icon name="chevronRight" size={16} color={colors.placeholder} />
      </Pressable>
    </View>
  );
}

function CategoriesView() {
  const { can } = useAuth();
  const canManage = can("category.manage");
  const { data: divisionList = [] } = useDivisions();
  // In the order they were set up (Finance first), not alphabetically.
  const divisions = [...divisionList].sort((a, b) => a.id - b.id);
  const [divisionId, setDivisionId] = useState<number | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState("");
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<CategoryDialogTarget | null>(null);
  const list = useCategories(showArchived);

  const division = divisions.find((d) => d.id === divisionId) ?? divisions[0];
  const all = list.data ?? [];
  const inDivision = all.filter((c) => c.divisionId === division?.id);
  const childrenOf = (id: number | null) => inDivision.filter((c) => c.parentId === id);

  // Search shows matches plus the parents they sit under.
  const needle = q.trim().toLowerCase();
  const matches = (c: Category) => !needle || c.name.toLowerCase().includes(needle) || c.code.toLowerCase().includes(needle);
  const visible = (c: Category): boolean => matches(c) || childrenOf(c.id).some(visible);

  const rows: { category: Category; depth: number }[] = [];
  const walk = (parentId: number | null, depth: number) => {
    for (const c of childrenOf(parentId)) {
      if (!visible(c)) continue;
      rows.push({ category: c, depth });
      if (!collapsed.has(c.id) || needle) walk(c.id, depth + 1);
    }
  };
  walk(null, 0);

  const toggle = (id: number) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const counts = (divId: number) => all.filter((c) => c.divisionId === divId && !c.archivedAt).length;
  const binders = inDivision.reduce((n, c) => n + c.fileCount, 0);

  return (
    <View>
      <PageHeader
        title="Categories"
        subtitle="How binders are grouped and what each group asks for when a binder is registered. Nothing here is fixed in the code."
        actions={
          canManage && division ? (
            <Button label="New category" icon="plus" onPress={() => setDialog({ mode: "create", divisionId: division.id, divisionName: division.name })} />
          ) : undefined
        }
      />

      <View style={styles.tabs} accessibilityRole="tablist">
        {divisions.map((d) => {
          const active = d.id === division?.id;
          return (
            <Pressable key={d.id} onPress={() => setDivisionId(d.id)} style={[styles.tab, active && styles.tabActive]}
              accessibilityRole="tab" accessibilityState={{ selected: active }}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{d.name}</Text>
              <View style={[styles.tabCount, active && styles.tabCountActive]}>
                <Text style={[styles.tabCountText, active && styles.tabCountTextActive]}>{counts(d.id)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Card padded={false}>
        <View style={styles.toolbar}>
          <View style={styles.search}>
            <TextField icon="search" placeholder="Search by name or code" value={q} onChangeText={setQ} />
          </View>
          <Checkbox label="Show archived" checked={showArchived} onChange={setShowArchived} />
          <Text style={styles.summary}>
            {inDivision.filter((c) => !c.archivedAt).length} categories · {binders} {binders === 1 ? "binder" : "binders"}
          </Text>
        </View>

        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon="folder" title={needle ? "No category matches your search" : "No categories yet"}
            message={needle ? undefined : canManage ? "Create the first category for this division." : undefined} />
        ) : (
          <View>
            {rows.map(({ category, depth }) => (
              <CategoryRow
                key={category.id}
                category={category}
                depth={depth}
                childCount={childrenOf(category.id).length}
                expanded={!collapsed.has(category.id) || !!needle}
                onToggle={() => toggle(category.id)}
                onOpen={() => setDialog({ mode: "edit", category })}
              />
            ))}
          </View>
        )}
      </Card>

      {dialog && (
        <CategoryDialog
          key={dialog.mode === "edit" ? `e${dialog.category.id}` : `c${dialog.parent?.id ?? 0}`}
          target={dialog.mode === "edit" ? { mode: "edit", category: all.find((c) => c.id === dialog.category.id) ?? dialog.category } : dialog}
          all={all}
          canManage={canManage}
          onClose={() => setDialog(null)}
          onAddSubcategory={(parent) => setDialog({ mode: "create", divisionId: parent.divisionId, divisionName: parent.divisionName, parent })}
        />
      )}
    </View>
  );
}

export default function CategoriesScreen() {
  return (
    <RequirePermission anyOf={["category.manage"]}>
      <CategoriesView />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xl, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: spacing.xl },
  tab: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 12, marginBottom: -1, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { fontSize: font.size.md, fontWeight: "500", color: colors.muted },
  tabTextActive: { color: colors.ink, fontWeight: "600" },
  tabCount: { minWidth: 22, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  tabCountActive: { backgroundColor: colors.primarySoft },
  tabCountText: { fontSize: 11, fontWeight: "700", color: colors.muted },
  tabCountTextActive: { color: colors.primary },
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  search: { flexGrow: 1, flexBasis: 260, maxWidth: 420 },
  summary: { marginLeft: "auto", fontSize: font.size.sm, color: colors.muted },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingRight: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 12, paddingHorizontal: spacing.sm, borderRadius: radius.md },
  rowHover: { backgroundColor: colors.surfaceAlt },
  chevron: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  leaf: { width: 8, height: 1.5, backgroundColor: colors.border },
  code: { width: 92, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm, backgroundColor: colors.primaryTint, borderWidth: 1, borderColor: colors.primarySoft, alignItems: "center" },
  codeCompact: { width: "auto", minWidth: 44 },
  codeArchived: { backgroundColor: colors.surfaceAlt, borderColor: colors.divider },
  codeText: { fontSize: 12, fontWeight: "700", color: colors.primary, letterSpacing: 0.3 },
  main: { flex: 1, minWidth: 0 },
  name: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  nameArchived: { color: colors.muted },
  meta: { fontSize: font.size.sm, color: colors.muted, marginTop: 2 },
  count: { alignItems: "flex-end", minWidth: 56 },
  countNumber: { fontSize: font.size.base, fontWeight: "600", color: colors.ink, fontVariant: ["tabular-nums"] },
  countLabel: { fontSize: 11, color: colors.muted },
});
