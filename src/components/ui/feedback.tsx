import type { PropsWithChildren, ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from "react-native";

import { Text } from "@/components/ui/text";
import { colors, font, radius, shadow, spacing } from "@/theme/tokens";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";

export type Tone = "neutral" | "success" | "info" | "warning" | "danger";

const tones: Record<Tone, { fg: string; bg: string; dot: string }> = {
  neutral: { fg: "#4A5268", bg: "#EEF0F5", dot: "#8A91A5" },
  success: { fg: "#0F6B44", bg: "#E3F3EA", dot: "#1F9D63" },
  info: { fg: colors.info, bg: colors.infoSoft, dot: "#3B76E0" },
  warning: { fg: "#93550A", bg: colors.warningSoft, dot: "#D98A1C" },
  danger: { fg: colors.danger, bg: colors.dangerSoft, dot: "#E0493C" },
};

/** Status pill with a colored dot. */
export function Badge({ label, tone = "neutral", dot = true }: { label: string; tone?: Tone; dot?: boolean }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {dot && <View style={[styles.badgeDot, { backgroundColor: t.dot }]} />}
      <Text style={[styles.badgeText, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Card({ children, padded = true, style }: PropsWithChildren<{ padded?: boolean; style?: ViewStyle }>) {
  return <View style={[styles.card, padded && styles.cardPadded, style]}>{children}</View>;
}

/** Card section heading with optional actions on the right. */
export function CardHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <View style={styles.cardHeader}>
      <View style={{ flex: 1, minWidth: 200 }}>
        <Text style={styles.cardTitle}>{title}</Text>
        {subtitle && <Text style={styles.cardSubtitle}>{subtitle}</Text>}
      </View>
      {actions && <View style={styles.actions}>{actions}</View>}
    </View>
  );
}

export function PageHeader({ title, subtitle, eyebrow, actions }: { title: string; subtitle?: string; eyebrow?: string; actions?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {actions && <View style={styles.actions}>{actions}</View>}
    </View>
  );
}

export function Banner({ message, tone = "danger", icon = "alert" }: { message: string; tone?: Tone; icon?: IconName }) {
  const t = tones[tone];
  return (
    <View style={[styles.banner, { backgroundColor: t.bg }]} accessibilityRole="alert">
      <Icon name={icon} size={17} color={t.fg} />
      <Text style={[styles.bannerText, { color: t.fg }]}>{message}</Text>
    </View>
  );
}

export function LoadingView({ label = "Loading…" }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export function EmptyState({ title, message, icon = "list" }: { title: string; message?: string; icon?: IconName }) {
  return (
    <View style={styles.center}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={22} color={colors.subtle} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {message && <Text style={styles.muted}>{message}</Text>}
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return (
    <View style={styles.center}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.dangerSoft }]}>
        <Icon name="alert" size={22} color={colors.danger} />
      </View>
      <Text style={styles.emptyTitle}>Could not load this page</Text>
      <Text style={styles.muted}>{message}</Text>
      {onRetry && <Button label="Try again" variant="secondary" onPress={onRetry} />}
    </View>
  );
}

/** Label + value pair for detail panels. */
export function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {typeof value === "string" || typeof value === "number" || value == null ? <Text style={styles.fieldValue}>{value ?? "—"}</Text> : value}
    </View>
  );
}

/** Round initials avatar. */
export function Avatar({ name, size = 32, tone = "light" }: { name?: string | null; size?: number; tone?: "light" | "dark" }) {
  const initials = (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
        tone === "dark" ? { backgroundColor: colors.deepRaised } : { backgroundColor: colors.primarySoft },
      ]}
    >
      <Text style={[styles.avatarText, { fontSize: size * 0.38, color: tone === "dark" ? colors.accent : colors.primaryPressed }]}>{initials}</Text>
    </View>
  );
}

/** Two-line cell: primary text with a muted line under it (and an optional avatar). */
export function IdentityCell({ name, detail, avatar = true }: { name: string; detail?: string | null; avatar?: boolean }) {
  return (
    <View style={styles.identity}>
      {avatar && <Avatar name={name} size={34} />}
      <View style={{ flexShrink: 1 }}>
        <Text style={styles.identityName} numberOfLines={1}>
          {name}
        </Text>
        {!!detail && (
          <Text style={styles.identityDetail} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: font.size.xs, fontWeight: "500" },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.divider, ...shadow.sm },
  cardPadded: { padding: spacing.xl },
  cardHeader: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: spacing.md, marginBottom: spacing.lg },
  cardTitle: { fontSize: font.size.base, fontWeight: "600", color: colors.ink, letterSpacing: -0.1 },
  cardSubtitle: { fontSize: font.size.sm, color: colors.muted, marginTop: 3 },
  header: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: spacing.lg, marginBottom: spacing.xl },
  headerText: { flexShrink: 1, minWidth: 240 },
  eyebrow: { fontSize: font.size.xs, fontWeight: "600", color: colors.accentInk, letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "700", color: colors.ink, letterSpacing: -1 },
  subtitle: { fontSize: font.size.md, color: colors.muted, marginTop: 6, lineHeight: 21, maxWidth: 680 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  banner: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderRadius: radius.md, paddingVertical: 11, paddingHorizontal: spacing.md },
  bannerText: { flex: 1, fontSize: font.size.sm, lineHeight: 19 },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: spacing.xxxl, paddingHorizontal: spacing.xl, gap: spacing.sm },
  muted: { color: colors.muted, fontSize: font.size.sm, textAlign: "center", maxWidth: 420, lineHeight: 19 },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center", marginBottom: spacing.xs },
  emptyTitle: { color: colors.ink, fontSize: font.size.base, fontWeight: "600" },
  field: { gap: 5, minWidth: 160, flexGrow: 1, flexBasis: 180 },
  fieldLabel: { fontSize: font.size.xs, color: colors.muted, fontWeight: "500" },
  fieldValue: { fontSize: font.size.md, color: colors.ink, fontWeight: "500" },
  avatar: { alignItems: "center", justifyContent: "center" },
  avatarText: { fontWeight: "600" },
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  identityName: { fontSize: font.size.md, fontWeight: "500", color: colors.ink },
  identityDetail: { fontSize: font.size.xs, color: colors.muted, marginTop: 2 },
});
