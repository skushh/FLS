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
import { useIsWide } from "@/hooks/use-layout";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { LocationDialog, type LocationDialogTarget } from "./location-dialog";
import { binderTotal, prettyPath, useLocations, useLocationTypes, type StorageLocation } from "./types";

/** How full a location is: a small bar when a capacity is set. */
function Fill({ here, capacity }: { here: number; capacity: number | null }) {
  if (capacity == null) return null;
  const ratio = Math.min(1, here / capacity);
  const tone = ratio >= 1 ? colors.danger : ratio >= 0.85 ? colors.accent : colors.primary;
  return (
    <View style={styles.fill} accessibilityLabel={`${here} of ${capacity} binders`}>
      <View style={styles.fillTrack}>
        <View style={[styles.fillBar, { width: `${Math.max(4, ratio * 100)}%`, backgroundColor: tone }]} />
      </View>
      <Text style={styles.fillText}>
        {here}/{capacity}
      </Text>
    </View>
  );
}

function LocationRow({
  loc,
  total,
  childCount,
  expanded,
  onToggle,
  onOpen,
}: {
  loc: StorageLocation;
  total: number;
  childCount: number;
  expanded: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const wide = useIsWide();
  const archived = !!loc.archivedAt;
  return (
    <View style={[styles.row, { paddingLeft: spacing.lg + loc.depth * (wide ? 26 : 14) }]}>
      {childCount > 0 ? (
        <Pressable onPress={onToggle} hitSlop={8} style={styles.chevron} accessibilityRole="button"
          accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${loc.name}`}>
          <Icon name={expanded ? "chevronDown" : "chevronRight"} size={16} color={colors.muted} />
        </Pressable>
      ) : (
        <View style={styles.chevron}>{loc.depth > 0 && <View style={styles.leaf} />}</View>
      )}
      <Pressable
        onPress={onOpen}
        style={(s: PressState) => [styles.rowMain, (s.hovered || s.pressed) && styles.rowHover]}
        accessibilityRole="button"
        accessibilityLabel={`${loc.typeName} ${loc.name}, open`}
      >
        {/* Phones: the type moves into the line under the name, leaving room for the name. */}
        {wide && (
          <View style={[styles.type, archived && styles.typeArchived]}>
            <Text style={styles.typeText} numberOfLines={1}>{loc.typeName}</Text>
          </View>
        )}
        <View style={styles.main}>
          <Text style={[styles.name, archived && styles.nameArchived]} numberOfLines={1}>
            <Text style={styles.code}>{loc.code}</Text>  {loc.name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[wide ? null : loc.typeName, prettyPath(loc.path), childCount ? `${childCount} inside` : null].filter(Boolean).join(" · ")}
          </Text>
        </View>
        {archived && <Badge label="Archived" />}
        {wide && <Fill here={loc.fileCount} capacity={loc.capacity} />}
        <View style={styles.count}>
          <Text style={styles.countNumber}>{total}</Text>
          <Text style={styles.countLabel}>{total === 1 ? "binder" : "binders"}</Text>
        </View>
        <Icon name="chevronRight" size={16} color={colors.placeholder} />
      </Pressable>
    </View>
  );
}

function LocationsView() {
  const { can } = useAuth();
  const canManage = can("location.manage");
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState("");
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<LocationDialogTarget | null>(null);
  const list = useLocations(showArchived);
  const { data: types = [] } = useLocationTypes();
  const all = list.data ?? [];

  const childrenOf = (id: number | null) => all.filter((l) => l.parentId === id);
  const needle = q.trim().toLowerCase();
  const matches = (l: StorageLocation) => !needle || `${l.name} ${l.code} ${l.path}`.toLowerCase().includes(needle);
  const visible = (l: StorageLocation): boolean => matches(l) || childrenOf(l.id).some(visible);

  const rows: StorageLocation[] = [];
  const walk = (parentId: number | null) => {
    for (const l of childrenOf(parentId)) {
      if (!visible(l)) continue;
      rows.push(l);
      if (!collapsed.has(l.id) || needle) walk(l.id);
    }
  };
  walk(null);

  const toggle = (id: number) =>
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const active = all.filter((l) => !l.archivedAt);
  const placed = active.reduce((n, l) => n + l.fileCount, 0);

  return (
    <View>
      <PageHeader
        title="Storage Locations"
        subtitle="Where every binder is kept: storage areas, rooms, cabinets, shelves, boxes and folders."
        actions={canManage ? <Button label="New storage area" icon="plus" onPress={() => setDialog({ mode: "create", parent: null })} /> : undefined}
      />

      <Card padded={false}>
        <View style={styles.toolbar}>
          <View style={styles.search}>
            <TextField icon="search" placeholder="Search by name, code or address" value={q} onChangeText={setQ} />
          </View>
          <Checkbox label="Show archived" checked={showArchived} onChange={setShowArchived} />
          <Text style={styles.summary}>
            {active.length} locations · {placed} {placed === 1 ? "binder" : "binders"} placed
          </Text>
        </View>

        {list.isPending ? (
          <LoadingView />
        ) : list.isError ? (
          <ErrorView error={list.error} onRetry={() => list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon="mapPin"
            title={needle ? "No location matches your search" : "No storage locations yet"}
            message={needle ? undefined : canManage ? "Start with a storage area, for example the Main Office records room, then add rooms, cabinets and shelves inside it." : "The Administrator has not set up storage locations yet."}
          />
        ) : (
          <View>
            {rows.map((l) => (
              <LocationRow
                key={l.id}
                loc={l}
                total={binderTotal(l, all)}
                childCount={childrenOf(l.id).length}
                expanded={!collapsed.has(l.id) || !!needle}
                onToggle={() => toggle(l.id)}
                onOpen={() => setDialog({ mode: "edit", location: l })}
              />
            ))}
          </View>
        )}
      </Card>

      {dialog && (
        <LocationDialog
          key={dialog.mode === "edit" ? `e${dialog.location.id}` : `c${dialog.parent?.id ?? 0}`}
          target={dialog.mode === "edit" ? { mode: "edit", location: all.find((l) => l.id === dialog.location.id) ?? dialog.location } : dialog}
          all={all}
          types={types}
          canManage={canManage}
          onClose={() => setDialog(null)}
          onAddInside={(parent) => setDialog({ mode: "create", parent })}
        />
      )}
    </View>
  );
}

/** The management page is for Administrators. Staff and Viewers see a binder's location in its details instead. */
export default function LocationsScreen() {
  return (
    <RequirePermission anyOf={["location.manage"]}>
      <LocationsView />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  search: { flexGrow: 1, flexBasis: 260, maxWidth: 420 },
  summary: { marginLeft: "auto", fontSize: font.size.sm, color: colors.muted },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingRight: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 12, paddingHorizontal: spacing.sm, borderRadius: radius.md },
  rowHover: { backgroundColor: colors.surfaceAlt },
  chevron: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  leaf: { width: 8, height: 1.5, backgroundColor: colors.border },
  type: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.accentSoft },
  typeArchived: { backgroundColor: colors.surfaceAlt },
  typeText: { fontSize: 11, fontWeight: "700", color: colors.accentInk, letterSpacing: 0.3, textTransform: "uppercase" },
  main: { flex: 1, minWidth: 0 },
  code: { fontWeight: "700", color: colors.primary },
  name: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  nameArchived: { color: colors.muted },
  meta: { fontSize: font.size.sm, color: colors.muted, marginTop: 2 },
  fill: { width: 120, flexDirection: "row", alignItems: "center", gap: 8 },
  fillTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.divider, overflow: "hidden" },
  fillBar: { height: 6, borderRadius: 3 },
  fillText: { fontSize: 11.5, color: colors.muted, fontVariant: ["tabular-nums"] },
  count: { alignItems: "flex-end", minWidth: 56 },
  countNumber: { fontSize: font.size.base, fontWeight: "600", color: colors.ink, fontVariant: ["tabular-nums"] },
  countLabel: { fontSize: 11, color: colors.muted },
});
