import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { CategoryFieldType, PeriodGranularity } from "@shared/domain";

export type CategoryField = {
  id: number;
  fieldKey: string;
  label: string;
  fieldType: CategoryFieldType;
  isRequired: boolean;
  options: { choices?: string[]; min?: number; max?: number } | null;
  sortOrder: number;
  archivedAt: string | null;
};

export type Category = {
  id: number;
  divisionId: number;
  divisionName: string;
  parentId: number | null;
  code: string;
  name: string;
  description: string | null;
  requiresSubOffice: boolean;
  periodGranularity: PeriodGranularity;
  sortOrder: number;
  archivedAt: string | null;
  updatedAt: string;
  fileCount: number;
  fields: CategoryField[];
};

/** How many binders a category holds per period, in plain words. */
export const PERIOD_LABELS: Record<PeriodGranularity, string> = {
  NONE: "No set period",
  DAY: "One binder per day",
  MONTH: "One binder per month",
  YEAR: "One binder per year",
};

export const FIELD_TYPE_LABELS: Record<CategoryFieldType, string> = {
  TEXT: "Text",
  NUMBER: "Number",
  DATE: "Date",
  SELECT: "Choice list",
  BOOLEAN: "Yes / No",
};

export const categoriesKey = ["categories"] as const;

/** The whole tree (both divisions); archived ones only when asked. */
export const useCategories = (includeArchived: boolean) =>
  useQuery({
    queryKey: [...categoriesKey, { includeArchived }],
    queryFn: () => api.get<{ items: Category[] }>("/categories", { includeArchived: String(includeArchived) }),
    select: (d) => d.items,
  });

/** Fields a category inherits from its ancestors, nearest parent last. */
export function inheritedFields(category: Category, all: Category[]) {
  const byId = new Map(all.map((c) => [c.id, c]));
  const chain: Category[] = [];
  let parent = category.parentId ? byId.get(category.parentId) : undefined;
  while (parent) {
    chain.unshift(parent);
    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  }
  return chain.flatMap((c) => c.fields.filter((f) => !f.archivedAt).map((f) => ({ ...f, from: c })));
}
