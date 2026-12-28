import { sql } from "drizzle-orm";
import { bigint, datetime } from "drizzle-orm/mysql-core";

/** Auto-increment BIGINT UNSIGNED primary key. */
export const pk = () => bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey();

/** BIGINT UNSIGNED column for foreign keys (must match `pk()` exactly in MySQL). */
export const fkCol = (name: string) => bigint(name, { mode: "number", unsigned: true });

/** DATETIME(3) in UTC (the connection forces time_zone = '+00:00'). */
export const ts = (name: string) => datetime(name, { mode: "date", fsp: 3 });

/** Insert timestamp. Pass a name for event-style columns such as "borrowed_at". */
export const createdAt = (name = "created_at") => ts(name).notNull().default(sql`CURRENT_TIMESTAMP(3)`);

export const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`)
    .$onUpdate(() => new Date());

/**
 * MySQL has no partial unique indexes. To enforce "only one OPEN row per X"
 * we add a STORED generated column that is 1 when the row is active and NULL
 * otherwise, and put a UNIQUE index on (X, marker). UNIQUE ignores NULLs, so any
 * number of closed rows may exist but only one active row.
 */
export const activeMarkerSql = (condition: ReturnType<typeof sql>) => sql`(case when ${condition} then 1 else null end)`;
