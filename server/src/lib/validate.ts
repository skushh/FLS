import type { Context } from "hono";
import { z } from "zod";

import { invalid } from "./errors";

/** Turns zod issues into { "field.path": "message" } for the form UI. */
function toFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  return fields;
}

/** Validate a JSON body. Every write endpoint goes through this (business rule 11). */
export async function parseBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw invalid("The request body must be valid JSON.");
  }
  const result = schema.safeParse(raw);
  if (!result.success) throw invalid("Please correct the highlighted fields.", toFields(result.error));
  return result.data;
}

export function parseQuery<T extends z.ZodType>(c: Context, schema: T): z.infer<T> {
  const result = schema.safeParse(c.req.query());
  if (!result.success) throw invalid("Invalid search parameters.", toFields(result.error));
  return result.data;
}

/** Positive integer route parameter (ids). */
export function idParam(c: Context, name = "id"): number {
  const n = Number(c.req.param(name));
  if (!Number.isSafeInteger(n) || n <= 0) throw invalid(`Invalid ${name}.`);
  return n;
}

/** Shared list parameters. */
export const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
};

export const trimmed = (max: number) => z.string().trim().min(1, "This field is required.").max(max);
export const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullish();
