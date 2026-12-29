/** Display helpers. Times are shown in the device's local time (the office is UTC+8). */

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short" });
const dateOnly = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium" });

export const formatDateTime = (value: string | Date | null | undefined) =>
  value ? dateTime.format(new Date(value)) : "—";

export const formatDate = (value: string | Date | null | undefined) => {
  if (!value) return "—";
  // "YYYY-MM-DD" (DATE columns) must not shift a day across time zones.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number) as [number, number, number];
    return dateOnly.format(new Date(y, m - 1, d));
  }
  return dateOnly.format(new Date(value));
};

/**
 * Converts local calendar days ("YYYY-MM-DD", end inclusive) into the
 * [from, to) instants the API expects.
 */
export function localDayRange(from?: string, to?: string) {
  const start = (s: string) => {
    const [y, m, d] = s.split("-").map(Number) as [number, number, number];
    return new Date(y, m - 1, d);
  };
  const valid = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  return {
    from: valid(from) ? start(from!).toISOString() : undefined,
    to: valid(to) ? new Date(start(to!).getTime() + 86_400_000).toISOString() : undefined,
  };
}

export const scopeText = (scopeType: string, scopeName?: string | null) =>
  scopeType === "GLOBAL" ? "All divisions" : (scopeName ?? "—");
