import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { bootTestApp, Client, HEAD, type Res } from "./harness";

/**
 * Phase 5: the file registry (one record per physical binder).
 */

let app: Awaited<ReturnType<typeof bootTestApp>>["app"];
let pool: Awaited<ReturnType<typeof bootTestApp>>["pool"];
let head: Client;
let finStaff: Client; // FRSD Employee, Finance division
let caetStaff: Client; // FRSD Employee, CAET division
let viewer: Client; // Viewer (global, read-only)
const ids: Record<string, number> = {};
const codes: Record<string, string> = {};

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

const register = (c: Client, body: Record<string, unknown>) => c.post("/files", { locationId: ids.shelf, ...body });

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
  for (const s of (await head.get("/org/sub-offices")).body.items as { id: number; code: string }[]) ids[`sub_${s.code}`] = s.id;
  const cats = (await head.get("/categories")).body.items as { id: number; code: string; parentId: number | null }[];
  for (const cat of cats) {
    const parent = cats.find((p) => p.id === cat.parentId);
    ids[`cat_${parent ? `${parent.code}/` : ""}${cat.code}`] = cat.id;
  }

  ids.main = await location({ typeId: ids.type_AREA, code: "MAIN", name: "Main Office Records" });
  ids.room = await location({ typeId: ids.type_ROOM, parentId: ids.main, code: "R1", name: "Records Room" });
  ids.cabinet = await location({ typeId: ids.type_CABINET, parentId: ids.room, code: "C1", name: "Cabinet 1" });
  ids.shelf = await location({ typeId: ids.type_SHELF, parentId: ids.cabinet, code: "S1", name: "Shelf 1" });
  ids.tiny = await location({ typeId: ids.type_SHELF, parentId: ids.cabinet, code: "S2", name: "Small shelf", capacity: 1 });

  finStaff = await makeUser("S-1", "fin.staff", "FRSD_STAFF", "FIN");
  caetStaff = await makeUser("S-2", "caet.staff", "FRSD_STAFF", "CAET");
  viewer = await makeUser("V-1", "a.viewer", "VIEWER");
});

after(async () => {
  await pool.end();
});

describe("registering binders", () => {
  it("registers a binder with a file code, a suggested title and its location", async () => {
    const res = await register(finStaff, { categoryId: ids["cat_CV/REGULAR"], periodYear: 2026, periodMonth: 3 });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.fileCode, "FIN-CV-2026-00001");
    ids.cv = res.body.id;
    codes.cv = res.body.fileCode;

    const file = (await finStaff.get(`/files/${ids.cv}`)).body;
    assert.equal(file.title, "Check Vouchers › Regular · March 2026");
    assert.equal(file.status, "AVAILABLE");
    assert.equal(file.locationPath, "MAIN/R1/C1/S1");
    assert.equal(file.periodLabel, "March 2026");
    assert.equal(file.registeredByName, "fin.staff");
  });

  it("refuses the same binder twice and names the existing one", async () => {
    const res = await register(finStaff, { categoryId: ids["cat_CV/REGULAR"], periodYear: 2026, periodMonth: 3 });
    assert.equal(res.status, 409);
    assert.match(res.body.error.message, new RegExp(codes.cv!));
    assert.ok(res.body.error.fields.volumeNo);
  });

  it("a second volume for the same month is a separate binder with the next number", async () => {
    const res = await register(finStaff, { categoryId: ids["cat_CV/REGULAR"], periodYear: 2026, periodMonth: 3, volumeNo: 2 });
    assert.equal(res.status, 201);
    assert.equal(res.body.fileCode, "FIN-CV-2026-00002");
    ids.cv2 = res.body.id;
  });

  it("asks for the month when the category is filed by month", async () => {
    const res = await register(finStaff, { categoryId: ids.cat_JV, periodYear: 2026 });
    assert.equal(res.status, 422);
    assert.ok(res.body.error.fields.periodMonth);
  });

  it("asks for the sub-office when the category is filed per sub-office", async () => {
    const missing = await register(finStaff, { categoryId: ids.cat_CDCR, periodYear: 2026, periodMonth: 1 });
    assert.equal(missing.status, 422);
    assert.ok(missing.body.error.fields.subOfficeId);
    const ok = await register(finStaff, { categoryId: ids.cat_CDCR, periodYear: 2026, periodMonth: 1, subOfficeId: ids.sub_APSO });
    assert.equal(ok.status, 201);
    ids.cdcr = ok.body.id;
    // Another sub-office, same month: a different binder.
    const other = await register(finStaff, { categoryId: ids.cat_CDCR, periodYear: 2026, periodMonth: 1, subOfficeId: ids.sub_GSO });
    assert.equal(other.status, 201);
  });

  it("year-filed categories need only the year", async () => {
    const res = await register(finStaff, { categoryId: ids.cat_BOOKS, periodYear: 2025, title: "General Ledger 2025" });
    assert.equal(res.status, 201);
    assert.equal(res.body.fileCode, "FIN-BOOKS-2025-00001");
  });

  it("staff can only register binders for their own division", async () => {
    const res = await register(finStaff, { categoryId: ids.cat_TDCR, periodYear: 2026, periodMonth: 1, subOfficeId: ids.sub_APSO });
    assert.equal(res.status, 403);
    const own = await register(caetStaff, { categoryId: ids.cat_TDCR, periodYear: 2026, periodMonth: 1, subOfficeId: ids.sub_APSO });
    assert.equal(own.status, 201);
    assert.match(own.body.fileCode, /^CAET-TDCR-2026-/);
    ids.tdcr = own.body.id;
  });

  it("viewers cannot register binders", async () => {
    const res = await register(viewer, { categoryId: ids.cat_JV, periodYear: 2026, periodMonth: 2 });
    assert.equal(res.status, 403);
  });

  it("a binder must go somewhere that holds binders and has room", async () => {
    const area = await register(finStaff, { categoryId: ids.cat_JV, periodYear: 2026, periodMonth: 2, locationId: ids.main });
    assert.equal(area.status, 422);
    assert.ok(area.body.error.fields.locationId);

    const first = await register(finStaff, { categoryId: ids.cat_JV, periodYear: 2026, periodMonth: 2, locationId: ids.tiny });
    assert.equal(first.status, 201);
    const full = await register(finStaff, { categoryId: ids.cat_JV, periodYear: 2026, periodMonth: 3, locationId: ids.tiny });
    assert.equal(full.status, 422);
    assert.match(full.body.error.message, /full/);
  });

  it("checks the category's extra fields", async () => {
    const field = await head.post(`/categories/${ids.cat_CV}/fields`, { label: "Check count", fieldType: "NUMBER", isRequired: true, options: { min: 1 } });
    assert.equal(field.status, 201);

    const missing = await register(finStaff, { categoryId: ids["cat_CV/LOANS"], periodYear: 2026, periodMonth: 4 });
    assert.equal(missing.status, 422);
    assert.ok(missing.body.error.fields["metadata.check_count"]);

    const low = await register(finStaff, { categoryId: ids["cat_CV/LOANS"], periodYear: 2026, periodMonth: 4, metadata: { check_count: 0 } });
    assert.equal(low.status, 422);

    const ok = await register(finStaff, { categoryId: ids["cat_CV/LOANS"], periodYear: 2026, periodMonth: 4, metadata: { check_count: "120", junk: "x" } });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const file = (await finStaff.get(`/files/${ok.body.id}`)).body;
    assert.deepEqual(file.metadata, { check_count: 120 });
    assert.equal(file.fields[0].fieldKey, "check_count");
  });
});

describe("finding binders", () => {
  it("staff see only their division; viewers see all", async () => {
    const fin = (await finStaff.get("/files?pageSize=100")).body;
    assert.ok(fin.items.every((f: { divisionCode: string }) => f.divisionCode === "FIN"));
    assert.deepEqual(fin.scope.view, [ids.div_FIN]);

    const caet = (await caetStaff.get("/files?pageSize=100")).body;
    assert.ok(caet.items.every((f: { divisionCode: string }) => f.divisionCode === "CAET"));

    const all = (await viewer.get("/files?pageSize=100")).body;
    assert.equal(all.total, fin.total + caet.total);
    assert.deepEqual(all.scope.create, []);
  });

  it("another division's binder reads as not found", async () => {
    assert.equal((await caetStaff.get(`/files/${ids.cv}`)).status, 404);
    assert.equal((await finStaff.get(`/files/${ids.tdcr}`)).status, 404);
  });

  it("searches by code and filters by category (with subcategories) and place", async () => {
    const byCode = (await finStaff.get(`/files?q=${codes.cv}`)).body;
    assert.deepEqual(byCode.items.map((f: { id: number }) => f.id), [ids.cv]);

    const cv = (await finStaff.get(`/files?categoryId=${ids.cat_CV}`)).body;
    assert.equal(cv.total, 3); // Regular ×2 and Loans

    const inCabinet = (await finStaff.get(`/files?locationId=${ids.cabinet}&pageSize=100`)).body;
    assert.ok(inCabinet.total >= 5);
    const onTiny = (await finStaff.get(`/files?locationId=${ids.tiny}`)).body;
    assert.equal(onTiny.total, 1);
  });

  it("history is shown to staff but not to viewers", async () => {
    const staffView = (await finStaff.get(`/files/${ids.cv}`)).body;
    assert.equal(staffView.movements[0].movementType, "REGISTERED");
    assert.equal(staffView.movements[0].toPath, "MAIN/R1/C1/S1");
    const viewerView = (await viewer.get(`/files/${ids.cv}`)).body;
    assert.equal(viewerView.movements, undefined);
    assert.equal(viewerView.title, staffView.title);
  });

  it("prints a QR label that leads back to the binder", async () => {
    const label = await finStaff.get(`/files/${ids.cv}/label`);
    assert.equal(label.status, 200);
    assert.match(label.body.qrSvg, /^<svg/);
    const token = label.body.qrUrl.split("/q/")[1];
    assert.ok(token);
    assert.equal((await viewer.get(`/files/by-qr/${token}`)).body.id, ids.cv);
    assert.equal((await caetStaff.get(`/files/by-qr/${token}`)).status, 404);
    assert.equal((await viewer.get(`/files/${ids.cv}/label`)).status, 403);
  });
});

describe("editing", () => {
  it("saves changes, records them in the history, and bumps the version", async () => {
    const before = (await finStaff.get(`/files/${ids.cv}`)).body;
    const res = await finStaff.patch(`/files/${ids.cv}`, { version: before.version, title: "CV Regular – March 2026", remarks: "Box is worn" });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const after = (await finStaff.get(`/files/${ids.cv}`)).body;
    assert.equal(after.title, "CV Regular – March 2026");
    assert.equal(after.version, before.version + 1);
    assert.equal(after.volumeNo, 1); // untouched fields stay as they were
    assert.equal(after.movements[0].movementType, "DETAILS_UPDATED");
    assert.deepEqual(after.movements[0].afterData, { title: "CV Regular – March 2026", remarks: "Box is worn" });
  });

  it("refuses a save based on an old copy", async () => {
    const res = await finStaff.patch(`/files/${ids.cv}`, { version: 1, title: "Stale" });
    assert.equal(res.status, 409);
  });

  it("cannot change a binder into a duplicate of another", async () => {
    const cur = (await finStaff.get(`/files/${ids.cv2}`)).body;
    const res = await finStaff.patch(`/files/${ids.cv2}`, { version: cur.version, volumeNo: 1 });
    assert.equal(res.status, 409);
  });

  it("staff cannot edit another division's binders", async () => {
    const res = await finStaff.patch(`/files/${ids.tdcr}`, { version: 1, title: "Nope" });
    assert.equal(res.status, 403);
  });
});

describe("archive, missing and found", () => {
  it("staff cannot archive or mark missing", async () => {
    assert.equal((await finStaff.post(`/files/${ids.cv2}/archive`, {})).status, 403);
    assert.equal((await finStaff.post(`/files/${ids.cv2}/missing`, { remarks: "x" })).status, 403);
  });

  it("archiving hides a binder from the normal list until it is restored", async () => {
    assert.equal((await head.post(`/files/${ids.cv2}/archive`, { remarks: "Past retention" })).status, 200);
    const list = (await head.get(`/files?categoryId=${ids.cat_CV}`)).body;
    assert.ok(!list.items.some((f: { id: number }) => f.id === ids.cv2));
    const archived = (await head.get(`/files?status=ARCHIVED`)).body;
    assert.ok(archived.items.some((f: { id: number }) => f.id === ids.cv2));

    const cur = (await head.get(`/files/${ids.cv2}`)).body;
    assert.equal((await head.patch(`/files/${ids.cv2}`, { version: cur.version, title: "x" })).status, 422);

    assert.equal((await head.post(`/files/${ids.cv2}/restore`, {})).status, 200);
    assert.equal((await head.get(`/files/${ids.cv2}`)).body.status, "AVAILABLE");
  });

  it("marking missing needs a note, and found puts it back on a shelf", async () => {
    assert.equal((await head.post(`/files/${ids.cdcr}/missing`, {})).status, 422);
    assert.equal((await head.post(`/files/${ids.cdcr}/missing`, { remarks: "Not on S1 during inventory" })).status, 200);
    assert.equal((await head.get(`/files/${ids.cdcr}`)).body.status, "MISSING");
    assert.equal((await head.post(`/files/${ids.cdcr}/archive`, {})).status, 422);

    const found = await head.post(`/files/${ids.cdcr}/found`, { locationId: ids.cabinet, remarks: "Was in cabinet drawer" });
    assert.equal(found.status, 200);
    const file = (await head.get(`/files/${ids.cdcr}`)).body;
    assert.equal(file.status, "AVAILABLE");
    assert.equal(file.locationPath, "MAIN/R1/C1");
    assert.deepEqual(file.movements.slice(0, 2).map((m: { movementType: string }) => m.movementType), ["MARKED_FOUND", "MARKED_MISSING"]);
  });

  it("every change is in the audit log", async () => {
    const actions = ((await head.get("/audit-logs?pageSize=100")).body.items as { action: string }[]).map((a) => a.action);
    for (const a of ["FILE_REGISTERED", "FILE_UPDATED", "FILE_ARCHIVED", "FILE_RESTORED", "FILE_MARKED_MISSING", "FILE_MARKED_FOUND"]) {
      assert.ok(actions.includes(a), `${a} missing from the audit log`);
    }
  });
});
