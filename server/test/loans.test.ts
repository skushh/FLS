import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { bootTestApp, Client, HEAD, type Res } from "./harness";

/**
 * Phase 6: borrowing and returning binders.
 * Borrower names reach only the Administrator and the FRSD Head.
 */

let app: Awaited<ReturnType<typeof bootTestApp>>["app"];
let pool: Awaited<ReturnType<typeof bootTestApp>>["pool"];
let head: Client;
let finStaff: Client;
let caetStaff: Client;
let viewer: Client;
const ids: Record<string, number> = {};

async function makeUser(employeeNo: string, username: string, role: string, division?: "FIN" | "CAET") {
  const emp: Res = await head.post("/employees", { employeeNo, fullName: username, departmentId: ids.frsd });
  const res = await head.post("/users", {
    employeeId: emp.body.id,
    username,
    temporaryPassword: "TempPass2026a",
    roles: [{ roleId: ids[`role_${role}`], scopeType: division ? "DIVISION" : "GLOBAL", scopeId: division ? ids[`div_${division}`] : undefined }],
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const c = new Client(app);
  await c.loginAndActivate(username, "TempPass2026a", "NewPass2026zz");
  return c;
}

const location = async (body: Record<string, unknown>) => {
  const res = await head.post("/locations", body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.id as number;
};

/** YYYY-MM-DD in the office time zone (UTC+8), `days` from today. */
const officeDay = (days = 0) => new Date(Date.now() + 8 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);

const lend = (c: Client, body: Record<string, unknown> = {}) =>
  c.post("/loans", { fileId: ids.cv, borrowerEmployeeId: ids.borrower, dueDate: officeDay(5), purpose: "Audit of March disbursements", ...body });

before(async () => {
  ({ app, pool } = await bootTestApp());
  head = new Client(app);
  await head.loginAndActivate(HEAD.username, HEAD.password, "HeadNewPass2026");

  const [depts] = await pool.query("select id from departments where code = 'FRSD'");
  ids.frsd = (depts as { id: number }[])[0]!.id;
  const [divs] = await pool.query("select id, code from divisions");
  for (const d of divs as { id: number; code: string }[]) ids[`div_${d.code}`] = d.id;
  for (const r of (await head.get("/roles")).body.items as { id: number; code: string }[]) ids[`role_${r.code}`] = r.id;
  for (const t of (await head.get("/locations/types")).body.items as { id: number; code: string }[]) ids[`type_${t.code}`] = t.id;
  const cats = (await head.get("/categories")).body.items as { id: number; code: string; parentId: number | null }[];
  for (const cat of cats) {
    const parent = cats.find((p) => p.id === cat.parentId);
    ids[`cat_${parent ? `${parent.code}/` : ""}${cat.code}`] = cat.id;
  }

  ids.main = await location({ typeId: ids.type_AREA, code: "MAIN", name: "Main Office Records" });
  ids.room = await location({ typeId: ids.type_ROOM, parentId: ids.main, code: "R1", name: "Records Room" });
  ids.cabinet = await location({ typeId: ids.type_CABINET, parentId: ids.room, code: "C1", name: "Cabinet 1" });
  ids.shelf = await location({ typeId: ids.type_SHELF, parentId: ids.cabinet, code: "S1", name: "Shelf 1" });
  ids.shelf2 = await location({ typeId: ids.type_SHELF, parentId: ids.cabinet, code: "S2", name: "Shelf 2" });
  ids.tiny = await location({ typeId: ids.type_SHELF, parentId: ids.cabinet, code: "S3", name: "Small shelf", capacity: 1 });

  finStaff = await makeUser("S-1", "fin.staff", "FRSD_STAFF", "FIN");
  caetStaff = await makeUser("S-2", "caet.staff", "FRSD_STAFF", "CAET");
  viewer = await makeUser("V-1", "a.viewer", "VIEWER");

  // The borrower works in another department and has no login.
  const dept = await head.post("/org/departments", { code: "ISD", name: "Institutional Services Department" });
  assert.equal(dept.status, 201, JSON.stringify(dept.body));
  const emp = await head.post("/employees", { employeeNo: "E-4410", fullName: "Rosa Magbanua", departmentId: dept.body.id, email: "rosa@example.com" });
  assert.equal(emp.status, 201, JSON.stringify(emp.body));
  ids.borrower = emp.body.id;

  const cv = await finStaff.post("/files", { categoryId: ids["cat_CV/REGULAR"], periodYear: 2026, periodMonth: 3, locationId: ids.shelf });
  assert.equal(cv.status, 201, JSON.stringify(cv.body));
  ids.cv = cv.body.id;
  const filler = await finStaff.post("/files", { categoryId: ids["cat_CV/REGULAR"], periodYear: 2026, periodMonth: 4, locationId: ids.tiny });
  assert.equal(filler.status, 201, JSON.stringify(filler.body));
});

after(async () => {
  await pool.end();
});

describe("lending rules and borrower search", () => {
  it("a binder is due back after 5 days by default", async () => {
    const res = await finStaff.get("/loans/rules");
    assert.equal(res.status, 200);
    assert.equal(res.body.defaultDays, 5);
    assert.equal(res.body.defaultDueDate, officeDay(5));
    assert.equal(res.body.maxDays, 30);
  });

  it("staff find a borrower by name or employee number, with no contact details", async () => {
    const byName = await finStaff.get("/loans/borrowers?q=magba");
    assert.equal(byName.status, 200);
    assert.deepEqual(byName.body.items, [{ id: ids.borrower, employeeNo: "E-4410", fullName: "Rosa Magbanua" }]);
    const byNo = await finStaff.get("/loans/borrowers?q=E-44");
    assert.equal(byNo.body.items.length, 1);
    assert.equal((await finStaff.get("/loans/borrowers?q=r")).body.items.length, 0, "one letter is not enough");
  });

  it("viewers cannot search borrowers or lend", async () => {
    assert.equal((await viewer.get("/loans/borrowers?q=rosa")).status, 403);
    assert.equal((await lend(viewer)).status, 403);
  });
});

describe("lending a binder", () => {
  it("checks the due date and the purpose", async () => {
    assert.equal((await lend(finStaff, { dueDate: officeDay(-1) })).status, 422);
    const late = await lend(finStaff, { dueDate: officeDay(31) });
    assert.equal(late.status, 422);
    assert.ok(late.body.error.fields.dueDate);
    const noPurpose = await lend(finStaff, { purpose: "  " });
    assert.equal(noPurpose.status, 422);
    assert.ok(noPurpose.body.error.fields.purpose);
  });

  it("staff cannot lend another division's binder", async () => {
    assert.equal((await lend(caetStaff)).status, 403);
  });

  it("lends the binder: it becomes Borrowed with a loan number", async () => {
    const res = await lend(finStaff);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.loanNo, /^LN-\d{4}-00001$/);
    ids.loan = res.body.id;
    const file = (await finStaff.get(`/files/${ids.cv}`)).body;
    assert.equal(file.status, "BORROWED");
    assert.equal(file.locationPath, "MAIN/R1/C1/S1", "it keeps its shelf while it is out");
  });

  it("the same binder cannot be lent twice", async () => {
    assert.equal((await lend(finStaff)).status, 409);
  });

  it("a borrowed binder cannot be archived or marked missing", async () => {
    assert.equal((await head.post(`/files/${ids.cv}/archive`, {})).status, 422);
    assert.equal((await head.post(`/files/${ids.cv}/missing`, { remarks: "Not on shelf" })).status, 422);
  });
});

describe("who sees the borrower", () => {
  it("staff see the due date and purpose, but never the borrower", async () => {
    const file = (await finStaff.get(`/files/${ids.cv}`)).body;
    assert.equal(file.loan.dueDate, officeDay(5));
    assert.equal(file.loan.purpose, "Audit of March disbursements");
    assert.equal(file.loan.borrower, undefined);
    assert.equal(file.loanHistory, undefined);
    assert.doesNotMatch(JSON.stringify(file), /Rosa|E-4410/);

    const list = (await finStaff.get("/loans")).body;
    assert.equal(list.total, 1);
    assert.equal(list.canSeeBorrower, false);
    assert.doesNotMatch(JSON.stringify(list), /Rosa|E-4410/);
  });

  it("staff cannot find a loan by searching the borrower's name", async () => {
    assert.equal((await finStaff.get("/loans?q=rosa")).body.total, 0);
    assert.equal((await head.get("/loans?q=rosa")).body.total, 1);
  });

  it("viewers see only that it is out and when it is due", async () => {
    const file = (await viewer.get(`/files/${ids.cv}`)).body;
    assert.equal(file.loan.dueDate, officeDay(5));
    assert.equal(file.loan.purpose, undefined);
    assert.equal(file.loan.borrower, undefined);
  });

  it("the Head sees the borrower and who released it", async () => {
    const file = (await head.get(`/files/${ids.cv}`)).body;
    assert.deepEqual(file.loan.borrower, { employeeNo: "E-4410", fullName: "Rosa Magbanua", departmentName: "Institutional Services Department" });
    assert.equal(file.loan.releasedByName, "fin.staff");
    assert.deepEqual(file.loanHistory, []);
  });

  it("the binder list shows the due date", async () => {
    const list = (await finStaff.get("/files?status=BORROWED")).body;
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].dueDate, officeDay(5));
    assert.equal(list.items[0].overdue, false);
  });

  it("other divisions do not see the loan", async () => {
    assert.equal((await caetStaff.get("/loans")).body.total, 0);
  });
});

describe("overdue binders", () => {
  before(async () => {
    // Pretend it was borrowed 10 days ago and was due 3 days ago.
    await pool.query("update loans set borrowed_at = now(3) - interval 10 day, due_at = now(3) - interval 3 day where id = ?", [ids.loan]);
  });

  it("an open loan past its due date reads as overdue", async () => {
    const list = (await finStaff.get("/loans?state=overdue")).body;
    assert.equal(list.total, 1);
    assert.equal(list.counts.overdue, 1);
    assert.equal(list.items[0].overdue, true);
    assert.ok(list.items[0].daysOverdue >= 2);
    assert.equal((await finStaff.get("/files?status=BORROWED")).body.items[0].overdue, true);
  });

  it("tells the Head once per overdue loan", async () => {
    const { notifyOverdueLoans } = await import("../src/modules/loans/service");
    assert.equal(await notifyOverdueLoans(), 1);
    assert.equal(await notifyOverdueLoans(), 0, "not again for the same loan");
    const items = (await head.get("/notifications?pageSize=50")).body.items as { type: string; body: string; entityType: string; entityId: string }[];
    const note = items.find((n) => n.type === "LOAN_OVERDUE");
    assert.ok(note);
    assert.equal(note.entityType, "file");
    assert.equal(note.entityId, String(ids.cv));
    assert.match(note.body, /Rosa Magbanua/);
    // Staff are not told (and never see the name).
    const staffItems = (await finStaff.get("/notifications?pageSize=50")).body.items as { type: string }[];
    assert.ok(!staffItems.some((n) => n.type === "LOAN_OVERDUE"));
  });
});

describe("returning a binder", () => {
  it("asks what is wrong when it comes back damaged", async () => {
    const res = await finStaff.post(`/loans/${ids.loan}/return`, { condition: "DAMAGED" });
    assert.equal(res.status, 422);
    assert.ok(res.body.error.fields.remarks);
  });

  it("will not put it on a full shelf", async () => {
    const res = await finStaff.post(`/loans/${ids.loan}/return`, { locationId: ids.tiny });
    assert.equal(res.status, 422);
    assert.ok(res.body.error.fields.locationId);
  });

  it("other divisions cannot receive it", async () => {
    assert.equal((await caetStaff.post(`/loans/${ids.loan}/return`, {})).status, 403);
  });

  it("receives it back on a chosen shelf and it is available again", async () => {
    const res = await finStaff.post(`/loans/${ids.loan}/return`, { condition: "INCOMPLETE", remarks: "Two vouchers missing", locationId: ids.shelf2 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const file = (await finStaff.get(`/files/${ids.cv}`)).body;
    assert.equal(file.status, "AVAILABLE");
    assert.equal(file.locationPath, "MAIN/R1/C1/S2");
    assert.equal(file.loan, null);
    const types = (file.movements as { movementType: string }[]).map((m) => m.movementType);
    assert.deepEqual(types.slice(0, 3), ["RETURNED", "BORROWED", "REGISTERED"]);
    assert.equal(file.movements[0].reason, "Returned incomplete");
  });

  it("cannot be returned twice", async () => {
    assert.equal((await finStaff.post(`/loans/${ids.loan}/return`, {})).status, 409);
  });

  it("the Head sees the past loan; returned loans are listed", async () => {
    const file = (await head.get(`/files/${ids.cv}`)).body;
    assert.equal(file.loanHistory.length, 1);
    assert.equal(file.loanHistory[0].condition, "INCOMPLETE");
    assert.equal(file.loanHistory[0].receivedByName, "fin.staff");
    const returned = (await finStaff.get("/loans?state=returned")).body;
    assert.equal(returned.total, 1);
    assert.equal(returned.counts.out, 0);
  });

  it("can be lent again after it is back, defaulting back to its new shelf", async () => {
    const res = await lend(finStaff);
    assert.equal(res.status, 201);
    assert.match(res.body.loanNo, /-00002$/);
    assert.equal((await finStaff.post(`/loans/${res.body.id}/return`, {})).status, 200);
    assert.equal((await finStaff.get(`/files/${ids.cv}`)).body.locationPath, "MAIN/R1/C1/S2");
  });

  it("writes lending and returns to the audit log", async () => {
    const actions = ((await head.get("/audit-logs?pageSize=100")).body.items as { action: string }[]).map((a) => a.action);
    assert.ok(actions.includes("LOAN_RELEASED"));
    assert.ok(actions.includes("LOAN_RETURNED"));
  });
});

describe("locations with history", () => {
  it("a shelf a binder was once kept on cannot be deleted, only archived", async () => {
    // The binder moved from Shelf 1 to Shelf 2 when it was returned: Shelf 1 is empty but in its history.
    const res = await head.del(`/locations/${ids.shelf}`);
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.match(res.body.error.message, /Archive it instead/);
    assert.equal((await head.post(`/locations/${ids.shelf}/archive`, {})).status, 200);
  });
});
