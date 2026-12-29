import { createHash, randomBytes } from "node:crypto";

/** 256-bit random session token, URL-safe. Only its hash is stored. */
export const newSessionToken = () => randomBytes(32).toString("base64url");

export const sha256Hex = (value: string) => createHash("sha256").update(value).digest("hex");

/** 22-character random token for QR labels (128 bits). */
export const newQrToken = () => randomBytes(16).toString("base64url");
