import { useQuery } from "@tanstack/react-query";

import { api, type Page } from "@/lib/api";
import type { LoanStatus, ReturnCondition } from "@shared/domain";

/**
 * One loan. `borrower`, `releasedByName` and `receivedByName` arrive only for
 * the Administrator and the FRSD Head; `purpose` and notes only for people who
 * lend or receive binders.
 */
export type Loan = {
  id: number;
  loanNo: string;
  status: LoanStatus;
  borrowedAt: string;
  dueAt: string;
  /** YYYY-MM-DD in office time. */
  dueDate: string;
  overdue: boolean;
  daysOverdue: number;
  returnedAt: string | null;
  condition: ReturnCondition | null;
  purpose?: string;
  remarks?: string | null;
  returnRemarks?: string | null;
  borrower?: { id?: number; employeeNo: string; fullName: string; departmentName: string };
  releasedByName?: string | null;
  receivedByName?: string | null;
};

export type LoanRow = Loan & { fileId: number; fileCode: string; fileTitle: string; divisionCode: string };

export type LoanState = "out" | "overdue" | "returned" | "all";

export type LoanPage = Page<LoanRow> & { counts: { out: number; overdue: number }; canSeeBorrower: boolean };

export type LoanRules = { defaultDays: number; maxDays: number; today: string; defaultDueDate: string; latestDueDate: string };

export type Borrower = { id: number; employeeNo: string; fullName: string };

export const loansKey = ["loans"] as const;

export const useLoans = (filters: { state?: LoanState; q?: string; page?: number; pageSize?: number }, enabled = true) =>
  useQuery({
    queryKey: [...loansKey, "list", filters],
    queryFn: () =>
      api.get<LoanPage>(
        "/loans",
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])),
      ),
    placeholderData: (prev) => prev,
    enabled,
  });

export const useLoanRules = (enabled = true) =>
  useQuery({ queryKey: [...loansKey, "rules"], queryFn: () => api.get<LoanRules>("/loans/rules"), enabled, staleTime: 60_000 });

export const CONDITION_LABELS: Record<ReturnCondition, string> = {
  GOOD: "Good",
  DAMAGED: "Damaged",
  INCOMPLETE: "Incomplete",
};

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "15 Jan 2027" from "2027-01-15". */
export function dayText(date: string | null | undefined) {
  if (!date) return "—";
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS_SHORT[(m ?? 1) - 1]} ${y}`;
}

/** "Due 15 Jan 2027", "Due today", "3 days overdue". */
export function dueText(l: Pick<Loan, "dueDate" | "overdue" | "daysOverdue">, today?: string) {
  if (l.overdue) return l.daysOverdue <= 1 ? "1 day overdue" : `${l.daysOverdue} days overdue`;
  if (today && l.dueDate === today) return "Due today";
  return `Due ${dayText(l.dueDate)}`;
}

/** Today's date in the office (UTC+8), YYYY-MM-DD. */
export const officeToday = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

/** Date `days` after a YYYY-MM-DD date. */
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Number of overdue binders the user can see, for the menu badge. Refreshes every minute. */
export function useOverdueCount(enabled: boolean) {
  const { data } = useQuery({
    queryKey: [...loansKey, "list", { state: "overdue", pageSize: 1 }],
    queryFn: () => api.get<LoanPage>("/loans", { state: "overdue", pageSize: "1" }),
    enabled,
    refetchInterval: 60_000,
  });
  return enabled ? (data?.counts.overdue ?? 0) : 0;
}
