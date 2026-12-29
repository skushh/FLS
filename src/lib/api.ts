import { Platform } from "react-native";

import { tokenStore } from "./token-store";

/**
 * Base URL of the FLS API, from EXPO_PUBLIC_API_URL (see .env.example).
 * On an Android phone "localhost" is the phone itself — use the computer's
 * LAN IP or the deployed cloud URL there.
 */
const BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

const CLIENT = Platform.OS === "web" ? "web" : "native";

/** Error returned by the API, with field messages for forms. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Listener = (error: ApiError) => void;
let onAuthError: Listener | null = null;

/** The auth provider registers here to react to expired sessions anywhere in the app. */
export const setAuthErrorListener = (fn: Listener | null) => {
  onAuthError = fn;
};

type Query = Record<string, string | number | boolean | null | undefined>;

function buildUrl(path: string, query?: Query) {
  const url = `${BASE_URL}/api/v1${path}`;
  if (!query) return url;
  const params = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return params.length ? `${url}?${params.join("&")}` : url;
}

async function request<T>(method: string, path: string, opts: { body?: unknown; query?: Query } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", "X-FLS-Client": CLIENT };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const token = await tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "include", // web: send the httpOnly session cookie
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Cannot reach the server. Check your connection and try again.");
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; fields?: Record<string, string> } } | null)?.error;
    const error = new ApiError(res.status, e?.code ?? "HTTP_ERROR", e?.message ?? "Something went wrong.", e?.fields ?? {});
    if (res.status === 401 || error.code === "PASSWORD_CHANGE_REQUIRED") onAuthError?.(error);
    throw error;
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>("GET", path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, { body: body ?? {} }),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, { body }),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, { body }),
  delete: <T>(path: string) => request<T>("DELETE", path),
};

export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };
