/**
 * Permission catalog — the single list of permission keys the code knows about.
 *
 * Roles are NOT defined in code: they live in the `roles` / `role_permissions`
 * tables and administrators can change them. The `DEFAULT_ROLE_GRANTS` below are
 * only used by the seed script to create the initial roles.
 *
 * The server checks these keys on every request (business rule 7). The app uses
 * the same keys only to hide navigation and buttons; that is a convenience, never
 * the security boundary.
 */

export const PERMISSIONS = {
  // Dashboard & search
  "dashboard.view": "View the dashboard",
  "file.view": "View and search file records",

  // File registry
  "file.create": "Register new files",
  "file.update": "Edit file information",
  "file.archive": "Archive and restore files",
  "file.mark_missing": "Mark a file as missing or found",
  "file.print_label": "Print file information and QR labels",

  // Borrowing — borrower identity is sensitive (viewers must not see it)
  "loan.view": "View borrowing status of files",
  "loan.view_borrower": "See who borrowed a file and borrowing history",
  "loan.release": "Release (lend) files to borrowers",
  "loan.receive": "Receive returned files",
  "loan.notify_borrower": "Send return reminders to borrowers",

  // Transfers & movement history
  "transfer.create": "Transfer files between locations",
  "movement.view": "View file movement history",

  // Master data
  "category.manage": "Manage categories, subcategories and their fields",
  "location.view": "View storage locations",
  "location.manage": "Manage storage areas, cabinets, shelves and boxes",
  "employee.view": "View the employee directory",
  "employee.manage": "Manage the employee directory",

  // Reshuffling
  "reshuffle.view": "View employee assignments and reshuffling history",
  "reshuffle.manage": "Create and apply reshuffling activities",

  // Reports
  "report.view": "View and export reports",

  // Administration
  "user.manage": "Manage user accounts",
  "role.manage": "Manage roles and permissions",
  "audit.view": "View system audit logs",
  "settings.manage": "Manage system settings",
  "backup.view": "View backup history",
  "backup.run": "Run a manual database backup",
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

/** Module name derived from the key prefix, used to group permissions in the UI. */
export const permissionModule = (key: PermissionKey): string => key.slice(0, key.indexOf("."));

/**
 * How far a role grant reaches.
 * - GLOBAL: everything.
 * - DIVISION: only records of one division (Finance or CAET).
 * - SUB_OFFICE: only records of one sub-office.
 */
export const SCOPE_TYPES = ["GLOBAL", "DIVISION", "SUB_OFFICE"] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

/** Initial roles. `rank` stops a lower-ranked admin from managing a higher-ranked user. */
export const DEFAULT_ROLES: {
  code: string;
  name: string;
  description: string;
  rank: number;
  grants: PermissionKey[] | "ALL";
}[] = [
  {
    code: "SUPER_ADMIN",
    name: "Super Administrator (FRSD Head)",
    description:
      "Full departmental visibility, consolidated reports, system-wide audit logs, and control over administrator access. Receives notifications of sensitive operations.",
    rank: 100,
    grants: "ALL",
  },
  {
    code: "ADMIN",
    name: "Administrator (Secretary)",
    description:
      "Day-to-day system administration: users, categories, locations, borrowing, transfers, reshuffling, reports and backups.",
    rank: 80,
    grants: [
      "dashboard.view", "file.view", "file.create", "file.update", "file.archive",
      "file.mark_missing", "file.print_label",
      "loan.view", "loan.view_borrower", "loan.release", "loan.receive", "loan.notify_borrower",
      "transfer.create", "movement.view",
      "category.manage", "location.view", "location.manage", "employee.view", "employee.manage",
      "reshuffle.view", "reshuffle.manage", "report.view",
      "user.manage", "audit.view", "settings.manage", "backup.view", "backup.run",
      // Not granted: role.manage (only the FRSD Head changes what roles can do).
    ],
  },
  {
    code: "FRSD_STAFF",
    name: "FRSD Employee",
    description:
      "Finance or CAET division staff. Registers and manages files, processes transfers and borrowing within the assigned division scope. Borrower names are visible only to the Administrator and Super Administrator.",
    rank: 50,
    grants: [
      "dashboard.view", "file.view", "file.create", "file.update", "file.print_label",
      "loan.view", "loan.release", "loan.receive",
      "transfer.create", "movement.view", "location.view", "reshuffle.view",
    ],
  },
  {
    code: "VIEWER",
    name: "Viewer",
    description:
      "Employees outside FRSD. Can view and search file descriptions and availability only — no borrower identity, history or administrative access.",
    rank: 10,
    grants: ["file.view", "loan.view", "location.view"],
  },
];
