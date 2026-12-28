import { migrate } from "drizzle-orm/mysql2/migrator";

import { db, pool } from "./client";

/** Applies pending SQL migrations from ./drizzle. Run during each deployment. */
try {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations applied.");
} catch (err) {
  console.error("Migration failed:", err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
