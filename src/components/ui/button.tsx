import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableStateCallbackType } from "react-native";

import { Text } from "@/components/ui/text";
import { colors, font, radius, shadow, spacing } from "@/theme/tokens";
import { Dialog } from "./dialog";
import { Icon, type IconName } from "./icon";

type Variant = "primary" | "secondary" | "danger" | "ghost" | "subtle";

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  /** Stretch to the container width (forms on phones). */
  block?: boolean;
  accessibilityLabel?: string;
  /**
   * Ask before doing it. Every button that saves, sends or changes something
   * gets one, so a mis-click is always safe; the action runs only after
   * "Yes" in the confirmation window.
   */
  confirm?: ConfirmOptions;
};

export type ConfirmOptions = {
  title: string;
  message: string;
  /** Label of the button that goes ahead. Defaults to the button's own label. */
  confirmLabel?: string;
  /** Red confirm button, for actions that take something away. */
  danger?: boolean;
};

/** Pressable state on web also carries `hovered`. */
export type PressState = PressableStateCallbackType & { hovered?: boolean };

const look: Record<Variant, { bg: string; hover: string; pressed: string; fg: string; border: string; elevated?: boolean }> = {
  primary: { bg: colors.primary, hover: colors.primaryHover, pressed: colors.primaryPressed, fg: colors.onPrimary, border: colors.primary, elevated: true },
  secondary: { bg: colors.surface, hover: colors.surfaceAlt, pressed: colors.divider, fg: colors.ink, border: colors.border, elevated: true },
  danger: { bg: colors.surface, hover: colors.dangerSoft, pressed: "#FADBD8", fg: colors.danger, border: "#F0C4C0", elevated: true },
  ghost: { bg: "transparent", hover: colors.primaryTint, pressed: colors.primarySoft, fg: colors.primary, border: "transparent" },
  subtle: { bg: colors.surfaceAlt, hover: colors.divider, pressed: colors.border, fg: colors.text, border: "transparent" },
};

export function Button({ label, onPress, variant = "primary", icon, loading, disabled, size = "md", block, accessibilityLabel, confirm }: Props) {
  const v = look[variant];
  const inactive = disabled || loading;
  const [asking, setAsking] = useState(false);
  return (
    <>
    <Pressable
      onPress={confirm ? () => setAsking(true) : onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={(state: PressState) => [
        styles.base,
        styles[size],
        v.elevated && shadow.xs,
        { backgroundColor: state.pressed ? v.pressed : state.hovered ? v.hover : v.bg, borderColor: v.border },
        block && styles.block,
        inactive && styles.inactive,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={v.fg} />
        ) : icon ? (
          <Icon name={icon} size={size === "sm" ? 15 : 17} color={v.fg} />
        ) : null}
        <Text style={[styles.label, size === "sm" && styles.labelSm, { color: v.fg }]}>{label}</Text>
      </View>
    </Pressable>
    {confirm && asking && (
      <Dialog
        visible
        width={440}
        title={confirm.title}
        onClose={() => setAsking(false)}
        footer={
          <>
            <Button label="No, go back" variant="secondary" onPress={() => setAsking(false)} />
            <Button
              label={confirm.confirmLabel ?? label}
              variant={confirm.danger ? "danger" : "primary"}
              onPress={() => {
                setAsking(false);
                onPress?.();
              }}
            />
          </>
        }
      >
        <Text style={styles.confirmText}>{confirm.message}</Text>
      </Dialog>
    )}
    </>
  );
}

const styles = StyleSheet.create({
  confirmText: { fontSize: font.size.md, lineHeight: 22, color: colors.text },
  base: { borderWidth: 1, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  sm: { height: 32, paddingHorizontal: spacing.md },
  md: { height: 38, paddingHorizontal: 14 },
  lg: { height: 46, paddingHorizontal: spacing.xl },
  block: { alignSelf: "stretch" },
  inactive: { opacity: 0.5 },
  row: { flexDirection: "row", alignItems: "center", gap: 7 },
  label: { fontSize: font.size.md, fontWeight: "600", letterSpacing: -0.1 },
  labelSm: { fontSize: font.size.sm },
});
