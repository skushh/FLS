import { eq } from "drizzle-orm";

import { db } from "../db/client";
import { systemSettings } from "../db/schema";

/**
 * Reads a system setting with a short cache (settings change rarely and are
 * read on hot paths like sign-in). Falls back to `fallback` if missing.
 */
const cache = new Map<string, { value: unknown; at: number }>();
const TTL_MS = 60_000;

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key));
  const value = (row?.value ?? fallback) as T;
  cache.set(key, { value, at: Date.now() });
  return value;
}

export function clearSettingsCache() {
  cache.clear();
}
