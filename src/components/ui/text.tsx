import { StyleSheet, Text as RNText, type TextProps } from "react-native";

import { colors, fontFamily } from "@/theme/tokens";

/**
 * App-wide Text: applies the Inter typeface and picks the right font file for
 * the requested fontWeight (Android cannot synthesize weights for custom fonts).
 * Use this instead of react-native's Text everywhere.
 */
const familyFor = (weight: unknown) => {
  const w = String(weight ?? "400");
  if (w === "bold" || Number(w) >= 700) return fontFamily.bold;
  if (Number(w) >= 600) return fontFamily.semibold;
  if (Number(w) >= 500) return fontFamily.medium;
  return fontFamily.regular;
};

export function Text({ style, ...props }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  return <RNText {...props} style={[base.text, flat, { fontFamily: flat.fontFamily ?? familyFor(flat.fontWeight) }]} />;
}

/** Same mapping for TextInput styles. */
export const inputFont = (weight?: string) => ({ fontFamily: familyFor(weight) });

const base = StyleSheet.create({ text: { color: colors.text } });
