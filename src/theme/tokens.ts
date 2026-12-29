import { Platform } from "react-native";

/**
 * FLS design tokens — "CAGELCO blue & amber, on glass".
 *
 * The cooperative's colours, taken from the FLS logo (assets/brand): blue for
 * actions and navigation, amber used sparingly as the accent, navy for depth.
 * Pages sit on a soft blue/amber haze
 * (see Backdrop) with frosted-glass floating chrome. Screens import from here
 * instead of hard-coding values, so the whole app can be re-themed from this file.
 */

export const colors = {
  // Brand
  primary: "#1D4ED8",
  primaryHover: "#1A45C2",
  primaryPressed: "#1E40AF",
  primarySoft: "#DFE8FD",
  primaryTint: "#F1F5FF",
  primaryRing: "rgba(29,78,216,0.20)",
  onPrimary: "#FFFFFF",
  accent: "#F59E0B", // logo amber: highlights
  accentSoft: "#FEF3C7",
  accentInk: "#B45309", // amber dark enough for small text on white (4.5:1)

  // Neutrals (slightly cool)
  ink: "#141A2E",
  text: "#2B3245",
  muted: "#646C82",
  subtle: "#8A91A5",
  placeholder: "#A3A9BA",
  border: "#DDE2EC",
  divider: "#ECEEF4",
  surface: "#FFFFFF",
  surfaceAlt: "#F6F7FB",
  background: "#F5F6FA",

  // Frosted glass (floating bar, menus, auth card)
  glass: "rgba(255,255,255,0.62)",
  glassStrong: "rgba(255,255,255,0.86)",
  glassBorder: "rgba(255,255,255,0.80)",
  glassHover: "rgba(20,26,46,0.06)",

  // Deep navy, for the rare dark surface
  deep: "#12243F", // logo navy
  deepRaised: "#1C2C52",
  deepText: "rgba(255,255,255,0.72)",
  deepMuted: "rgba(255,255,255,0.45)",

  // Feedback
  danger: "#B42318",
  dangerSoft: "#FDEDEC",
  warning: "#9A5306",
  warningSoft: "#FEF2E0",
  info: "#1D4ED8",
  infoSoft: "#E6EEFD",
} as const;

/**
 * File status colors. "OVERDUE" is not a stored status; it is computed from an
 * open loan whose due date has passed, but it still needs a display style.
 */
export const statusColors = {
  AVAILABLE: { fg: "#0F6B44", bg: "#E3F3EA", label: "Available" },
  BORROWED: { fg: "#1D4ED8", bg: "#E6EEFD", label: "Borrowed" },
  OVERDUE: { fg: "#B42318", bg: "#FDEDEC", label: "Overdue" },
  UNDER_TRANSFER: { fg: "#9A5B06", bg: "#FEF4E2", label: "Under Transfer" },
  ARCHIVED: { fg: "#4A5268", bg: "#EEF0F5", label: "Archived" },
  MISSING: { fg: "#7A1F1A", bg: "#FBE4E2", label: "Missing" },
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 6, md: 8, lg: 12, xl: 16, pill: 999 } as const;

/** Inter, loaded in the root layout. Weight → font file (Android needs the exact family per weight). */
export const fontFamily = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
} as const;

export const font = {
  size: { xs: 12, sm: 13, md: 14, base: 15, lg: 17, xl: 20, xxl: 24, display: 30 },
  weight: { regular: "400", medium: "500", semibold: "600", bold: "700", heavy: "700" },
} as const;

/** Soft, layered shadows (RN 0.76+ `boxShadow` works on web and native). */
export const shadow = {
  xs: { boxShadow: "0 1px 2px rgba(16,24,40,0.05)" },
  sm: { boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 1px 3px rgba(16,24,40,0.07)" },
  md: { boxShadow: "0 4px 12px rgba(16,24,40,0.06), 0 2px 4px rgba(16,24,40,0.04)" },
  lg: { boxShadow: "0 20px 48px rgba(16,24,40,0.18), 0 4px 12px rgba(16,24,40,0.08)" },
} as const;

/**
 * Frosted glass: blurs whatever scrolls underneath (web). On Android the
 * translucent fill alone is used, which still reads as a light glass panel.
 */
export const glassEffect = Platform.select({
  web: { backdropFilter: "blur(18px) saturate(170%)", WebkitBackdropFilter: "blur(18px) saturate(170%)" } as object,
  default: {},
});

/** Focus ring for inputs (web shows it as a soft halo). */
export const focusRing = Platform.select({
  web: { boxShadow: `0 0 0 3px ${colors.primaryRing}` },
  default: {},
});

/** Width at which layouts switch from phone (stacked) to desktop (side-by-side). */
export const breakpoints = { wide: 860, desktop: 1200 } as const;
