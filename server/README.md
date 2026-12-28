# FLS API server

Node.js + Hono + Drizzle ORM + MySQL 8+. Lives beside the Expo app and shares
`../shared` (permission keys, status values) with it.

## First-time setup (local development)

1. Create the database and an account in your local MySQL (MySQL Workbench or
   `mysql -u root -p`):

   ```sql
   CREATE DATABASE fls CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   CREATE USER 'fls_app'@'localhost' IDENTIFIED BY 'choose-a-password';
   GRANT ALL PRIVILEGES ON fls.* TO 'fls_app'@'localhost';
   ```

2. `cp .env.example .env` and fill in `DATABASE_URL` and the `SEED_SUPERADMIN_*`
   values (the FRSD Head's employee number, full name, and a temporary password
   of at least 10 characters with letters and numbers).

3. Install and build the database:

   ```bash
   npm install
   npm run db:migrate   # creates all tables + append-only triggers
   npm run db:seed      # divisions, sub-offices, categories, roles, settings, first Super Admin
   npm run dev          # http://localhost:4000/api/health
   ```

## Changing the schema

Edit files in `src/db/schema/`, then `npm run db:generate -- --name <what-changed>`
and commit the new file in `drizzle/`. Never edit a migration that has already
been applied anywhere.

## Production (cloud)

- Use a managed MySQL 8 instance with automated daily snapshots and
  point-in-time recovery switched on, and `DB_SSL=true`.
- Create separate `fls_migrator` and `fls_app` accounts with `sql/grants.sql`.
  The app account cannot change schema or edit the history tables.
- If the provider has binary logging on, set `log_bin_trust_function_creators = 1`
  so the trigger migration can run.
- Run `npm run db:migrate` (as `fls_migrator`) on every deploy before starting the server.
