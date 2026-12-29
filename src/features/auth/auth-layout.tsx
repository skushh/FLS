import React, { type PropsWithChildren, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Rect, Text as SvgText } from "react-native-svg";

import { Backdrop } from "@/components/ui/backdrop";
import { Text } from "@/components/ui/text";
import { BrandMark } from "@/features/shell/app-shell";
import { useIsWide } from "@/hooks/use-layout";
import { colors, font, fontFamily, glassEffect, radius, shadow, spacing } from "@/theme/tokens";

type Spine = { h: number; c: string; lift?: number; tag?: string };

// Binder spines in CAGELCO blues; one lifted "being found" binder in amber.
const TOP: Spine[] = [
  { h: 96, c: "#2A4C9A" }, { h: 104, c: "#3A63BF" }, { h: 90, c: "#1F3A7A" }, { h: 100, c: "#4F7BD6" },
  { h: 106, c: "#F59E0B", lift: 16, tag: "B-3" }, { h: 94, c: "#2A4C9A" }, { h: 102, c: "#3A63BF" }, { h: 88, c: "#4F7BD6" }, { h: 98, c: "#1F3A7A" },
];
const BOTTOM: Spine[] = [
  { h: 100, c: "#3A63BF" }, { h: 92, c: "#1F3A7A" }, { h: 104, c: "#4F7BD6" }, { h: 96, c: "#2A4C9A" },
  { h: 102, c: "#3A63BF" }, { h: 90, c: "#4F7BD6" }, { h: 98, c: "#1F3A7A" }, { h: 104, c: "#2A4C9A" },
];

function spines(list: Spine[], base: number, startX: number, w: number, key: string) {
  let x = startX;
  return list.map((b, i) => {
    const bx = x;
    x += w + 6;
    const y = base - b.h - (b.lift ?? 0);
    const label = b.tag ? "#78350F" : "rgba(255,255,255,0.22)";
    return (
      <React.Fragment key={`${key}${i}`}>
        <Rect x={bx} y={y} width={w} height={b.h} rx={3} fill={b.c} />
        <Rect x={bx + 6} y={y + 14} width={w - 12} height={20} rx={2} fill={b.tag ? "#FFFBEB" : "rgba(255,255,255,0.14)"} />
        {b.tag ? (
          <SvgText x={bx + w / 2} y={y + 28} fontSize={10} fontFamily={fontFamily.bold} fontWeight="700" fill={label} textAnchor="middle">
            {b.tag}
          </SvgText>
        ) : (
          <Rect x={bx + 10} y={y + 22} width={w - 20} height={2} fill={label} />
        )}
        <Circle cx={bx + w / 2} cy={y + b.h - 16} r={4} fill="rgba(0,0,0,0.25)" />
      </React.Fragment>
    );
  });
}

function Shelves({ width }: { width: number }) {
  return (
    <Svg width={width} height={(width * 300) / 400} viewBox="0 0 400 300">
      {spines(TOP, 140, 18, 36, "t")}
      <Rect x={14} y={140} width={372} height={8} rx={2} fill="rgba(19,32,63,0.14)" />
      {spines(BOTTOM, 290, 22, 40, "b")}
      <Rect x={14} y={290} width={372} height={8} rx={2} fill="rgba(19,32,63,0.14)" />
    </Svg>
  );
}

/**
 * Two-panel layout for the public pages (sign in, create account, verify email):
 * a brand panel beside a frosted-glass form card on desktop, the card alone on phones,
 * all over the blue/orange haze.
 */
export function AuthLayout({
  children,
  formWidth = 380,
  header,
  footer,
}: PropsWithChildren<{
  formWidth?: number;
  /**
   * Long forms (create account): pass a fixed `header` and `footer` and only the
   * card's middle scrolls, so the page itself stays still and the submit button
   * is always in reach.
   */
  header?: ReactNode;
  footer?: ReactNode;
}>) {
  const { width } = useWindowDimensions();
  const wide = useIsWide();
  const scrollInCard = header !== undefined || footer !== undefined;
  const pad = wide ? 40 : 24;
  const cardWidth = { maxWidth: formWidth + 2 * pad };

  const brandRow = !wide && (
    <View style={styles.mobileBrand}>
      <BrandMark size={40} />
      <View>
        <Text style={styles.mobileName}>File Library System</Text>
        <Text style={styles.mobileOrg}>CAGELCO II · FRSD</Text>
      </View>
    </View>
  );

  const panel = wide && (
    <View style={styles.panel}>
      <View style={styles.panelBrand}>
        <BrandMark size={38} />
        <View>
          <Text style={styles.panelName}>File Library System</Text>
          <Text style={styles.panelOrg}>CAGELCO II · FRSD</Text>
        </View>
      </View>
      <View style={styles.panelArt}>
        <Shelves width={Math.min(440, width * 0.32)} />
      </View>
      <View>
        <Text style={styles.panelTitle}>
          Every binder <Text style={[styles.panelTitle, styles.panelTitleAccent]}>in its place.</Text>
        </Text>
        <Text style={styles.panelText}>
          Register binders, know exactly which shelf they sit on, and follow every transfer, loan and return.
        </Text>
      </View>
    </View>
  );

  const legal = <Text style={styles.footer}>Authorized personnel only. All activity is recorded.</Text>;

  if (scrollInCard) {
    return (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Backdrop variant="auth" />
        <View style={[styles.fixedPage, wide && styles.pageWide]}>
          {panel}
          <View style={[styles.fixedSide, wide && styles.formSideWide]}>
            <View style={styles.cardSlot}>
              <View style={[styles.form, styles.card, styles.cardFixed, !wide && styles.cardMobile, cardWidth]}>
                <View style={[styles.cardHeader, { paddingHorizontal: pad, paddingTop: pad }]}>
                  {brandRow}
                  {header}
                </View>
                <ScrollView
                  style={styles.cardBody}
                  contentContainerStyle={{ paddingHorizontal: pad, paddingVertical: spacing.xl }}
                  keyboardShouldPersistTaps="handled"
                >
                  {children}
                </ScrollView>
                {footer && <View style={[styles.cardFooter, { paddingHorizontal: pad, paddingBottom: pad }]}>{footer}</View>}
              </View>
            </View>
            {legal}
          </View>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Backdrop variant="auth" />
      <ScrollView contentContainerStyle={[styles.page, wide && styles.pageWide]} keyboardShouldPersistTaps="handled">
        {panel}
        <View style={[styles.formSide, wide && styles.formSideWide]}>
          <View style={[styles.form, styles.card, !wide && styles.cardMobile, cardWidth]}>
            {brandRow}
            {children}
          </View>
          {legal}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Page title + subtitle used inside AuthLayout. */
export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1 },
  pageWide: { flexDirection: "row", minHeight: "100%" },
  panel: { flex: 1.05, paddingHorizontal: 64, paddingVertical: 48, justifyContent: "space-between" },
  panelBrand: { flexDirection: "row", alignItems: "center", gap: 14 },
  panelName: { color: colors.ink, fontSize: font.size.lg, fontWeight: "600", letterSpacing: -0.2 },
  panelOrg: { color: colors.muted, fontSize: font.size.sm, marginTop: 2 },
  panelArt: { alignItems: "center", paddingVertical: spacing.xl },
  panelTitle: { color: colors.ink, fontSize: 44, lineHeight: 50, fontWeight: "700", letterSpacing: -1.6 },
  panelTitleAccent: { color: colors.primary },
  panelText: { color: colors.text, fontSize: font.size.lg, lineHeight: 27, marginTop: 14, maxWidth: 470 },
  formSide: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: 40, paddingBottom: spacing.xxl, justifyContent: "space-between" },
  formSideWide: { flex: 1, paddingHorizontal: 56, paddingVertical: 48, justifyContent: "center" },
  form: { width: "100%", alignSelf: "center" },
  card: { padding: 40, borderRadius: 24, backgroundColor: colors.glassStrong, borderWidth: 1, borderColor: colors.glassBorder, ...shadow.lg, ...glassEffect },
  cardMobile: { padding: 24, borderRadius: radius.xl },
  // Scroll-in-card mode: the page is exactly the screen; the card shrinks to fit and scrolls inside.
  fixedPage: { flex: 1 },
  fixedSide: { flex: 1, minHeight: 0, paddingHorizontal: spacing.lg, paddingTop: 24, paddingBottom: spacing.lg },
  cardSlot: { flex: 1, minHeight: 0, justifyContent: "center" },
  cardFixed: { padding: 0, maxHeight: "100%", flexShrink: 1, overflow: "hidden" },
  cardHeader: { paddingBottom: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  cardBody: { flexGrow: 0, flexShrink: 1 },
  cardFooter: { paddingTop: spacing.lg, gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider },
  mobileBrand: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 32 },
  mobileName: { color: colors.ink, fontSize: font.size.base, fontWeight: "600" },
  mobileOrg: { color: colors.muted, fontSize: font.size.xs, marginTop: 2 },
  title: { color: colors.ink, fontSize: 28, fontWeight: "700", letterSpacing: -0.8 },
  subtitle: { color: colors.muted, fontSize: font.size.md, lineHeight: 21, marginTop: 8 },
  footer: { color: colors.muted, fontSize: font.size.xs, textAlign: "center", marginTop: 32 },
});
