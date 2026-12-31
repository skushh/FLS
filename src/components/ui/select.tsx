import { useMemo, useRef, useState, type ComponentRef } from "react";
import { FlatList, Modal, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";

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

/**
 * Dropdown: the list opens right under the field, the same width as the field
 * (or above it when there is no room below). Long lists get a search box.
 * Works the same on web and Android.
 */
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
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const triggerRef = useRef<ComponentRef<typeof View>>(null);
  const screen = useWindowDimensions();

  // Measure where the field is on screen, then open the list there.
  const openList = () => {
    if (disabled) return;
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });
  };
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const choose = (v: V | null) => {
    onChange(v);
    close();
  };

  const GAP = 4;
  const MAX = 320;
  const below = anchor ? screen.height - (anchor.y + anchor.height) - GAP - 12 : 0;
  const above = anchor ? anchor.y - GAP - 12 : 0;
  const openUp = below < 200 && above > below;
  const listMax = Math.max(120, Math.min(MAX, openUp ? above : below));
  const position = anchor
    ? {
        left: Math.max(8, Math.min(anchor.x, screen.width - anchor.width - 8)),
        width: Math.min(anchor.width, screen.width - 16),
        ...(openUp ? { bottom: screen.height - anchor.y + GAP } : { top: anchor.y + anchor.height + GAP }),
        maxHeight: listMax,
      }
    : undefined;

  return (
    <View>
      {label && (
        <Text style={fieldStyles.label}>
          {label}
          {required && <Text style={{ color: colors.danger }}> *</Text>}
        </Text>
      )}
      <Pressable
        ref={triggerRef}
        onPress={openList}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? "Select"}: ${selected?.label ?? "none selected"}`}
        style={(s: PressState) => [
          fieldStyles.box,
          styles.trigger,
          s.hovered && !disabled && styles.triggerHover,
          open && styles.triggerOpen,
          !!error && fieldStyles.invalid,
          disabled && styles.disabled,
        ]}
      >
        <Text style={[styles.value, !selected && styles.placeholder]} numberOfLines={1}>
          {selected?.label ?? placeholder}
        </Text>
        <View style={open ? styles.chevronUp : undefined}>
          <Icon name="chevronDown" size={16} color={open ? colors.primary : colors.subtle} />
        </View>
      </Pressable>
      {!!error && <Text style={fieldStyles.error}>{error}</Text>}

      <Modal visible={open && !!anchor} transparent animationType="none" onRequestClose={close}>
        {/* Clicking anywhere outside the list closes it. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close list" />
        <View style={[styles.dropdown, position]}>
          {options.length > 7 && (
            <View style={styles.searchWrap}>
              <View style={styles.searchIcon} pointerEvents="none">
                <Icon name="search" size={15} color={colors.subtle} />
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
                  {active && <Icon name="check" size={16} color={colors.primary} />}
                </Pressable>
              );
            }}
          />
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
  triggerOpen: { borderColor: colors.primary },
  chevronUp: { transform: [{ rotate: "180deg" }] },
  dropdown: { position: "absolute", backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: "hidden", ...shadow.lg },
  searchWrap: { padding: spacing.sm, paddingBottom: 4 },
  searchIcon: { position: "absolute", left: spacing.sm + 11, top: spacing.sm, bottom: 4, justifyContent: "center", zIndex: 1 },
  search: { paddingLeft: 34, height: 36 },
  list: { padding: 4 },
  option: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 9, paddingHorizontal: spacing.md, borderRadius: radius.md },
  optionHover: { backgroundColor: colors.surfaceAlt },
  optionActive: { backgroundColor: colors.primaryTint },
  optionLabel: { fontSize: font.size.md, color: colors.ink },
  optionLabelActive: { fontWeight: "600", color: colors.primaryPressed },
  optionHint: { fontSize: font.size.xs, color: colors.muted, marginTop: 2, lineHeight: 16 },
  none: { fontSize: font.size.md, color: colors.muted },
  empty: { color: colors.muted, padding: spacing.lg, textAlign: "center" },
});
