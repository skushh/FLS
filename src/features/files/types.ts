import { useQuery } from "@tanstack/react-query";

import type { Tone } from "@/components/ui/feedback";
import type { Loan } from "@/features/loans/types";
import { api, type Page } from "@/lib/api";
import type { CategoryFieldType, FileStatus, MovementType, PeriodGranularity } from "@shared/domain";

/** One binder as it appears in lists. */
export type FileSummary = {
  id: number;
  fileCode: string;
  title: string;
  divisionId: number;
  divisionCode: string;
  divisionName: string;
  categoryId: number;
  categoryCode: string;
  categoryLabel: string;
  subOfficeId: number | null;
  subOfficeCode: string | null;
  subOfficeName: string | null;
  periodYear: number | null;
  periodMonth: number | null;
  documentDate: string | null;
  periodLabel: string | null;
  volumeNo: number;
  status: FileStatus;
  locationId: number | null;
  locationName: string | null;
  locationPath: string | null;
  /** When the binder is out: its due date (YYYY-MM-DD) and whether that has passed. */
  dueDate: string | null;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
};

export type FileField = {
  id: number;
  fieldKey: string;
  label: string;
  fieldType: CategoryFieldType;
  isRequired: boolean;
  options: { choices?: string[]; min?: number; max?: number } | null;
  /** Field was archived; shown only because this binder has a value. */
  archived: boolean;
};

export type Movement = {
  id: number;
  movementType: MovementType;
  fromPath: string | null;
  toPath: string | null;
  fromStatus: FileStatus | null;
  toStatus: FileStatus | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  reason: string | null;
  remarks: string | null;
  actorName: string;
  actorSubOffice: string | null;
  occurredAt: string;
};

export type FileDetail = FileSummary & {
  description: string | null;
  coverageFrom: string | null;
  coverageTo: string | null;
  dateReceived: string | null;
  metadata: Record<string, unknown>;
  remarks: string | null;
  archivedAt: string | null;
  version: number;
  registeredByName: string | null;
  updatedByName: string | null;
  locationTypeName: string | null;
  category: { id: number; code: string; name: string; periodGranularity: PeriodGranularity; requiresSubOffice: boolean };
  fields: FileField[];
  /** Only for roles with movement.view. */
  movements?: Movement[];
  /** The open loan (null when on the shelf). Only for roles with loan.view. */
  loan?: Loan | null;
  /** Past loans, only for roles that may see borrowers. */
  loanHistory?: Loan[];
};

export type DivisionScope = "ALL" | number[];
export type FilePage = Page<FileSummary> & { scope: { view: DivisionScope; create: DivisionScope } };

export type FileFilters = {
  q?: string;
  divisionId?: number | null;
  categoryId?: number | null;
  subOfficeId?: number | null;
  locationId?: number | null;
  periodYear?: number | null;
  status?: FileStatus | null;
  sort?: "recent" | "code" | "title" | "period";
  page?: number;
  pageSize?: number;
};

export const filesKey = ["files"] as const;

const clean = (f: FileFilters) =>
  Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]));

export const useFiles = (filters: FileFilters, enabled = true) =>
  useQuery({
    queryKey: [...filesKey, "list", filters],
    queryFn: () => api.get<FilePage>("/files", clean(filters)),
    placeholderData: (prev) => prev,
    enabled,
  });

export const useFile = (id: number) =>
  useQuery({ queryKey: [...filesKey, "detail", id], queryFn: () => api.get<FileDetail>(`/files/${id}`), enabled: Number.isFinite(id) && id > 0 });

export const STATUS_LABELS: Record<FileStatus, string> = {
  AVAILABLE: "Available",
  BORROWED: "Borrowed",
  UNDER_TRANSFER: "In transfer",
  ARCHIVED: "Archived",
  MISSING: "Missing",
};

export const STATUS_TONES: Record<FileStatus, Tone> = {
  AVAILABLE: "success",
  BORROWED: "info",
  UNDER_TRANSFER: "warning",
  ARCHIVED: "neutral",
  MISSING: "danger",
};

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  REGISTERED: "Registered",
  LOCATION_ASSIGNED: "Location assigned",
  TRANSFER_STARTED: "Transfer started",
  TRANSFERRED: "Transferred",
  TRANSFER_CANCELLED: "Transfer cancelled",
  BORROWED: "Borrowed",
  RETURNED: "Returned",
  RESHUFFLED: "Reshuffled",
  ARCHIVED: "Archived",
  RESTORED: "Restored",
  MARKED_MISSING: "Marked missing",
  MARKED_FOUND: "Found",
  DETAILS_UPDATED: "Details edited",
};

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Readable names for the stored columns, for the edit history. */
export const FIELD_NAMES: Record<string, string> = {
  title: "Title",
  description: "Description",
  subOfficeId: "Sub-office",
  periodYear: "Year",
  periodMonth: "Month",
  documentDate: "Date",
  coverageFrom: "Coverage from",
  coverageTo: "Coverage to",
  volumeNo: "Volume",
  dateReceived: "Date received",
  metadata: "Extra details",
  remarks: "Remarks",
};

/** Same "Period" wording everywhere: "March 2026", "2026", or the coverage dates. */
export function periodText(f: Pick<FileSummary, "periodLabel" | "volumeNo">) {
  return [f.periodLabel, f.volumeNo > 1 ? `Vol. ${f.volumeNo}` : null].filter(Boolean).join(" · ") || "—";
}
