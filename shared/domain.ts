/**
 * Shared domain vocabulary (stored enum values). Used by the database schema,
 * the API validators and the app, so all three always agree.
 *
 * Only fixed workflow states live here. Business classifications — divisions,
 * sub-offices, categories, location levels, roles — are database records and
 * are never hard-coded.
 */

/** Stored file status. "Overdue" is derived from an open loan past its due date. */
export const FILE_STATUSES = ["AVAILABLE", "BORROWED", "UNDER_TRANSFER", "ARCHIVED", "MISSING"] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];

/** Display status = stored status plus the computed OVERDUE state. */
export type DisplayFileStatus = FileStatus | "OVERDUE";

export const MOVEMENT_TYPES = [
  "REGISTERED",
  "LOCATION_ASSIGNED",
  "TRANSFER_STARTED",
  "TRANSFERRED",
  "TRANSFER_CANCELLED",
  "BORROWED",
  "RETURNED",
  "RESHUFFLED",
  "ARCHIVED",
  "RESTORED",
  "MARKED_MISSING",
  "MARKED_FOUND",
  "DETAILS_UPDATED",
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const PERIOD_GRANULARITIES = ["NONE", "DAY", "MONTH", "YEAR"] as const;
export type PeriodGranularity = (typeof PERIOD_GRANULARITIES)[number];

export const CATEGORY_FIELD_TYPES = ["TEXT", "NUMBER", "DATE", "SELECT", "BOOLEAN"] as const;
export type CategoryFieldType = (typeof CATEGORY_FIELD_TYPES)[number];

export const USER_STATUSES = ["ACTIVE", "DISABLED", "LOCKED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * Self sign-up requests: the employee registers, verifies the email, then the
 * Administrator approves (creating the account) or rejects it.
 */
export const ACCOUNT_REQUEST_STATUSES = ["PENDING_VERIFICATION", "PENDING_APPROVAL", "APPROVED", "REJECTED", "EXPIRED"] as const;
export type AccountRequestStatus = (typeof ACCOUNT_REQUEST_STATUSES)[number];

export const LOAN_STATUSES = ["OPEN", "RETURNED"] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const RETURN_CONDITIONS = ["GOOD", "DAMAGED", "INCOMPLETE"] as const;
export type ReturnCondition = (typeof RETURN_CONDITIONS)[number];

export const REMINDER_CHANNELS = ["IN_APP", "EMAIL", "VERBAL", "WRITTEN"] as const;
export type ReminderChannel = (typeof REMINDER_CHANNELS)[number];

export const TRANSFER_STATUSES = ["IN_TRANSIT", "COMPLETED", "CANCELLED"] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const RESHUFFLE_STATUSES = ["DRAFT", "APPLIED", "CANCELLED"] as const;
export type ReshuffleStatus = (typeof RESHUFFLE_STATUSES)[number];

export const BACKUP_TYPES = ["SCHEDULED", "MANUAL"] as const;
export const BACKUP_STATUSES = ["RUNNING", "SUCCESS", "FAILED"] as const;
