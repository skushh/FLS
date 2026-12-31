import type { PeriodGranularity } from "../../../../shared/domain";

/**
 * Initial reference data. This is the ONLY place the initial classifications
 * appear; after seeding they are ordinary database records that administrators
 * manage from the app.
 */

export const DEPARTMENTS = [{ code: "FRSD", name: "Finance and Related Services Department" }];

export const DIVISIONS = [
  { code: "FIN", name: "Finance Division", department: "FRSD" },
  { code: "CAET", name: "CAET Division", department: "FRSD" },
];

export const SUB_OFFICES = [
  { code: "APSO", name: "Aparri Sub-Office" },
  { code: "GSO", name: "Gonzaga Sub-Office" },
  { code: "MSO", name: "Magapit Sub-Office" },
  { code: "LSO", name: "Libertad Sub-Office" },
  { code: "SMSO", name: "Sanchez Mira Sub-Office" },
  { code: "MO", name: "Main Office" },
];

export type SeedCategory = {
  code: string;
  name: string;
  period: PeriodGranularity;
  requiresSubOffice?: boolean;
  children?: { code: string; name: string }[];
};

/**
 * Sub-offices are NOT stored as subcategories of CDCR/TDCR. They are a field on
 * each binder (requiresSubOffice), so the six offices exist once and
 * "inventory by sub-office" works across every category.
 *
 * Period granularity is a sensible default (one binder per month or per year)
 * and can be changed per category in the app.
 */
export const CATEGORIES: Record<string, SeedCategory[]> = {
  FIN: [
    {
      code: "CV",
      name: "Check Vouchers",
      period: "MONTH",
      children: [
        { code: "REGULAR", name: "Regular" },
        { code: "FIT-ALL", name: "FIT-ALL" },
        { code: "CEA-ALL", name: "CEA-ALL" },
        { code: "PSLMS", name: "PSLMS" },
        { code: "LOANS", name: "Loans" },
        { code: "SUBSIDIES", name: "Subsidies" },
      ],
    },
    { code: "JV", name: "Journal Vouchers", period: "MONTH" },
    { code: "CDCR", name: "Collection Daily Cash Report", period: "MONTH", requiresSubOffice: true },
    { code: "BIR", name: "BIR Forms", period: "MONTH" },
    { code: "LIQ", name: "MCT / MCRT / MST / OMH Liquidation", period: "MONTH" },
    { code: "RR", name: "RR", period: "MONTH" },
    { code: "BOOKS", name: "Accounting Books", period: "YEAR" },
    {
      code: "AR",
      name: "Annual Reports",
      period: "YEAR",
      children: [
        { code: "RSER-TWG", name: "RSER – TWG" },
        { code: "ERC-AR", name: "ERC – Annual Report" },
      ],
    },
  ],
  CAET: [
    { code: "TDCR", name: "Transaction Daily Cash Report", period: "MONTH", requiresSubOffice: true },
    { code: "URR", name: "Uniform Reportorial Report", period: "MONTH" },
    { code: "RATE", name: "RATE", period: "MONTH" },
  ],
};

/** Storage hierarchy levels and which level may sit inside which. Usual layout: Room → Shelf → Row. */
export const LOCATION_TYPES = [
  { code: "AREA", name: "Storage Area", level: 1, isRoot: true, canHoldFiles: false, parents: [] },
  // A room may stand alone (e.g. "Room 1 – FRSD Office") or sit in a storage area.
  { code: "ROOM", name: "Room", level: 2, isRoot: true, canHoldFiles: false, parents: ["AREA"] },
  { code: "CABINET", name: "Cabinet", level: 3, isRoot: false, canHoldFiles: true, parents: ["ROOM", "AREA"] },
  { code: "SHELF", name: "Shelf", level: 4, isRoot: false, canHoldFiles: true, parents: ["CABINET", "ROOM"] },
  // A row is one level of a shelf: "Shelf 1, Row 1".
  { code: "ROW", name: "Row", level: 5, isRoot: false, canHoldFiles: true, parents: ["SHELF"] },
  { code: "BOX", name: "Box", level: 6, isRoot: false, canHoldFiles: true, parents: ["ROW", "SHELF", "CABINET"] },
  { code: "FOLDER", name: "Folder", level: 7, isRoot: false, canHoldFiles: true, parents: ["BOX", "ROW", "SHELF", "CABINET"] },
];

export const SETTINGS: { key: string; value: unknown; description: string }[] = [
  { key: "organization.name", value: "CAGELCO II", description: "Cooperative name shown on reports and labels" },
  { key: "loans.default_days", value: 5, description: "Default number of days before a borrowed binder is due" },
  { key: "loans.max_days", value: 30, description: "Longest allowed borrowing period in days" },
  {
    key: "reshuffle.read_grace_days",
    value: 30,
    description: "Days an employee keeps read-only access to their previous sub-office after reshuffling",
  },
  {
    key: "notifications.head_events",
    value: ["FILE_ARCHIVED", "FILE_MARKED_MISSING", "TRANSFER_CROSS_AREA", "RESHUFFLE_APPLIED", "ROLE_CHANGED", "LOAN_OVERDUE"],
    description: "Events that notify the FRSD Head (Super Administrator)",
  },
  { key: "signup.enabled", value: true, description: "Allow employees to request an account from the sign-in page" },
  {
    key: "signup.allowed_email_domains",
    value: [],
    description: "If not empty, sign-up emails must end with one of these domains (e.g. [\"cagelco2.com\"])",
  },
  { key: "signup.verify_hours", value: 48, description: "Hours an email verification link stays valid" },
  { key: "security.session_hours", value: 12, description: "Hours before a session expires" },
  { key: "security.max_failed_logins", value: 5, description: "Failed sign-ins before an account is temporarily locked" },
  { key: "security.lockout_minutes", value: 15, description: "Minutes an account stays locked after too many failed sign-ins" },
];
