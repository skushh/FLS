import { pool } from "../client";
import { runSeed } from "./seed";

/** CLI: npm run db:seed */
try {
  const result = await runSeed();
  console.log("Seed complete.");
  console.log(`  categories: ${result.categories}`);
  console.log(`  super administrator: ${result.superAdmin}`);
} catch (err) {
  console.error("Seed failed:", err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
