/**
 * Test harness: points the server at DATABASE_URL_TEST, rebuilds that database
 * from the migrations, seeds it, and returns an in-process app (no network port).
 *
 * Safety: refuses to run unless the database name ends with "_test", so it can
 * never wipe the development or production database.
 */
export const HEAD = { username: "head.test", password: "HeadPass2026x", employeeNo: "T-0001", fullName: "Test Head" };

export async function bootTestApp() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("Set DATABASE_URL_TEST in server/.env (a database whose name ends with _test).");
  const dbName = new URL(url).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) throw new Error(`Refusing to reset "${dbName}": the test database name must end with _test.`);

  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = "test";
  // Each test client sends its own X-Forwarded-For address, so per-IP rate limits behave as in production.
  process.env.TRUST_PROXY = "true";
  process.env.SEED_SUPERADMIN_USERNAME = HEAD.username;
  process.env.SEED_SUPERADMIN_PASSWORD = HEAD.password;
  process.env.SEED_SUPERADMIN_EMPLOYEE_NO = HEAD.employeeNo;
  process.env.SEED_SUPERADMIN_FULL_NAME = HEAD.fullName;

  // Imported only after the env points at the test database.
  const { pool } = await import("../src/db/client");
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query("select table_name as t from information_schema.tables where table_schema = database()");
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const { t } of rows as { t: string }[]) await conn.query(`DROP TABLE \`${t}\``);
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  } finally {
    conn.release();
  }

  const { runMigrations } = await import("../src/db/migrate");
  const { runSeed } = await import("../src/db/seed/seed");
  await runMigrations();
  await runSeed();

  const { createApp } = await import("../src/app");
  return { app: createApp(), pool };
}

type App = Awaited<ReturnType<typeof bootTestApp>>["app"];
export type Res<T = any> = { status: number; body: T; setCookie: string | null };

/** A signed-in (or not) API client. Web mode uses the cookie; native mode the bearer token. */
export class Client {
  private cookie: string | null = null;
  private token: string | null = null;
  private static nextIp = 1;
  readonly ip = `10.0.${Math.floor(Client.nextIp / 250)}.${(Client.nextIp++ % 250) + 1}`;

  constructor(
    private app: App,
    private mode: "web" | "native" = "web",
  ) {}

  async req<T = any>(method: string, path: string, body?: unknown, opts: { noClientHeader?: boolean } = {}): Promise<Res<T>> {
    const headers: Record<string, string> = { "Content-Type": "application/json", "X-Forwarded-For": this.ip };
    if (!opts.noClientHeader) headers["X-FLS-Client"] = this.mode;
    if (this.cookie) headers.Cookie = this.cookie;
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await this.app.request(`/api/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0]!;
      this.cookie = pair.endsWith("=") ? null : pair;
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, setCookie };
  }

  get = <T = any>(p: string) => this.req<T>("GET", p);
  post = <T = any>(p: string, b: unknown = {}) => this.req<T>("POST", p, b);
  patch = <T = any>(p: string, b: unknown) => this.req<T>("PATCH", p, b);
  put = <T = any>(p: string, b: unknown) => this.req<T>("PUT", p, b);
  del = <T = any>(p: string) => this.req<T>("DELETE", p);

  async login(username: string, password: string) {
    const res = await this.post("/auth/login", { username, password });
    if (res.body?.token) this.token = res.body.token;
    return res;
  }

  /** Logs in with a temporary password and completes the forced change. */
  async loginAndActivate(username: string, temp: string, next: string) {
    const r = await this.login(username, temp);
    if (r.status !== 200) throw new Error(`login failed for ${username}: ${JSON.stringify(r.body)}`);
    const c = await this.post("/auth/change-password", { currentPassword: temp, newPassword: next });
    if (c.status !== 200) throw new Error(`password change failed: ${JSON.stringify(c.body)}`);
  }
}
