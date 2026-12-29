import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/text";
import { useIsWide } from "@/hooks/use-layout";
import { colors, font, radius, spacing } from "@/theme/tokens";
import { Button, type PressState } from "./button";
import { EmptyState } from "./feedback";
import { Icon } from "./icon";

export type Column<T> = {
  key: string;
  label: string;
  /** Relative width in table mode. */
  flex?: number;
  render: (row: T) => ReactNode;
  /** Hide in phone (card) mode to keep cards short. */
  hideOnNarrow?: boolean;
  align?: "left" | "right";
};

type Props<T> = {
  columns: Column<T>[];
  rows: T[];
  keyOf: (row: T) => string | number;
  onRowPress?: (row: T) => void;
  emptyTitle?: string;
  emptyMessage?: string;
};

function Cell({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return typeof children === "string" || typeof children === "number" || children == null ? (
    <Text style={[styles.cellText, strong && styles.cellStrong]} numberOfLines={2}>
      {children ?? "—"}
    </Text>
  ) : (
    <>{children}</>
  );
}

/** Table on wide screens; stacked cards on phones. */
export function DataTable<T>({ columns, rows, keyOf, onRowPress, emptyTitle = "Nothing to show", emptyMessage }: Props<T>) {
  const wide = useIsWide();
  if (!rows.length) return <EmptyState title={emptyTitle} message={emptyMessage} />;

  if (!wide) {
    const [first, ...rest] = columns;
    return (
      <View style={styles.cards}>
        {rows.map((row) => (
          <Pressable
            key={keyOf(row)}
            onPress={onRowPress ? () => onRowPress(row) : undefined}
            disabled={!onRowPress}
            style={(s: PressState) => [styles.card, s.pressed && styles.rowHover]}
            accessibilityRole={onRowPress ? "button" : undefined}
          >
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>{first && <Cell strong>{first.render(row)}</Cell>}</View>
              {onRowPress && <Icon name="chevronRight" size={16} color={colors.subtle} />}
            </View>
            {rest
              .filter((c) => !c.hideOnNarrow)
              .map((c) => (
                <View key={c.key} style={styles.cardRow}>
                  <Text style={styles.cardLabel}>{c.label}</Text>
                  <View style={styles.cardValue}>
                    <Cell>{c.render(row)}</Cell>
                  </View>
                </View>
              ))}
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <ScrollView horizontal contentContainerStyle={styles.tableScroll}>
      <View style={styles.table}>
        <View style={[styles.row, styles.headRow]}>
          {columns.map((c) => (
            <Text key={c.key} style={[styles.head, { flex: c.flex ?? 1 }, c.align === "right" && styles.right]}>
              {c.label}
            </Text>
          ))}
          {onRowPress && <View style={styles.chevronCol} />}
        </View>
        {rows.map((row, i) => (
          <Pressable
            key={keyOf(row)}
            onPress={onRowPress ? () => onRowPress(row) : undefined}
            disabled={!onRowPress}
            style={(s: PressState) => [styles.row, i === rows.length - 1 && styles.lastRow, (s.pressed || s.hovered) && onRowPress && styles.rowHover]}
            accessibilityRole={onRowPress ? "button" : undefined}
          >
            {columns.map((c) => (
              <View key={c.key} style={[styles.cell, { flex: c.flex ?? 1 }, c.align === "right" && styles.cellRight]}>
                <Cell>{c.render(row)}</Cell>
              </View>
            ))}
            {onRowPress && (
              <View style={styles.chevronCol}>
                <Icon name="chevronRight" size={16} color={colors.placeholder} />
              </View>
            )}
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <View style={styles.pager}>
      <Text style={styles.pagerText}>
        Showing <Text style={styles.pagerStrong}>{from}–{to}</Text> of <Text style={styles.pagerStrong}>{total}</Text>
      </Text>
      <View style={styles.pagerButtons}>
        <Button label="Previous" size="sm" variant="secondary" disabled={page <= 1} onPress={() => onChange(page - 1)} />
        <Button label="Next" size="sm" variant="secondary" disabled={page >= pages} onPress={() => onChange(page + 1)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tableScroll: { flexGrow: 1 },
  table: { flex: 1, minWidth: 760 },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: colors.divider, paddingHorizontal: spacing.xl, minHeight: 56 },
  lastRow: { borderBottomWidth: 0 },
  headRow: { backgroundColor: colors.surfaceAlt, minHeight: 40 },
  head: { paddingRight: spacing.md, fontSize: font.size.xs, fontWeight: "500", color: colors.muted },
  right: { textAlign: "right" },
  cell: { paddingVertical: 10, paddingRight: spacing.md, justifyContent: "center" },
  cellRight: { alignItems: "flex-end" },
  cellText: { fontSize: font.size.md, color: colors.text },
  cellStrong: { fontWeight: "600", color: colors.ink },
  rowHover: { backgroundColor: colors.primaryTint },
  chevronCol: { width: 20, alignItems: "flex-end" },
  cards: { gap: spacing.sm, padding: spacing.md },
  card: { borderWidth: 1, borderColor: colors.divider, borderRadius: radius.lg, padding: spacing.lg, gap: 8, backgroundColor: colors.surface },
  cardTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: 2 },
  cardRow: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  cardLabel: { width: 104, fontSize: font.size.xs, color: colors.muted, paddingTop: 2 },
  cardValue: { flex: 1 },
  pager: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xl, borderTopWidth: 1, borderTopColor: colors.divider },
  pagerText: { color: colors.muted, fontSize: font.size.sm },
  pagerStrong: { color: colors.ink, fontWeight: "500" },
  pagerButtons: { flexDirection: "row", gap: spacing.sm },
});
