import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";

import { env } from "../env";
import * as schema from "./schema";

/**
 * Connection pool. All timestamps are stored in UTC: the session time zone is
 * forced to +00:00 so CURRENT_TIMESTAMP and JS Dates agree.
 */
const dbHost = new URL(env.DATABASE_URL).hostname;
const isLoopback = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(dbHost);

export const pool = mysql.createPool({
  uri: env.DATABASE_URL,
  connectionLimit: 10,
  timezone: "Z",
  dateStrings: ["DATE"], // keep DATE columns as "YYYY-MM-DD" strings (no time-zone shifts)
  ssl: env.DB_SSL ? { rejectUnauthorized: true } : undefined,
  // MySQL's caching_sha2_password needs the server's RSA key on non-TLS
  // connections. Fetching it is only safe over loopback, so it is allowed
  // solely for a local development database. Production must use DB_SSL=true.
  allowPublicKeyRetrieval: !env.DB_SSL && isLoopback && env.NODE_ENV !== "production",
  multipleStatements: false,
});

pool.on("connection", (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

export const db = drizzle(pool, { schema, mode: "default" });

export type Db = typeof db;
/** Transaction handle type, for services that run inside `db.transaction`. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
