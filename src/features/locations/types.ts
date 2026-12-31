import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

export type LocationType = {
  id: number;
  code: string;
  name: string;
  level: number;
  isRoot: boolean;
  canHoldFiles: boolean;
  /** Types this type may be placed inside. */
  parentTypeIds: number[];
};

export type StorageLocation = {
  id: number;
  parentId: number | null;
  typeId: number;
  typeCode: string;
  typeName: string;
  canHoldFiles: boolean;
  code: string;
  name: string;
  /** Full address, e.g. "MAIN/R1/C02/S3". */
  path: string;
  depth: number;
  capacity: number | null;
  description: string | null;
  sortOrder: number;
  archivedAt: string | null;
  /** Binders placed directly here. */
  fileCount: number;
};

export const locationsKey = ["locations"] as const;

export const useLocations = (includeArchived: boolean) =>
  useQuery({
    queryKey: [...locationsKey, { includeArchived }],
    queryFn: () => api.get<{ items: StorageLocation[] }>("/locations", { includeArchived: String(includeArchived) }),
    select: (d) => d.items,
  });

export const useLocationTypes = () =>
  useQuery({
    queryKey: [...locationsKey, "types"],
    queryFn: () => api.get<{ items: LocationType[] }>("/locations/types"),
    select: (d) => d.items,
    staleTime: 10 * 60_000,
  });

/** "MAIN/R1/C02/S3" → "MAIN › R1 › C02 › S3" for display. */
export const prettyPath = (path: string) => path.split("/").join(" › ");

/** Binders here plus everything inside (by address prefix). */
export function binderTotal(loc: StorageLocation, all: StorageLocation[]) {
  const prefix = `${loc.path}/`;
  return all.reduce((n, l) => (l.id === loc.id || l.path.startsWith(prefix) ? n + l.fileCount : n), 0);
}
