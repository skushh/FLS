import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { bootTestApp, Client, HEAD, type Res } from "./harness";

/**
 * Phase 2 integration tests: authentication, sessions, RBAC, rank rules,
 * user/employee management, audit trail and head notifications.
 * Run with: npm test   (needs DATABASE_URL_TEST in server/.env)
 */

let app: Awaited<ReturnType<typeof bootTestApp>>["app"];
let pool: Awaited<ReturnType<typeof bootTestApp>>["pool"];

const ids: Record<string, number> = {};
const head = () => new Client(app);
let headClient: Client;
let secretary: Client;

async function auditCount(action: string) {
  const [rows] = await pool.query("select count(*) as n from audit_logs where action = ?", [action]);
  return Number((rows as { n: number }[])[0]!.n);
}

before(async () => {
  ({ app, pool } = await bootTestApp());
});

after(async () => {
  await pool.end();
});

describe("sign-in", () => {
  it("rejects a wrong password with a generic message and audits it", async () => {
    const before = await auditCount("LOGIN_FAILED");
    const res = await head().login(HEAD.username, "wrong-password-1");
    assert.equal(res.status, 401);
    assert.equal(res.body.error.message, "Username or password is incorrect.");
    assert.equal(await auditCount("LOGIN_FAILED"), before + 1);
  });

  it("gives the same answer for an unknown username (no user enumeration)", async () => {
    const res = await head().login("nobody.here", "whatever-123");
    assert.equal(res.status, 401);
    assert.equal(res.body.error.message, "Username or password is incorrect.");
  });

  it("requires the X-FLS-Client header on writes (CSRF guard)", async () => {
    const res = await head().req("POST", "/auth/login", { username: HEAD.username, password: HEAD.password }, { noClientHeader: true });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "CLIENT_HEADER_MISSING");
  });

  it("web sign-in sets an httpOnly cookie and never returns the token", async () => {
    headClient = head();
    const res = await headClient.login(HEAD.username, HEAD.password);
    assert.equal(res.status, 200);
    assert.equal(res.body.token, undefined);
    assert.match(res.setCookie ?? "", /HttpOnly/i);
    assert.equal(res.body.user.mustChangePassword, true);
  });

  it("blocks everything except /me and password change while a temporary password is in use", async () => {
    assert.equal((await headClient.get("/auth/me")).status, 200);
    const blocked = await headClient.get("/users");
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, "PASSWORD_CHANGE_REQUIRED");
  });

  it("enforces the password policy and rejects reusing the same password", async () => {
    const weak = await headClient.post("/auth/change-password", { currentPassword: HEAD.password, newPassword: "short" });
    assert.equal(weak.status, 422);
    const same = await headClient.post("/auth/change-password", { currentPassword: HEAD.password, newPassword: HEAD.password });
    assert.equal(same.status, 422);
  });

  it("changing the password unlocks the app", async () => {
    const res = await headClient.post("/auth/change-password", { currentPassword: HEAD.password, newPassword: "HeadNewPass2026" });
    assert.equal(res.status, 200);
    const me = await headClient.get("/auth/me");
    assert.equal(me.body.user.mustChangePassword, false);
    assert.equal(me.body.user.isTop, true);
    assert.equal((await headClient.get("/users")).status, 200);
  });

  it("native sign-in returns a bearer token that works", async () => {
    const phone = new Client(app, "native");
    const res = await phone.login(HEAD.username, "HeadNewPass2026");
    assert.equal(res.status, 200);
    assert.ok(typeof res.body.token === "string" && res.body.token.length > 30);
    assert.equal((await phone.get("/auth/me")).status, 200);
  });

  it("a forged token is rejected", async () => {
    const res = await app.request("/api/v1/auth/me", { headers: { Authorization: "Bearer not-a-real-token" } });
    assert.equal(res.status, 401);
  });
});

describe("employees and user accounts", () => {
  it("validates employee input with field messages", async () => {
    const res = await headClient.post("/employees", { employeeNo: "", fullName: "", departmentId: 999 });
    assert.equal(res.status, 422);
    assert.ok(res.body.error.fields.employeeNo);
  });

  it("creates employees and blocks duplicate employee numbers", async () => {
    const [depts] = await pool.query("select id from departments where code = 'FRSD'");
    const [divs] = await pool.query("select id, code from divisions");
    ids.frsd = (depts as { id: number }[])[0]!.id;
    for (const d of divs as { id: number; code: string }[]) ids[`div_${d.code}`] = d.id;

    for (const [key, no, name, division] of [
      ["sec", "E-100", "Maria Secretary", null],
      ["staff", "E-200", "Pedro Finance", ids.div_FIN],
      ["viewer", "E-300", "Ana Outside", null],
    ] as const) {
      const res: Res = await headClient.post("/employees", { employeeNo: no, fullName: name, departmentId: ids.frsd, divisionId: division });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      ids[`emp_${key}`] = res.body.id;
    }
    const dup = await headClient.post("/employees", { employeeNo: "E-100", fullName: "Copy", departmentId: ids.frsd });
    assert.equal(dup.status, 409);
  });

  it("rejects a division that is not part of the chosen department", async () => {
    const other = await headClient.post("/org/departments", { code: "TSD", name: "Technical Services Department" });
    assert.equal(other.status, 201);
    const res = await headClient.post("/employees", { employeeNo: "E-999", fullName: "Wrong Division", departmentId: other.body.id, divisionId: ids.div_FIN });
    assert.equal(res.status, 422);
  });

  it("the FRSD Head creates the Secretary (Administrator) account", async () => {
    const roles = (await headClient.get("/roles")).body.items as { id: number; code: string }[];
    for (const r of roles) ids[`role_${r.code}`] = r.id;
    const res = await headClient.post("/users", {
      employeeId: ids.emp_sec,
      username: "maria.sec",
      temporaryPassword: "TempPass2026a",
      roles: [{ roleId: ids.role_ADMIN, scopeType: "GLOBAL" }],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    ids.user_sec = res.body.id;

    secretary = new Client(app);
    await secretary.loginAndActivate("maria.sec", "TempPass2026a", "MariaPass2026b");
  });

  it("rejects a weak temporary password and a duplicate username", async () => {
    const weak = await headClient.post("/users", { employeeId: ids.emp_staff, username: "pedro", temporaryPassword: "abc", roles: [{ roleId: ids.role_VIEWER, scopeType: "GLOBAL" }] });
    assert.equal(weak.status, 422);
    const dup = await headClient.post("/users", { employeeId: ids.emp_staff, username: "maria.sec", temporaryPassword: "TempPass2026a", roles: [{ roleId: ids.role_VIEWER, scopeType: "GLOBAL" }] });
    assert.equal(dup.status, 409);
  });

  it("the Secretary creates a division-scoped staff account and the Head is notified", async () => {
    const res = await secretary.post("/users", {
      employeeId: ids.emp_staff,
      username: "pedro.fin",
      temporaryPassword: "TempPass2026c",
      roles: [{ roleId: ids.role_FRSD_STAFF, scopeType: "DIVISION", scopeId: ids.div_FIN }],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    ids.user_staff = res.body.id;

    const notes = await headClient.get("/notifications");
    assert.ok(notes.body.items.some((n: { type: string; body: string }) => n.type === "ROLE_CHANGED" && n.body.includes("pedro.fin")));
  });

  it("a division scope requires a valid division", async () => {
    const res = await headClient.post(`/users/${ids.user_staff}/roles`, { roleId: ids.role_VIEWER, scopeType: "DIVISION" });
    assert.equal(res.status, 422);
  });
});

describe("rank rules (the Secretary cannot manage the FRSD Head)", () => {
  let headUserId: number;
  before(async () => {
    headUserId = (await headClient.get("/auth/me")).body.user.id;
  });

  it("cannot grant the Super Administrator role", async () => {
    const res = await secretary.post(`/users/${ids.user_staff}/roles`, { roleId: ids.role_SUPER_ADMIN, scopeType: "GLOBAL" });
    assert.equal(res.status, 403);
  });

  it("cannot grant their own Administrator rank either", async () => {
    const res = await secretary.post(`/users/${ids.user_staff}/roles`, { roleId: ids.role_ADMIN, scopeType: "GLOBAL" });
    assert.equal(res.status, 403);
  });

  it("cannot disable or reset the Head's account", async () => {
    assert.equal((await secretary.patch(`/users/${headUserId}/status`, { status: "DISABLED" })).status, 403);
    assert.equal((await secretary.post(`/users/${headUserId}/reset-password`, { temporaryPassword: "Hijack2026xx" })).status, 403);
  });

  it("nobody can change their own access", async () => {
    assert.equal((await secretary.patch(`/users/${ids.user_sec}/status`, { status: "DISABLED" })).status, 403);
    assert.equal((await headClient.patch(`/users/${headUserId}/status`, { status: "DISABLED" })).status, 403);
  });

  it("cannot change role permissions (role.manage is the Head's)", async () => {
    const res = await secretary.put(`/roles/${ids.role_VIEWER}/permissions`, { permissions: ["file.view"] });
    assert.equal(res.status, 403);
  });

  it("the Head can manage the Secretary", async () => {
    const res = await headClient.post(`/users/${ids.user_sec}/reset-password`, { temporaryPassword: "SecReset2026z" });
    assert.equal(res.status, 200);
    // Reset signs the Secretary out everywhere.
    assert.equal((await secretary.get("/auth/me")).status, 401);
    secretary = new Client(app);
    await secretary.loginAndActivate("maria.sec", "SecReset2026z", "MariaPass2026c");
  });
});

describe("permissions are enforced on the server", () => {
  let staff: Client;
  let viewer: Client;

  before(async () => {
    staff = new Client(app);
    await staff.loginAndActivate("pedro.fin", "TempPass2026c", "PedroPass2026d");
    const v = await secretary.post("/users", { employeeId: ids.emp_viewer, username: "ana.view", temporaryPassword: "TempPass2026e", roles: [{ roleId: ids.role_VIEWER, scopeType: "GLOBAL" }] });
    assert.equal(v.status, 201);
    viewer = new Client(app);
    await viewer.loginAndActivate("ana.view", "TempPass2026e", "AnaPass2026ff");
  });

  it("FRSD staff cannot manage users, read audit logs or open the employee directory", async () => {
    assert.equal((await staff.get("/users")).status, 403);
    assert.equal((await staff.get("/audit-logs")).status, 403);
    assert.equal((await staff.get("/employees")).status, 403); // the directory is administrator-only
    assert.equal((await staff.post("/employees", { employeeNo: "X", fullName: "X", departmentId: ids.frsd })).status, 403);
  });

  it("only the Administrator and Super Administrator see borrower names", async () => {
    const staffPerms: string[] = (await staff.get("/auth/me")).body.user.permissions;
    assert.ok(staffPerms.includes("loan.release"), "staff still lend binders");
    assert.ok(!staffPerms.includes("loan.view_borrower"), "staff must not see borrowers");
    assert.ok((await secretary.get("/auth/me")).body.user.permissions.includes("loan.view_borrower"));
    assert.ok((await headClient.get("/auth/me")).body.user.permissions.includes("loan.view_borrower"));
  });

  it("viewers cannot see the employee directory or any admin data", async () => {
    for (const path of ["/employees", "/users", "/roles", "/audit-logs"]) {
      assert.equal((await viewer.get(path)).status, 403, path);
    }
    const me = (await viewer.get("/auth/me")).body.user;
    assert.ok(!me.permissions.includes("loan.view_borrower"), "viewers must not see borrowers");
  });

  it("everyone can read organization lookups", async () => {
    assert.equal((await viewer.get("/org/sub-offices")).body.items.length, 6);
  });
});

describe("accounts, lockout and sessions", () => {
  it("locks an account after 5 failed attempts, and the Secretary can unlock it", async () => {
    const c = new Client(app);
    for (let i = 0; i < 5; i++) await c.login("pedro.fin", `bad-guess-${i}`);
    const locked = await c.login("pedro.fin", "PedroPass2026d");
    assert.equal(locked.status, 423);
    assert.ok((await auditCount("LOGIN_LOCKED")) >= 1);

    assert.equal((await secretary.post(`/users/${ids.user_staff}/unlock`)).status, 200);
    assert.equal((await c.login("pedro.fin", "PedroPass2026d")).status, 200);
  });

  it("disabling an account ends its sessions immediately", async () => {
    const v = new Client(app);
    await v.login("ana.view", "AnaPass2026ff");
    const viewerId = (await v.get("/auth/me")).body.user.id;
    assert.equal((await secretary.patch(`/users/${viewerId}/status`, { status: "DISABLED", remarks: "Test" })).status, 200);
    assert.equal((await v.get("/auth/me")).status, 401);
    // Correct password, disabled account → explicit message.
    assert.equal((await new Client(app).login("ana.view", "AnaPass2026ff")).status, 403);
  });

  it("revoking a role removes its permissions on the next request", async () => {
    const detail = (await secretary.get(`/users/${ids.user_staff}`)).body;
    const grant = detail.roles[0];
    assert.equal((await secretary.del(`/users/${ids.user_staff}/roles/${grant.userRoleId}`)).status, 200);
    const s = new Client(app);
    await s.login("pedro.fin", "PedroPass2026d");
    assert.equal((await s.get("/employees")).status, 403);
    // Restore it for later tests.
    assert.equal((await secretary.post(`/users/${ids.user_staff}/roles`, { roleId: ids.role_FRSD_STAFF, scopeType: "DIVISION", scopeId: ids.div_FIN })).status, 201);
  });

  it("logout ends the session", async () => {
    const c = new Client(app);
    await c.login("pedro.fin", "PedroPass2026d");
    assert.equal((await c.post("/auth/logout")).status, 200);
    assert.equal((await c.get("/auth/me")).status, 401);
  });
});

describe("roles and audit trail", () => {
  it("the Super Administrator role cannot be edited", async () => {
    const res = await headClient.put(`/roles/${ids.role_SUPER_ADMIN}/permissions`, { permissions: [] });
    assert.equal(res.status, 409);
  });

  it("the Head can change a role's permissions; the change is audited", async () => {
    const viewerRole = (await headClient.get("/roles")).body.items.find((r: { code: string }) => r.code === "VIEWER");
    const res = await headClient.put(`/roles/${ids.role_VIEWER}/permissions`, { permissions: [...viewerRole.permissions, "dashboard.view"] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.added, ["dashboard.view"]);
    assert.ok((await auditCount("ROLE_PERMISSIONS_CHANGED")) >= 1);
  });

  it("audit entries never contain passwords", async () => {
    const [rows] = await pool.query("select cast(before_data as char) b, cast(after_data as char) a from audit_logs");
    for (const r of rows as { a: string | null; b: string | null }[]) {
      assert.ok(!/password/i.test(`${r.a ?? ""}${r.b ?? ""}`), `leaked: ${r.a ?? r.b}`);
    }
  });

  it("the audit log filters by action", async () => {
    const res = await headClient.get("/audit-logs?action=USER_CREATED");
    assert.equal(res.status, 200);
    assert.ok(res.body.total >= 3);
    assert.ok(res.body.items.every((e: { action: string }) => e.action === "USER_CREATED"));
  });
});
