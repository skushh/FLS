import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { bootTestApp, Client, HEAD, type Res } from "./harness";

/**
 * Self sign-up with administrator activation:
 * request → verify email → pending → approve (or reject) → sign in.
 */

let app: Awaited<ReturnType<typeof bootTestApp>>["app"];
let pool: Awaited<ReturnType<typeof bootTestApp>>["pool"];
let sentMail: { to: string; subject: string; text: string }[];
let clearSettingsCache: () => void;
let head: Client;
let secretary: Client;
const ids: Record<string, number> = {};

const tokenFromLastMail = (to: string) => {
  const mail = [...sentMail].reverse().find((m) => m.to === to);
  const match = mail?.text.match(/verify-email\?token=([^\s]+)/);
  assert.ok(match, `no verification email for ${to}`);
  return decodeURIComponent(match[1]!);
};

const signup = (c: Client, overrides: Record<string, unknown> = {}) =>
  c.post("/auth/sign-up", {
    employeeNo: "E-500",
    fullName: "Juan Dela Cruz",
    email: "juan@cagelco2.test",
    username: "juan.dc",
    password: "JuanPass2026a",
    departmentId: ids.frsd,
    divisionId: ids.div_FIN,
    position: "Data Analyst",
    ...overrides,
  });

before(async () => {
  ({ app, pool } = await bootTestApp());
  ({ sentMail } = await import("../src/lib/mailer"));
  ({ clearSettingsCache } = await import("../src/lib/settings"));

  head = new Client(app);
  await head.loginAndActivate(HEAD.username, HEAD.password, "HeadNewPass2026");

  const [depts] = await pool.query("select id from departments where code = 'FRSD'");
  ids.frsd = (depts as { id: number }[])[0]!.id;
  const [divs] = await pool.query("select id, code from divisions");
  for (const d of divs as { id: number; code: string }[]) ids[`div_${d.code}`] = d.id;
  for (const r of (await head.get("/roles")).body.items as { id: number; code: string }[]) ids[`role_${r.code}`] = r.id;

  const emp: Res = await head.post("/employees", { employeeNo: "E-100", fullName: "Maria Secretary", departmentId: ids.frsd });
  const sec: Res = await head.post("/users", {
    employeeId: emp.body.id,
    username: "maria.sec",
    email: "maria@cagelco2.test",
    temporaryPassword: "TempPass2026a",
    roles: [{ roleId: ids.role_ADMIN, scopeType: "GLOBAL" }],
  });
  assert.equal(sec.status, 201, JSON.stringify(sec.body));
  secretary = new Client(app);
  await secretary.loginAndActivate("maria.sec", "TempPass2026a", "MariaPass2026b");
});

after(async () => {
  await pool.end();
});

describe("sign-up request", () => {
  it("publishes the form options without signing in", async () => {
    const res = await new Client(app).get("/auth/sign-up/options");
    assert.equal(res.status, 200);
    assert.equal(res.body.enabled, true);
    assert.ok(res.body.departments.some((d: { code: string }) => d.code === "FRSD"));
  });

  it("validates the form", async () => {
    const c = new Client(app);
    assert.equal((await signup(c, { password: "short" })).status, 422);
    assert.equal((await signup(c, { email: "not-an-email" })).status, 422);
    assert.equal((await signup(c, { username: "Bad Name!" })).status, 422);
  });

  it("rejects an employee ID that already has an account", async () => {
    const res = await signup(new Client(app), { employeeNo: "E-100", username: "maria2", email: "m2@cagelco2.test" });
    assert.equal(res.status, 409);
    assert.ok(res.body.error.fields.employeeNo);
  });

  it("rejects an email that already belongs to an account", async () => {
    const res = await signup(new Client(app), { email: "maria@cagelco2.test" });
    assert.equal(res.status, 409);
  });

  it("accepts a request and sends a verification email", async () => {
    const res = await signup(new Client(app));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    ids.req1 = res.body.id;
    assert.ok(sentMail.some((m) => m.to === "juan@cagelco2.test" && /verify-email\?token=/.test(m.text)));
  });

  it("creates no user or employee before approval", async () => {
    const [u] = await pool.query("select count(*) n from users where username = 'juan.dc'");
    const [e] = await pool.query("select count(*) n from employees where employee_no = 'E-500'");
    assert.equal(Number((u as { n: number }[])[0]!.n), 0);
    assert.equal(Number((e as { n: number }[])[0]!.n), 0);
  });

  it("blocks a second request for the same username while the first is open", async () => {
    const res = await signup(new Client(app), { email: "other@cagelco2.test", employeeNo: "E-501" });
    assert.equal(res.status, 409);
  });

  it("explains 'confirm your email' at sign-in, but only with the right password", async () => {
    const c = new Client(app);
    const wrong = await c.login("juan.dc", "WrongPass2026x");
    assert.equal(wrong.status, 401);
    const right = await c.login("juan.dc", "JuanPass2026a");
    assert.equal(right.status, 403);
    assert.equal(right.body.error.code, "ACCOUNT_PENDING");
    assert.match(right.body.error.message, /confirm your email/i);
  });

  it("rejects a forged verification link", async () => {
    const res = await new Client(app).post("/auth/sign-up/verify", { token: "x".repeat(43) });
    assert.equal(res.status, 404);
  });

  it("verifies the email once, then notifies administrators", async () => {
    const token = tokenFromLastMail("juan@cagelco2.test");
    const c = new Client(app);
    assert.equal((await c.post("/auth/sign-up/verify", { token })).status, 200);
    assert.equal((await c.post("/auth/sign-up/verify", { token })).status, 404, "a link works only once");

    const notes = await secretary.get("/notifications");
    assert.ok(notes.body.items.some((n: { type: string }) => n.type === "ACCOUNT_REQUEST"));
    const pending = await new Client(app).login("juan@cagelco2.test", "JuanPass2026a");
    assert.equal(pending.body.error.code, "ACCOUNT_PENDING");
    assert.match(pending.body.error.message, /approval/i);
  });

  it("resend answers the same whether or not the email exists", async () => {
    const c = new Client(app);
    assert.equal((await c.post("/auth/sign-up/resend", { email: "nobody@cagelco2.test" })).status, 200);
    assert.equal((await c.post("/auth/sign-up/resend", { email: "juan@cagelco2.test" })).status, 200);
  });
});

describe("administrator review", () => {
  it("requires signing in", async () => {
    const res = await new Client(app).get("/account-requests");
    assert.equal(res.status, 401);
  });

  it("lists the pending request and shows the count", async () => {
    const list = await secretary.get("/account-requests");
    assert.equal(list.status, 200);
    assert.ok(list.body.items.some((r: { id: number }) => r.id === ids.req1));
    assert.equal((await secretary.get("/account-requests/pending-count")).body.count, 1);
  });

  it("cannot approve with a role above the reviewer's rank", async () => {
    const res = await secretary.post(`/account-requests/${ids.req1}/approve`, { roleId: ids.role_SUPER_ADMIN, scopeType: "GLOBAL" });
    assert.equal(res.status, 403);
  });

  it("approves: creates the employee and account, grants the role, emails the applicant", async () => {
    const res = await secretary.post(`/account-requests/${ids.req1}/approve`, { roleId: ids.role_FRSD_STAFF, scopeType: "DIVISION", scopeId: ids.div_FIN });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.ok(sentMail.some((m) => m.to === "juan@cagelco2.test" && /approved/i.test(m.text)));

    const notes = await head.get("/notifications");
    assert.ok(notes.body.items.some((n: { body: string }) => n.body.includes("juan.dc")), "the Head is notified");
  });

  it("the new user signs in with email and the password they chose (no forced change)", async () => {
    const c = new Client(app);
    const res = await c.login("juan@cagelco2.test", "JuanPass2026a");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.user.mustChangePassword, false);
    assert.ok(res.body.user.permissions.includes("file.create"));
    assert.equal((await c.get("/employees")).status, 403, "staff cannot open the employee directory");
    assert.equal((await c.get("/account-requests")).status, 403, "staff cannot review account requests");
  });

  it("a decided request cannot be approved again", async () => {
    const res = await secretary.post(`/account-requests/${ids.req1}/approve`, { roleId: ids.role_VIEWER, scopeType: "GLOBAL" });
    assert.equal(res.status, 409);
  });

  it("links to an existing employee record instead of creating a duplicate", async () => {
    await head.post("/employees", { employeeNo: "E-600", fullName: "Rosa Existing", departmentId: ids.frsd });
    const r = await signup(new Client(app), { employeeNo: "E-600", fullName: "Rosa Existing", email: "rosa@cagelco2.test", username: "rosa.e" });
    assert.equal(r.status, 201);
    await new Client(app).post("/auth/sign-up/verify", { token: tokenFromLastMail("rosa@cagelco2.test") });
    const approve = await secretary.post(`/account-requests/${r.body.id}/approve`, { roleId: ids.role_VIEWER, scopeType: "GLOBAL" });
    assert.equal(approve.status, 200);
    const [rows] = await pool.query("select count(*) n from employees where employee_no = 'E-600'");
    assert.equal(Number((rows as { n: number }[])[0]!.n), 1);
  });

  it("rejects with a reason, emails it, and frees the username for a new request", async () => {
    const r = await signup(new Client(app), { employeeNo: "E-700", fullName: "Not Staff", email: "ns@cagelco2.test", username: "not.staff" });
    assert.equal(r.status, 201);
    await new Client(app).post("/auth/sign-up/verify", { token: tokenFromLastMail("ns@cagelco2.test") });

    assert.equal((await secretary.post(`/account-requests/${r.body.id}/reject`, { remarks: "" })).status, 422);
    assert.equal((await secretary.post(`/account-requests/${r.body.id}/reject`, { remarks: "Not a cooperative employee" })).status, 200);
    assert.ok(sentMail.some((m) => m.to === "ns@cagelco2.test" && m.text.includes("Not a cooperative employee")));

    assert.equal((await new Client(app).login("not.staff", "JuanPass2026a")).status, 401);
    const again = await signup(new Client(app), { employeeNo: "E-700", fullName: "Not Staff", email: "ns@cagelco2.test", username: "not.staff" });
    assert.equal(again.status, 201);
  });

  it("decisions are in the audit log", async () => {
    const [rows] = await pool.query("select action, count(*) n from audit_logs where action like 'SIGNUP_%' group by action");
    const counts: Record<string, number> = Object.fromEntries((rows as { action: string; n: number }[]).map((r) => [r.action, Number(r.n)]));
    assert.ok((counts.SIGNUP_REQUESTED ?? 0) >= 4 && (counts.SIGNUP_EMAIL_VERIFIED ?? 0) >= 3 && counts.SIGNUP_APPROVED === 2 && counts.SIGNUP_REJECTED === 1, JSON.stringify(counts));
  });
});

describe("settings and abuse protection", () => {
  it("sign-up can be switched off", async () => {
    await pool.query("update system_settings set value = 'false' where setting_key = 'signup.enabled'");
    clearSettingsCache();
    assert.equal((await signup(new Client(app), { username: "late.one", email: "late@cagelco2.test", employeeNo: "E-800" })).status, 403);
    await pool.query("update system_settings set value = 'true' where setting_key = 'signup.enabled'");
    clearSettingsCache();
  });

  it("can require the cooperative email domain", async () => {
    await pool.query(`update system_settings set value = '["cagelco2.test"]' where setting_key = 'signup.allowed_email_domains'`);
    clearSettingsCache();
    const res = await signup(new Client(app), { username: "gmail.user", email: "someone@gmail.com", employeeNo: "E-801" });
    assert.equal(res.status, 422);
    await pool.query("update system_settings set value = '[]' where setting_key = 'signup.allowed_email_domains'");
    clearSettingsCache();
  });

  it("limits sign-up attempts per device", async () => {
    const c = new Client(app);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await signup(c, { password: "short" })).status);
    assert.deepEqual(statuses.slice(0, 5), [422, 422, 422, 422, 422]);
    assert.equal(statuses[5], 429);
  });
});
