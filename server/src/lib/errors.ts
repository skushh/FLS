/**
 * Errors the API returns on purpose. Anything else becomes a generic 500 so
 * internal details never reach the client.
 *
 * Response shape: { error: { code, message, fields? } }
 */
export class AppError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 423 | 429,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, fields?: Record<string, string>) =>
  new AppError(400, "BAD_REQUEST", message, fields);
export const unauthorized = (message = "Please sign in to continue.") => new AppError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You do not have permission to do this.") => new AppError(403, "FORBIDDEN", message);
export const notFound = (what = "Record") => new AppError(404, "NOT_FOUND", `${what} was not found.`);
export const conflict = (message: string, fields?: Record<string, string>) =>
  new AppError(409, "CONFLICT", message, fields);
export const invalid = (message: string, fields?: Record<string, string>) =>
  new AppError(422, "VALIDATION_FAILED", message, fields);

/** MySQL duplicate-key error → field-level conflict message. */
export function isDuplicateKey(err: unknown): err is { code: "ER_DUP_ENTRY"; sqlMessage?: string } {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "ER_DUP_ENTRY" || e?.cause?.code === "ER_DUP_ENTRY";
}

/** Name of the unique index that was violated, e.g. "users_username_unique". */
export function duplicateKeyName(err: unknown): string | undefined {
  const e = err as { sqlMessage?: string; cause?: { sqlMessage?: string } };
  const msg = e?.cause?.sqlMessage ?? e?.sqlMessage ?? "";
  return /for key '(?:[^.']+\.)?([^']+)'/.exec(msg)?.[1];
}
