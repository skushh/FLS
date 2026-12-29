import { ApiError } from "./api";

/** Splits an API error into a banner message and per-field messages for a form. */
export function formErrors(err: unknown): { message: string; fields: Record<string, string> } {
  if (err instanceof ApiError) return { message: err.message, fields: err.fields };
  return { message: "Something went wrong. Please try again.", fields: {} };
}
