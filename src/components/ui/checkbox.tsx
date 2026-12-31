import { Pressable, StyleSheet, View } from "react-native";

import { colors, font, radius, spacing } from "@/theme/tokens";
import { Icon } from "./icon";
import { Text } from "./text";

/** A labelled checkbox. `hint` explains the choice under the label. */
export function Checkbox({
  label,
  hint,
  checked,
  onChange,
  disabled,
  error,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  error?: string;
}) {
  return (
    <View>
      <Pressable
        onPress={disabled ? undefined : () => onChange(!checked)}
        disabled={disabled}
        style={styles.row}
        accessibilityRole="checkbox"
        accessibilityState={{ checked, disabled }}
        accessibilityLabel={label}
      >
        <View style={[styles.box, checked && styles.boxOn, disabled && styles.boxDisabled]}>
          {checked && <Icon name="check" size={14} color={colors.onPrimary} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, disabled && styles.labelDisabled]}>{label}</Text>
          {hint && <Text style={styles.hint}>{hint}</Text>}
        </View>
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  box: { width: 20, height: 20, marginTop: 1, borderRadius: radius.sm - 1, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  boxDisabled: { opacity: 0.5 },
  label: { fontSize: font.size.md, fontWeight: "500", color: colors.ink },
  labelDisabled: { color: colors.muted },
  hint: { fontSize: font.size.sm, color: colors.muted, marginTop: 2, lineHeight: 19 },
  error: { fontSize: font.size.sm, color: colors.danger, marginTop: 6, marginLeft: 32 },
});
