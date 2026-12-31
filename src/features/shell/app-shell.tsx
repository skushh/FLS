import { useQuery } from "@tanstack/react-query";
import { router, usePathname, type Href } from "expo-router";
import { useState, type PropsWithChildren } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { PressState } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Avatar } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icon";
import { FlsIcon, FlsLogo } from "@/components/ui/logo";
import { Text } from "@/components/ui/text";
import { useAuth } from "@/features/auth/auth-context";
import { useIsWide } from "@/hooks/use-layout";
import { api } from "@/lib/api";
import { Backdrop } from "@/components/ui/backdrop";
import { colors, font, glassEffect, radius, shadow, spacing } from "@/theme/tokens";
import { usePendingRequestCount } from "@/features/users/use-pending-requests";
import { isActivePath, visibleNav } from "./nav";

const go = (href: string) => router.navigate(href as Href);

/** Below this width the logo chip shows only the mark, not the name. */
const ROOMY = 1180;
/** Gap between the top of the screen and the floating bar. */
const FLOAT_TOP = 14;
const BAR_HEIGHT = 52;

/** The FLS app icon (assets/brand/fls-icon.svg). */
export function BrandMark({ size = 34 }: { size?: number }) {
  return <FlsIcon size={size} />;
}

function useUnreadCount() {
  const { data } = useQuery({
    queryKey: ["notifications", "unread-count"],
    queryFn: () => api.get<{ unreadCount: number }>("/notifications", { unread: "true", pageSize: 1 }),
    refetchInterval: 60_000,
  });
  return data?.unreadCount ?? 0;
}

const countLabel = (n: number) => (n > 99 ? "99+" : String(n));

/** The floating menu: a frosted-glass pill centred at the top. Icons only on phones. */
function NavPill({ iconsOnly }: { iconsOnly: boolean }) {
  const { can } = useAuth();
  const pathname = usePathname();
  const items = visibleNav(can).flatMap((s) => s.items);
  const badges: Record<string, number> = { accountRequests: usePendingRequestCount() };

  // Icons only. The page you are on also shows its name; on desktop, hovering
  // an icon shows its name in a small tag underneath.
  const buttons = items.map((item) => {
    const active = isActivePath(pathname, item.match);
    const badge = item.badge ? badges[item.badge] ?? 0 : 0;
    return (
      <Pressable
        key={item.href}
        onPress={() => go(item.href)}
        style={(s: PressState) => [
          styles.pillItem,
          !active && styles.pillItemIcon,
          active ? styles.pillItemActive : (s.hovered || s.pressed) && styles.pillItemHover,
        ]}
        accessibilityRole="link"
        accessibilityLabel={badge ? `${item.label}, ${badge} waiting` : item.label}
        accessibilityState={{ selected: active }}
      >
        {(s: PressState) => (
          <>
            <Icon name={item.icon} size={17} color={active ? colors.onPrimary : s.hovered ? colors.ink : colors.muted} />
            {active && <Text style={[styles.pillLabel, styles.pillLabelActive]}>{item.short}</Text>}
            {badge > 0 && (
              <View style={[styles.navBadge, active && styles.navBadgeOnActive]} pointerEvents="none">
                <Text style={styles.countText}>{countLabel(badge)}</Text>
              </View>
            )}
            {!active && !iconsOnly && s.hovered && (
              <View style={styles.tooltipAnchor} pointerEvents="none">
                <View style={styles.tooltip}>
                  <Text style={styles.tooltipText} numberOfLines={1}>{item.label}</Text>
                </View>
              </View>
            )}
          </>
        )}
      </Pressable>
    );
  });

  // Phones: icons only, and the pill scrolls sideways once the modules outgrow the screen.
  if (iconsOnly) {
    return (
      <View style={[styles.pill, styles.pillPhone]} role="navigation" aria-label="Main menu">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillScroll}>
          {buttons}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={styles.pill} role="navigation" aria-label="Main menu">
      {buttons}
    </View>
  );
}

function NotificationBell({ count }: { count: number }) {
  return (
    <Pressable
      onPress={() => go("/notifications")}
      style={(s: PressState) => [styles.roundButton, (s.hovered || s.pressed) && styles.roundButtonHover]}
      accessibilityRole="link"
      accessibilityLabel={`Notifications, ${count} unread`}
    >
      <Icon name="bell" size={18} color={colors.text} />
      {count > 0 && (
        <View style={styles.count}>
          <Text style={styles.countText}>{countLabel(count)}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** Avatar button that opens a small menu: who is signed in, and sign out. */
function AccountMenu({ showName, wide }: { showName: boolean; wide: boolean }) {
  const { user, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={(s: PressState) => [styles.accountButton, (s.hovered || s.pressed) && styles.roundButtonHover]}
        accessibilityRole="button"
        accessibilityLabel="Account menu"
      >
        <Avatar name={user?.fullName} size={32} />
        {showName && (
          <Text style={styles.accountName} numberOfLines={1}>
            {user?.fullName}
          </Text>
        )}
        {showName && <Icon name="chevronDown" size={15} color={colors.muted} />}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close menu" />
        <View style={[styles.menu, { top: insets.top + FLOAT_TOP + BAR_HEIGHT + 8, right: wide ? spacing.xl : spacing.md }]}>
          <View style={styles.menuHead}>
            <Avatar name={user?.fullName} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={styles.menuName} numberOfLines={1}>
                {user?.fullName}
              </Text>
              <Text style={styles.menuSub} numberOfLines={1}>
                @{user?.username} · {user?.roles[0]?.name ?? "No role"}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => {
              close();
              setConfirmSignOut(true);
            }}
            style={(s: PressState) => [styles.menuItem, (s.hovered || s.pressed) && styles.menuItemHover]}
            accessibilityRole="button"
          >
            <Icon name="logout" size={18} color={colors.danger} />
            <Text style={[styles.menuLabel, { color: colors.danger }]}>Sign out</Text>
          </Pressable>
        </View>
      </Modal>
      {confirmSignOut && (
        <ConfirmDialog
          visible
          title="Sign out?"
          message="You will need your password to sign in again."
          confirmLabel="Sign out"
          onConfirm={() => signOut()}
          onClose={() => setConfirmSignOut(false)}
        />
      )}
    </>
  );
}

/**
 * Every signed-in page: content scrolls under a floating top bar —
 * logo on the left, the menu pill in the centre, notifications and account on the right.
 */
export function AppShell({ children }: PropsWithChildren) {
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const unread = useUnreadCount();
  const roomy = wide && width >= ROOMY;
  const top = insets.top + FLOAT_TOP;

  return (
    <View style={styles.root}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={[
          wide ? styles.content : styles.contentMobile,
          { paddingTop: top + BAR_HEIGHT + (wide ? 30 : 18), paddingBottom: insets.bottom + spacing.xxxl },
        ]}
      >
        <View style={styles.contentInner}>{children}</View>
      </ScrollView>

      {/* The bar floats over the content; empty space in it lets clicks through. */}
      <View style={[styles.bar, { top, paddingHorizontal: wide ? spacing.xl : spacing.md }]} pointerEvents="box-none">
        {/* Phones: no logo badge, the menu takes that room. */}
        {wide ? (
        <Pressable onPress={() => go("/")} style={[styles.chip, styles.brandChip]} accessibilityRole="link" accessibilityLabel="File Library — Dashboard">
          {/* Inside the app: the plain monogram (fls-logo.svg). The sign-in pages use the tile. */}
          <FlsLogo height={wide ? 24 : 22} />
          {roomy && (
            <View>
              <Text style={styles.brandName}>File Library</Text>
              <Text style={styles.brandOrg}>CAGELCO II · FRSD</Text>
            </View>
          )}
        </Pressable>
        ) : (
          <NavPill iconsOnly />
        )}

        <View style={[styles.chip, styles.actionsChip]}>
          <NotificationBell count={unread} />
          <AccountMenu showName={roomy} wide={wide} />
        </View>

        {wide && (
          <View style={styles.center} pointerEvents="box-none">
            <NavPill iconsOnly={false} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.xxl },
  contentMobile: { paddingHorizontal: spacing.lg },
  contentInner: { width: "100%", maxWidth: 1200, alignSelf: "center" },

  bar: { position: "absolute", left: 0, right: 0, height: BAR_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", zIndex: 10 },
  center: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  chip: { height: BAR_HEIGHT, flexDirection: "row", alignItems: "center", borderRadius: radius.pill, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, ...shadow.md, ...glassEffect },
  brandChip: { gap: 10, paddingLeft: 16, paddingRight: 16 },
  actionsChip: { gap: 4, paddingHorizontal: 6 },
  brandName: { fontSize: font.size.md, fontWeight: "600", color: colors.ink, letterSpacing: -0.2 },
  brandOrg: { fontSize: 11, color: colors.muted, marginTop: 1, letterSpacing: 0.3, marginRight: 6 },

  pill: { height: BAR_HEIGHT, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, ...shadow.md, ...glassEffect },
  pillItem: { height: 40, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, borderRadius: radius.pill },
  pillPhone: { flexShrink: 1, paddingHorizontal: 0, marginRight: spacing.sm, overflow: "hidden" },
  pillScroll: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 6 },
  pillItemIcon: { width: 42, paddingHorizontal: 0, justifyContent: "center" },
  navBadge: { position: "absolute", top: 2, right: 2, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface },
  navBadgeOnActive: { top: -4, right: -4 },
  // Wider than the icon, so longer names are not cut off.
  tooltipAnchor: { position: "absolute", top: 48, left: -80, right: -80, alignItems: "center" },
  tooltip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.md, backgroundColor: colors.deep, ...shadow.md },
  tooltipText: { color: "#FFFFFF", fontSize: 12, fontWeight: "500" },
  pillItemHover: { backgroundColor: colors.glassHover },
  pillItemActive: { backgroundColor: colors.primary, boxShadow: "0 4px 12px rgba(29,78,216,0.30)" },
  pillLabel: { fontSize: font.size.sm, fontWeight: "500", color: colors.text },
  pillLabelActive: { color: colors.onPrimary, fontWeight: "600" },

  roundButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  roundButtonHover: { backgroundColor: colors.glassHover },
  accountButton: { height: 40, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 4, paddingRight: 4, borderRadius: radius.pill },
  accountName: { maxWidth: 150, fontSize: font.size.sm, fontWeight: "600", color: colors.ink },
  count: { position: "absolute", top: 3, right: 2, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderWidth: 2, borderColor: colors.surface },
  countText: { color: colors.onPrimary, fontSize: 9.5, fontWeight: "700" },

  menu: { position: "absolute", width: 280, maxWidth: "92%", padding: 6, borderRadius: radius.xl, backgroundColor: colors.glassStrong, borderWidth: 1, borderColor: colors.glassBorder, ...shadow.lg, ...glassEffect },
  menuHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, marginBottom: 4, borderBottomWidth: 1, borderBottomColor: colors.divider },
  menuName: { fontSize: font.size.md, fontWeight: "600", color: colors.ink },
  menuSub: { fontSize: 12, color: colors.muted, marginTop: 1 },
  menuItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, height: 42, paddingHorizontal: spacing.md, borderRadius: radius.md },
  menuItemHover: { backgroundColor: colors.surfaceAlt },
  menuLabel: { flex: 1, fontSize: font.size.md, fontWeight: "500", color: colors.ink },
});
