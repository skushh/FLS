import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

export type Department = { id: number; code: string; name: string; isActive: boolean };
export type Division = { id: number; departmentId: number; code: string; name: string; isActive: boolean };
export type SubOffice = { id: number; code: string; name: string; isActive: boolean; sortOrder: number };

// Reference data changes rarely; cache it for five minutes.
const STALE = 5 * 60_000;

export const useDepartments = () =>
  useQuery({ queryKey: ["org", "departments"], queryFn: () => api.get<{ items: Department[] }>("/org/departments"), staleTime: STALE, select: (d) => d.items });

export const useDivisions = () =>
  useQuery({ queryKey: ["org", "divisions"], queryFn: () => api.get<{ items: Division[] }>("/org/divisions"), staleTime: STALE, select: (d) => d.items });

export const useSubOffices = () =>
  useQuery({ queryKey: ["org", "sub-offices"], queryFn: () => api.get<{ items: SubOffice[] }>("/org/sub-offices"), staleTime: STALE, select: (d) => d.items });
