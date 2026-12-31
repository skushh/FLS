import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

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

/**
 * Turns an address of codes ("R1/S1/ROW1") into the names people use:
 * ["Room 1 (FRSD Office)", "Shelf 1", "Row 1"]. A code whose location is
 * unknown (not loaded yet) is shown as the code.
 */
export function usePlaceNames() {
  const { data = [] } = useLocations(true);
  return useMemo(() => {
    const byPath = new Map(data.map((l) => [l.path, l.name]));
    const parts = (path: string) => {
      const codes = path.split("/");
      return codes.map((c, i) => byPath.get(codes.slice(0, i + 1).join("/")) ?? c);
    };
    return {
      parts,
      /** "Room 1 (FRSD Office) › Shelf 1 › Row 1" */
      full: (path: string | null | undefined) => (path ? parts(path).join(" › ") : "—"),
      /** Everything below the top level, "Shelf 1 › Row 1" (the whole name for a top-level place). */
      inside: (path: string) => {
        const p = parts(path);
        return (p.length > 1 ? p.slice(1) : p).join(" › ");
      },
      /** The top-level place, "Room 1 (FRSD Office)". */
      top: (path: string) => parts(path)[0] ?? path,
    };
  }, [data]);
}

/** Binders here plus everything inside (by address prefix). */
export function binderTotal(loc: StorageLocation, all: StorageLocation[]) {
  const prefix = `${loc.path}/`;
  return all.reduce((n, l) => (l.id === loc.id || l.path.startsWith(prefix) ? n + l.fileCount : n), 0);
}
