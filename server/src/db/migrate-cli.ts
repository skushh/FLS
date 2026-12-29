import { pool } from "./client";
import { runMigrations } from "./migrate";

/** CLI: npm run db:migrate */
try {
  await runMigrations();
  console.log("Migrations applied.");
} catch (err) {
  console.error("Migration failed:", err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
