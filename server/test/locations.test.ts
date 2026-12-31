import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { bootTestApp, Client, HEAD, type Res } from "./harness";

/**
 * Phase 4: storage locations (Storage Area → Room → Cabinet → Shelf → Box → Folder).
 */

let app: Awaited<ReturnType<typeof bootTestApp>>["app"];
let pool: Awaited<ReturnType<typeof bootTestApp>>["pool"];
let head: Client;
let staff: Client; // FRSD Employee: location.view only
let viewer: Client; // Viewer: location.view only
const ids: Record<string, number> = {};

type Loc = { id: number; parentId: number | null; code: string; name: string; path: string; depth: number; capacity: number | null; archivedAt: string | null; fileCount: number; typeCode: string };

const list = async (c: Client = head, query = ""): Promise<Loc[]> => (await c.get(`/locations${query}`)).body.items;
const find = async (id: number | undefined) => (await list(head, "?includeArchived=true")).find((l) => l.id === id);
const create = (body: Record<string, unknown>) => head.post("/locations", body);

async function makeUser(employeeNo: string, username: string, role: string) {
  const emp: Res = await head.post("/employees", { employeeNo, fullName: username, departmentId: ids.frsd });
  const res = await head.post("/users", {
    employeeId: emp.body.id,
    username,
    temporaryPassword: "TempPass2026a",
    roles: [{ roleId: ids[`role_${role}`], scopeType: role === "FRSD_STAFF" ? "DIVISION" : "GLOBAL", scopeId: role === "FRSD_STAFF" ? ids.div_FIN : undefined }],
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const c = new Client(app);
  await c.loginAndActivate(username, "TempPass2026a", "NewPass2026zz");
  return c;
}

before(async () => {
  ({ app, pool } = await bootTestApp());
  head = new Client(app);
  await head.loginAndActivate(HEAD.username, HEAD.password, "HeadNewPass2026");
  ids.headUser = (await head.get("/auth/me")).body.user.id;

  const [depts] = await pool.query("select id from departments where code = 'FRSD'");
  ids.frsd = (depts as { id: number }[])[0]!.id;
  const [divs] = await pool.query("select id, code from divisions");
  for (const d of divs as { id: number; code: string }[]) ids[`div_${d.code}`] = d.id;
  for (const r of (await head.get("/roles")).body.items as { id: number; code: string }[]) ids[`role_${r.code}`] = r.id;
  for (const t of (await head.get("/locations/types")).body.items as { id: number; code: string }[]) ids[`type_${t.code}`] = t.id;

  staff = await makeUser("S-1", "fin.staff", "FRSD_STAFF");
  viewer = await makeUser("V-1", "a.viewer", "VIEWER");
});

after(async () => {
  await pool.end();
});

describe("location types", () => {
  it("lists the levels and which may sit inside which", async () => {
    const types = (await staff.get("/locations/types")).body.items as { code: string; isRoot: boolean; parentTypeIds: number[] }[];
    assert.deepEqual(types.map((t) => t.code), ["AREA", "ROOM", "CABINET", "SHELF", "ROW", "BOX", "FOLDER"]);
    assert.ok(types.find((t) => t.code === "AREA")?.isRoot);
    // The office's layout: Room 1 (FRSD Office) → Shelf 1 → Row 1.
    assert.ok(types.find((t) => t.code === "ROOM")?.isRoot, "a room can be at the top");
    assert.ok(types.find((t) => t.code === "ROW")?.parentTypeIds.includes(ids.type_SHELF!), "rows go inside shelves");
    assert.ok(types.find((t) => t.code === "SHELF")?.parentTypeIds.includes(ids.type_CABINET!));
  });
});

describe("building the tree", () => {
  it("creates a storage area at the top with its code as the address", async () => {
    const res = await create({ typeId: ids.type_AREA, code: "main", name: "Main Office Records" });
    assert.equal(res.status, 201);
    ids.main = res.body.id;
    const main = await find(ids.main);
    assert.equal(main?.path, "MAIN");
    assert.equal(main?.depth, 0);
  });

  it("only a storage area may be at the top", async () => {
    const res = await create({ typeId: ids.type_SHELF, code: "S1", name: "Loose shelf" });
    assert.equal(res.status, 422);
  });

  it("nests rooms, cabinets and shelves with a full address", async () => {
    ids.room = (await create({ typeId: ids.type_ROOM, parentId: ids.main, code: "R1", name: "Records Room" })).body.id;
    ids.cab = (await create({ typeId: ids.type_CABINET, parentId: ids.room, code: "C02", name: "Cabinet 2" })).body.id;
    const shelf = await create({ typeId: ids.type_SHELF, parentId: ids.cab, code: "S3", name: "Shelf 3", capacity: 40 });
    assert.equal(shelf.status, 201);
    ids.shelf = shelf.body.id;
    assert.equal((await find(ids.shelf))?.path, "MAIN/R1/C02/S3");
    assert.equal((await find(ids.shelf))?.depth, 3);
  });

  it("refuses a level that cannot go there", async () => {
    const res = await create({ typeId: ids.type_ROOM, parentId: ids.shelf, code: "X", name: "Room on a shelf" });
    assert.equal(res.status, 422);
    assert.ok(res.body.error.fields.typeId);
  });

  it("refuses a duplicate code in the same place, allows it elsewhere", async () => {
    assert.equal((await create({ typeId: ids.type_SHELF, parentId: ids.cab, code: "S3", name: "Again" })).status, 409);
    const other = await create({ typeId: ids.type_CABINET, parentId: ids.room, code: "C03", name: "Cabinet 3" });
    ids.cab3 = other.body.id;
    assert.equal((await create({ typeId: ids.type_SHELF, parentId: ids.cab3, code: "S3", name: "Shelf 3 of C03" })).status, 201);
  });
});

describe("who can see and change locations", () => {
  it("staff and viewers can see the tree", async () => {
    assert.ok((await list(staff)).some((l) => l.id === ids.shelf));
    assert.ok((await list(viewer)).some((l) => l.id === ids.shelf));
  });

  it("only location managers can change it", async () => {
    assert.equal((await staff.post("/locations", { typeId: ids.type_AREA, code: "Z", name: "Z" })).status, 403);
    assert.equal((await viewer.patch(`/locations/${ids.shelf}`, { name: "Hijack" })).status, 403);
  });
});

describe("editing", () => {
  it("renaming a code updates the address of everything inside", async () => {
    assert.equal((await head.patch(`/locations/${ids.cab}`, { code: "C2A" })).status, 200);
    assert.equal((await find(ids.cab))?.path, "MAIN/R1/C2A");
    assert.equal((await find(ids.shelf))?.path, "MAIN/R1/C2A/S3");
    assert.equal((await find(ids.cab3))?.path, "MAIN/R1/C03", "siblings are untouched");
  });

  it("capacity cannot drop below the binders already there", async () => {
    await pool.query(
      `insert into files (file_code, qr_token, natural_key, title, division_id, category_id, status, current_location_id, registered_by)
       select 'L-1', 'locqrtokenlocqrtoken01', 'loc-1', 'Test binder', ?, id, 'AVAILABLE', ?, ? from categories where code = 'JV' limit 1`,
      [ids.div_FIN, ids.shelf, ids.headUser],
    );
    await pool.query(
      `insert into files (file_code, qr_token, natural_key, title, division_id, category_id, status, current_location_id, registered_by)
       select 'L-2', 'locqrtokenlocqrtoken02', 'loc-2', 'Test binder 2', ?, id, 'AVAILABLE', ?, ? from categories where code = 'JV' limit 1`,
      [ids.div_FIN, ids.shelf, ids.headUser],
    );
    assert.equal((await find(ids.shelf))?.fileCount, 2);
    const res = await head.patch(`/locations/${ids.shelf}`, { capacity: 1 });
    assert.equal(res.status, 422);
    assert.equal((await head.patch(`/locations/${ids.shelf}`, { capacity: 2, name: "Shelf 3 (top)" })).status, 200);
  });
});

describe("archiving", () => {
  it("a location with binders cannot be archived", async () => {
    const res = await head.post(`/locations/${ids.shelf}/archive`, {});
    assert.equal(res.status, 422);
    assert.match(res.body.error.message, /binders are still here/);
  });

  it("a location with active locations inside cannot be archived", async () => {
    assert.equal((await head.post(`/locations/${ids.cab3}/archive`, {})).status, 422);
  });

  it("archives empty locations bottom-up and restores top-down", async () => {
    const inner = (await list(head)).find((l) => l.parentId === ids.cab3)!;
    assert.equal((await head.post(`/locations/${inner.id}/archive`, { remarks: "Removed" })).status, 200);
    assert.equal((await head.post(`/locations/${ids.cab3}/archive`, {})).status, 200);
    assert.ok(!(await list(head)).some((l) => l.id === ids.cab3), "hidden by default");
    assert.equal((await head.post(`/locations/${inner.id}/restore`, {})).status, 422, "parent still archived");
    assert.equal((await head.post(`/locations/${ids.cab3}/restore`, {})).status, 200);
    assert.equal((await head.post(`/locations/${inner.id}/restore`, {})).status, 200);
  });

  it("nothing can be added inside an archived location", async () => {
    await head.post(`/locations/${ids.cab3}/archive`, {});
    const inner = (await list(head, "?includeArchived=true")).find((l) => l.parentId === ids.cab3)!;
    await head.post(`/locations/${inner.id}/archive`, {});
    await head.post(`/locations/${ids.cab3}/archive`, {});
    const res = await create({ typeId: ids.type_SHELF, parentId: ids.cab3, code: "S9", name: "S9" });
    assert.equal(res.status, 422);
  });
});

describe("deleting", () => {
  it("deletes a location added by mistake (room → shelf → row), innermost first", async () => {
    const room = await create({ typeId: ids.type_ROOM, code: "R9", name: "Room 9 (by mistake)" });
    assert.equal(room.status, 201, JSON.stringify(room.body));
    const shelf = await create({ typeId: ids.type_SHELF, parentId: room.body.id, code: "S1", name: "Shelf 1" });
    const row = await create({ typeId: ids.type_ROW, parentId: shelf.body.id, code: "ROW1", name: "Row 1" });
    assert.equal(row.status, 201, JSON.stringify(row.body));

    const blocked = await head.del(`/locations/${room.body.id}`);
    assert.equal(blocked.status, 422, "not while something is inside");
    assert.equal((await staff.del(`/locations/${row.body.id}`)).status, 403, "staff cannot delete");

    assert.equal((await head.del(`/locations/${row.body.id}`)).status, 200);
    assert.equal((await head.del(`/locations/${shelf.body.id}`)).status, 200);
    assert.equal((await head.del(`/locations/${room.body.id}`)).status, 200);
    assert.equal((await head.del(`/locations/${room.body.id}`)).status, 404);
    const actions = ((await head.get("/audit-logs?pageSize=100")).body.items as { action: string }[]).map((x) => x.action);
    assert.ok(actions.includes("LOCATION_DELETED"));
  });
});

describe("audit trail", () => {
  it("records every location change", async () => {
    const [rows] = await pool.query("select action, count(*) n from audit_logs where action like 'LOCATION%' group by action");
    const counts = Object.fromEntries((rows as { action: string; n: number }[]).map((r) => [r.action, Number(r.n)])) as Record<string, number>;
    for (const action of ["LOCATION_CREATED", "LOCATION_UPDATED", "LOCATION_ARCHIVED", "LOCATION_RESTORED"]) {
      assert.ok((counts[action] ?? 0) > 0, `${action} is audited`);
    }
  });
});
