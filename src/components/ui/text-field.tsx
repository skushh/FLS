import { useState, type ComponentRef, type Ref } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { inputFont, Text } from "@/components/ui/text";
import { colors, focusRing, font, radius, spacing } from "@/theme/tokens";
import { Icon, type IconName } from "./icon";

type Props = Omit<TextInputProps, "style"> & {
  label?: string;
  error?: string;
  hint?: string;
  icon?: IconName;
  required?: boolean;
  /** Adds a show/hide toggle for passwords. */
  password?: boolean;
  size?: "md" | "lg";
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

export function TextField({ label, error, hint, icon, required, password, size = "md", editable = true, ref, ...input }: Props) {
  const [focused, setFocused] = useState(false);
  const [reveal, setReveal] = useState(false);
  return (
    <View>
      {label && (
        <Text style={fieldStyles.label}>
          {label}
          {required && <Text style={styles.required}> *</Text>}
        </Text>
      )}
      <View>
        {icon && (
          <View style={styles.leadIcon} pointerEvents="none">
            <Icon name={icon} size={17} color={focused ? colors.primary : colors.subtle} />
          </View>
        )}
        <TextInput
          {...input}
          ref={ref}
          editable={editable}
          secureTextEntry={password ? !reveal : input.secureTextEntry}
          placeholderTextColor={colors.placeholder}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          accessibilityLabel={input.accessibilityLabel ?? label}
          style={[
            fieldStyles.box,
            size === "lg" && styles.lg,
            !!icon && styles.withIcon,
            password && styles.withToggle,
            input.multiline && styles.multiline,
            focused && fieldStyles.focused,
            !!error && fieldStyles.invalid,
            !editable && styles.disabled,
          ]}
        />
        {password && (
          <Pressable
            style={styles.toggle}
            onPress={() => setReveal((r) => !r)}
            accessibilityRole="button"
            accessibilityLabel={reveal ? "Hide password" : "Show password"}
          >
            <Icon name={reveal ? "eyeOff" : "eye"} size={17} color={colors.subtle} />
          </Pressable>
        )}
      </View>
      {error ? <Text style={fieldStyles.error}>{error}</Text> : hint ? <Text style={fieldStyles.hint}>{hint}</Text> : null}
    </View>
  );
}

export const fieldStyles = StyleSheet.create({
  label: { color: colors.ink, fontWeight: "500", fontSize: font.size.sm, marginBottom: 6 },
  box: {
    ...inputFont(),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 40,
    fontSize: font.size.md,
    color: colors.ink,
    outlineStyle: "none",
  } as object,
  focused: { borderColor: colors.primary, ...focusRing },
  invalid: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: font.size.xs, marginTop: 6 },
  hint: { color: colors.muted, fontSize: font.size.xs, marginTop: 6, lineHeight: 17 },
});

const styles = StyleSheet.create({
  required: { color: colors.danger },
  lg: { height: 46, fontSize: font.size.base },
  leadIcon: { position: "absolute", left: 12, top: 0, bottom: 0, justifyContent: "center", zIndex: 1 },
  withIcon: { paddingLeft: 38 },
  withToggle: { paddingRight: 44 },
  multiline: { height: 92, paddingTop: 10, textAlignVertical: "top" },
  disabled: { backgroundColor: colors.surfaceAlt, color: colors.muted },
  toggle: { position: "absolute", right: 4, top: 0, bottom: 0, width: 40, alignItems: "center", justifyContent: "center" },
});
