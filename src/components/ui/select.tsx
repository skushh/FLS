import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from "react-native";

import { Text } from "@/components/ui/text";
import { colors, font, radius, shadow, spacing } from "@/theme/tokens";
import type { PressState } from "./button";
import { Icon } from "./icon";
import { fieldStyles } from "./text-field";

export type Option<V extends string | number> = { value: V; label: string; hint?: string };

type Props<V extends string | number> = {
  label?: string;
  value: V | null | undefined;
  options: Option<V>[];
  onChange: (value: V | null) => void;
  placeholder?: string;
  error?: string;
  required?: boolean;
  /** Show a "None" choice that clears the value. */
  clearable?: boolean;
  disabled?: boolean;
};

/** Dropdown that opens a searchable list. Works the same on web and Android. */
export function Select<V extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = "Select…",
  error,
  required,
  clearable,
  disabled,
}: Props<V>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const choose = (v: V | null) => {
    onChange(v);
    setOpen(false);
    setQuery("");
  };

  return (
    <View>
      {label && (
        <Text style={fieldStyles.label}>
          {label}
          {required && <Text style={{ color: colors.danger }}> *</Text>}
        </Text>
      )}
      <Pressable
        onPress={() => !disabled && setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? "Select"}: ${selected?.label ?? "none selected"}`}
        style={(s: PressState) => [
          fieldStyles.box,
          styles.trigger,
          s.hovered && !disabled && styles.triggerHover,
          !!error && fieldStyles.invalid,
          disabled && styles.disabled,
        ]}
      >
        <Text style={[styles.value, !selected && styles.placeholder]} numberOfLines={1}>
          {selected?.label ?? placeholder}
        </Text>
        <Icon name="chevronDown" size={16} color={colors.subtle} />
      </Pressable>
      {!!error && <Text style={fieldStyles.error}>{error}</Text>}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="Close list" />
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{label ?? "Select an option"}</Text>
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
                <Icon name="close" size={18} />
              </Pressable>
            </View>
            {options.length > 7 && (
              <View style={styles.searchWrap}>
                <View style={styles.searchIcon} pointerEvents="none">
                  <Icon name="search" size={16} color={colors.subtle} />
                </View>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search…"
                  placeholderTextColor={colors.placeholder}
                  style={[fieldStyles.box, styles.search]}
                  autoFocus
                />
              </View>
            )}
            <FlatList
              data={filtered}
              keyExtractor={(o) => String(o.value)}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.list}
              ListHeaderComponent={
                clearable ? (
                  <Pressable style={(s: PressState) => [styles.option, s.hovered && styles.optionHover]} onPress={() => choose(null)}>
                    <Text style={styles.none}>None</Text>
                  </Pressable>
                ) : undefined
              }
              ListEmptyComponent={<Text style={styles.empty}>No matches.</Text>}
              renderItem={({ item }) => {
                const active = item.value === value;
                return (
                  <Pressable
                    style={(s: PressState) => [styles.option, (s.hovered || s.pressed) && styles.optionHover, active && styles.optionActive]}
                    onPress={() => choose(item.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{item.label}</Text>
                      {item.hint && (
                        <Text style={styles.optionHint} numberOfLines={2}>
                          {item.hint}
                        </Text>
                      )}
                    </View>
                    {active && <Icon name="check" size={17} color={colors.primary} />}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  triggerHover: { borderColor: "#C3C9D6" },
  value: { flex: 1, fontSize: font.size.md, color: colors.ink },
  placeholder: { color: colors.placeholder },
  disabled: { backgroundColor: colors.surfaceAlt },
  backdrop: { flex: 1, backgroundColor: "rgba(12,18,36,0.42)", justifyContent: "center", alignItems: "center", padding: spacing.lg },
  sheet: { width: "100%", maxWidth: 440, maxHeight: "78%", backgroundColor: colors.surface, borderRadius: radius.xl, overflow: "hidden", ...shadow.lg },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.md },
  sheetTitle: { fontSize: font.size.base, fontWeight: "600", color: colors.ink },
  close: { padding: 4, marginRight: -4 },
  searchWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  searchIcon: { position: "absolute", left: spacing.lg + 12, top: 0, bottom: spacing.sm, justifyContent: "center", zIndex: 1 },
  search: { paddingLeft: 36 },
  list: { paddingHorizontal: spacing.sm, paddingBottom: spacing.md },
  option: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 10, paddingHorizontal: spacing.md, borderRadius: radius.md },
  optionHover: { backgroundColor: colors.surfaceAlt },
  optionActive: { backgroundColor: colors.primaryTint },
  optionLabel: { fontSize: font.size.md, color: colors.ink },
  optionLabelActive: { fontWeight: "600", color: colors.primaryPressed },
  optionHint: { fontSize: font.size.xs, color: colors.muted, marginTop: 2, lineHeight: 16 },
  none: { fontSize: font.size.md, color: colors.muted },
  empty: { color: colors.muted, padding: spacing.lg, textAlign: "center" },
});
