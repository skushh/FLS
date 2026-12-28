-- FLS database accounts. Run once as the MySQL admin user on the cloud instance.
-- Replace the passwords, and restrict '%' to the API server's address if your
-- provider allows it.
--
-- Two accounts:
--   fls_migrator — schema owner, used ONLY by `npm run db:migrate` during deploys.
--   fls_app      — used by the running API. Cannot change schema, and cannot
--                  UPDATE/DELETE the append-only history tables.

CREATE DATABASE IF NOT EXISTS fls CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'fls_migrator'@'%' IDENTIFIED BY 'CHANGE_ME_MIGRATOR';
GRANT ALL PRIVILEGES ON fls.* TO 'fls_migrator'@'%';

CREATE USER IF NOT EXISTS 'fls_app'@'%' IDENTIFIED BY 'CHANGE_ME_APP';

-- fls_app gets table-level rights only (MySQL cannot subtract from a
-- database-wide grant). Run this AFTER migrations have created the tables,
-- then copy the generated statements and run them. Re-run after any migration
-- that adds a table.
SELECT CONCAT(
  'GRANT ',
  IF(table_name IN ('audit_logs', 'file_movements'), 'SELECT, INSERT', 'SELECT, INSERT, UPDATE, DELETE'),
  ' ON fls.`', table_name, '` TO ''fls_app''@''%'';'
) AS grant_statement
FROM information_schema.tables
WHERE table_schema = 'fls' AND table_name <> '__drizzle_migrations';

FLUSH PRIVILEGES;
