import { migrate } from "drizzle-orm/mysql2/migrator";
import { fileURLToPath } from "node:url";

import { db } from "./client";

const MIGRATIONS = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Applies pending SQL migrations from server/drizzle. */
export const runMigrations = () => migrate(db, { migrationsFolder: MIGRATIONS });
