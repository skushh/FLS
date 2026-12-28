/**
 * FLS design tokens.
 *
 * Green is the primary accent (cooperative identity) on neutral white and
 * light-gray surfaces. Screens import from here instead of hard-coding colors,
 * so the whole app can be re-themed from one file.
 */

export const colors = {
  // Brand
  primary: "#15803D",
  primaryPressed: "#166534",
  primarySoft: "#DCFCE7",
  primaryTint: "#F0FDF4",
  onPrimary: "#FFFFFF",

  // Neutrals (slightly green-tinted grays)
  ink: "#14201A",
  text: "#1F2A24",
  muted: "#5B6660",
  subtle: "#8A948E",
  placeholder: "#98A29C",
  border: "#D5DBD7",
  divider: "#E7EBE8",
  surface: "#FFFFFF",
  surfaceAlt: "#F4F6F5",
  background: "#F7F8F7",

  // Feedback
  danger: "#B42318",
  dangerSoft: "#FDECEB",
  warning: "#B45309",
  warningSoft: "#FEF3C7",
  info: "#1D4ED8",
  infoSoft: "#DBEAFE",
} as const;

/**
 * File status colors. "OVERDUE" is not a stored status; it is computed from an
 * open loan whose due date has passed, but it still needs a display style.
 */
export const statusColors = {
  AVAILABLE: { fg: "#166534", bg: "#DCFCE7", label: "Available" },
  BORROWED: { fg: "#1E40AF", bg: "#DBEAFE", label: "Borrowed" },
  OVERDUE: { fg: "#B42318", bg: "#FDECEB", label: "Overdue" },
  UNDER_TRANSFER: { fg: "#92400E", bg: "#FEF3C7", label: "Under Transfer" },
  ARCHIVED: { fg: "#4B5563", bg: "#E5E7EB", label: "Archived" },
  MISSING: { fg: "#7E1D1D", bg: "#FDE2E2", label: "Missing" },
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;

export const font = {
  size: { xs: 12, sm: 13, md: 14, base: 16, lg: 18, xl: 22, xxl: 28, display: 32 },
  weight: { regular: "400", medium: "500", semibold: "600", bold: "700", heavy: "800" },
} as const;

/** Width at which layouts switch from phone (stacked) to desktop (side-by-side). */
export const breakpoints = { wide: 860, desktop: 1200 } as const;
