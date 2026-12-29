import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import type { Role } from "./types";

export const useRoles = () =>
  useQuery({ queryKey: ["roles"], queryFn: () => api.get<{ items: Role[] }>("/roles"), select: (d) => d.items });
