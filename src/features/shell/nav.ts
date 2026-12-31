import type { IconName } from "@/components/ui/icon";
import type { PermissionKey } from "@shared/permissions";

export type NavItem = {
  href: string;
  /** Path prefix used to highlight the active item. */
  match: string;
  label: string;
  /** Compact label for the floating top menu. */
  short: string;
  /** One-line description, shown on dashboard shortcuts. */
  description: string;
  icon: IconName;
  /** Shown when the user holds ANY of these. Empty = everyone signed in. */
  anyOf: PermissionKey[];
  /** Show a count of work waiting here on the menu icon. */
  badge?: "accountRequests" | "overdueLoans";
};

export type NavSection = { title: string; items: NavItem[] };

/**
 * Main menu (the floating bar at the top). Items appear as each phase delivers its module. Visibility is
 * a convenience; the API enforces every permission itself.
 */
export const NAV: NavSection[] = [
  {
    title: "Overview",
    items: [{ href: "/", match: "/", label: "Dashboard", short: "Dashboard", description: "Summary of the library", icon: "dashboard", anyOf: [] }],
  },
  {
    title: "Library",
    items: [
      { href: "/files", match: "/files", label: "File Registry", short: "Files", description: "Find, register and label binders", icon: "binder", anyOf: ["file.view"] },
      { href: "/loans", match: "/loans", label: "Borrowing", short: "Borrowing", description: "Lend binders and receive them back", icon: "lend", anyOf: ["loan.release", "loan.receive", "loan.view_borrower"], badge: "overdueLoans" },
      { href: "/locations", match: "/locations", label: "Storage Locations", short: "Locations", description: "Where every binder is kept", icon: "mapPin", anyOf: ["location.manage"] },
      { href: "/categories", match: "/categories", label: "Categories", short: "Categories", description: "How binders are grouped", icon: "folder", anyOf: ["category.manage"] },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/users", match: "/users", label: "User Management", short: "Users", description: "Accounts, roles and access", icon: "users", anyOf: ["user.manage"], badge: "accountRequests" },
      { href: "/employees", match: "/employees", label: "Employees", short: "Employees", description: "Borrowers and staff directory", icon: "idCard", anyOf: ["employee.manage"] },
      { href: "/roles", match: "/roles", label: "Roles & Permissions", short: "Roles", description: "What each role can do", icon: "shield", anyOf: ["role.manage", "user.manage"] },
      { href: "/audit-logs", match: "/audit-logs", label: "Audit Logs", short: "Audit", description: "Every sign-in and change", icon: "list", anyOf: ["audit.view"] },
    ],
  },
];

export const visibleNav = (can: (...k: PermissionKey[]) => boolean) =>
  NAV.map((s) => ({ ...s, items: s.items.filter((i) => i.anyOf.length === 0 || can(...i.anyOf)) })).filter((s) => s.items.length > 0);

export const isActivePath = (pathname: string, match: string) =>
  match === "/" ? pathname === "/" : pathname === match || pathname.startsWith(`${match}/`);

/** Label of the section the user is in, for the top bar. */
export const currentSection = (pathname: string) =>
  NAV.flatMap((s) => s.items).find((i) => isActivePath(pathname, i.match))?.label ?? (pathname.startsWith("/notifications") ? "Notifications" : "");
