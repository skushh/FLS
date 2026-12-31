import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { bootTestApp, Client, HEAD, type Res } from "./harness";

/**
 * Phase 3: categories, subcategories and their custom fields.
 */

let app: Awaited<ReturnType<typeof bootTestApp>>["app"];
let pool: Awaited<ReturnType<typeof bootTestApp>>["pool"];
let head: Client;
let caetAdmin: Client; // Administrator scoped to the CAET division only
let staff: Client; // FRSD Employee: can read, cannot manage
const ids: Record<string, number> = {};

type Category = {
  id: number;
  divisionId: number;
  parentId: number | null;
  code: string;
  name: string;
  periodGranularity: string;
  requiresSubOffice: boolean;
  archivedAt: string | null;
  fileCount: number;
  fields: { id: number; fieldKey: string; label: string; fieldType: string; isRequired: boolean; options: unknown }[];
};

const list = async (c: Client, query = ""): Promise<Category[]> => (await c.get(`/categories${query}`)).body.items;
const find = async (id: number | undefined, query = "?includeArchived=true") => (await list(head, query)).find((x) => x.id === id);

async function makeUser(employeeNo: string, username: string, role: string, scopeType: "GLOBAL" | "DIVISION", scopeId?: number) {
  const emp: Res = await head.post("/employees", { employeeNo, fullName: username, departmentId: ids.frsd });
  const res = await head.post("/users", {
    employeeId: emp.body.id,
    username,
    temporaryPassword: "TempPass2026a",
    roles: [{ roleId: ids[`role_${role}`], scopeType, scopeId }],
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

  caetAdmin = await makeUser("C-1", "caet.admin", "ADMIN", "DIVISION", ids.div_CAET);
  staff = await makeUser("S-1", "fin.staff", "FRSD_STAFF", "DIVISION", ids.div_FIN);
});

after(async () => {
  await pool.end();
});

describe("reading the category tree", () => {
  it("returns the seeded tree with subcategories to any signed-in user", async () => {
    const items = await list(staff);
    assert.equal(items.length, 19);
    const cv = items.find((c) => c.code === "CV")!;
    assert.ok(items.filter((c) => c.parentId === cv.id).length >= 5, "CV has its subcategories");
    assert.ok(items.every((c) => c.fileCount === 0 && Array.isArray(c.fields)));
  });

  it("filters by division", async () => {
    const caet = await list(staff, `?divisionId=${ids.div_CAET}`);
    assert.ok(caet.length > 0 && caet.every((c) => c.divisionId === ids.div_CAET));
  });

  it("requires signing in", async () => {
    assert.equal((await new Client(app).get("/categories")).status, 401);
  });
});

describe("managing categories", () => {
  it("staff without category.manage cannot change anything", async () => {
    const res = await staff.post("/categories", { divisionId: ids.div_FIN, code: "X", name: "X" });
    assert.equal(res.status, 403);
  });

  it("creates a top-level category with an upper-cased code", async () => {
    const res = await head.post("/categories", { divisionId: ids.div_FIN, code: "pr", name: "Purchase Requests", periodGranularity: "MONTH" });
    assert.equal(res.status, 201);
    ids.pr = res.body.id;
    const pr = await find(ids.pr);
    assert.equal(pr?.code, "PR");
    assert.equal(pr?.periodGranularity, "MONTH");
  });

  it("rejects a duplicate code at the same level", async () => {
    const res = await head.post("/categories", { divisionId: ids.div_FIN, code: "PR", name: "Again" });
    assert.equal(res.status, 409);
    assert.ok(res.body.error.fields.code);
  });

  it("a subcategory inherits its parent's filing rules", async () => {
    const cdcr = (await list(head)).find((c) => c.code === "CDCR")!;
    const res = await head.post("/categories", { divisionId: ids.div_FIN, parentId: cdcr.id, code: "EXTRA", name: "Extra" });
    assert.equal(res.status, 201);
    const sub = await find(res.body.id);
    assert.equal(sub?.requiresSubOffice, true);
    assert.equal(sub?.periodGranularity, cdcr.periodGranularity);
    ids.extra = res.body.id;
  });

  it("the same code is allowed under a different parent", async () => {
    const res = await head.post("/categories", { divisionId: ids.div_FIN, parentId: ids.pr, code: "EXTRA", name: "Extra PR" });
    assert.equal(res.status, 201);
    ids.prExtra = res.body.id;
  });

  it("a subcategory must be in its parent's division", async () => {
    const res = await head.post("/categories", { divisionId: ids.div_CAET, parentId: ids.pr, code: "Y", name: "Y" });
    assert.equal(res.status, 422);
  });

  it("a division-scoped administrator manages only their own division", async () => {
    assert.equal((await caetAdmin.post("/categories", { divisionId: ids.div_FIN, code: "NOPE", name: "Nope" })).status, 403);
    assert.equal((await caetAdmin.patch(`/categories/${ids.pr}`, { name: "Hijack" })).status, 403);
    const ok = await caetAdmin.post("/categories", { divisionId: ids.div_CAET, code: "MEMO", name: "Memos" });
    assert.equal(ok.status, 201);
  });

  it("renames and re-describes a category", async () => {
    const res = await head.patch(`/categories/${ids.pr}`, { name: "Purchase Requests (PR)", description: "Signed PR forms" });
    assert.equal(res.status, 200);
    assert.equal((await find(ids.pr))?.name, "Purchase Requests (PR)");
  });
});

describe("custom fields", () => {
  it("a choice list needs choices", async () => {
    const res = await head.post(`/categories/${ids.pr}/fields`, { label: "Fund", fieldType: "SELECT" });
    assert.equal(res.status, 422);
  });

  it("adds fields and derives the key from the label", async () => {
    const a = await head.post(`/categories/${ids.pr}/fields`, { label: "Fund source", fieldType: "SELECT", isRequired: true, options: { choices: ["General", "Trust", "General"] } });
    assert.equal(a.status, 201);
    const b = await head.post(`/categories/${ids.pr}/fields`, { label: "PR No. range", fieldType: "TEXT" });
    assert.equal(b.status, 201);
    ids.fundField = a.body.id;
    const pr = await find(ids.pr);
    const fund = pr?.fields.find((f) => f.id === ids.fundField);
    assert.equal(fund?.fieldKey, "fund_source");
    assert.deepEqual(fund?.options, { choices: ["General", "Trust"] }, "duplicate choices are dropped");
    assert.ok(pr?.fields.some((f) => f.fieldKey === "pr_no_range"));
  });

  it("a subcategory cannot reuse a key it inherits", async () => {
    const res = await head.post(`/categories/${ids.prExtra}/fields`, { label: "Fund source", fieldType: "TEXT" });
    assert.equal(res.status, 409);
  });

  it("a parent cannot add a key a subcategory already uses", async () => {
    assert.equal((await head.post(`/categories/${ids.prExtra}/fields`, { label: "Supplier", fieldType: "TEXT" })).status, 201);
    const res = await head.post(`/categories/${ids.pr}/fields`, { label: "Supplier", fieldType: "TEXT" });
    assert.equal(res.status, 409);
  });

  it("edits a field's label and requirement but never its type or key", async () => {
    const res = await head.patch(`/categories/fields/${ids.fundField}`, { label: "Source of funds", isRequired: false, fieldType: "TEXT", fieldKey: "x" });
    assert.equal(res.status, 200);
    const f = (await find(ids.pr))?.fields.find((x) => x.id === ids.fundField);
    assert.equal(f?.label, "Source of funds");
    assert.equal(f?.isRequired, false);
    assert.equal(f?.fieldType, "SELECT");
    assert.equal(f?.fieldKey, "fund_source");
  });

  it("archives and restores a field", async () => {
    assert.equal((await head.post(`/categories/fields/${ids.fundField}/archive`, {})).status, 200);
    assert.ok(!(await find(ids.pr, ""))?.fields.some((f) => f.id === ids.fundField), "hidden by default");
    assert.equal((await head.post(`/categories/fields/${ids.fundField}/restore`, {})).status, 200);
    assert.ok((await find(ids.pr, ""))?.fields.some((f) => f.id === ids.fundField));
  });
});

describe("archiving", () => {
  it("a category with active subcategories cannot be archived", async () => {
    const res = await head.post(`/categories/${ids.pr}/archive`, {});
    assert.equal(res.status, 422);
  });

  it("archives bottom-up and hides archived categories by default", async () => {
    assert.equal((await head.post(`/categories/${ids.prExtra}/archive`, { remarks: "Not used" })).status, 200);
    assert.equal((await head.post(`/categories/${ids.pr}/archive`, {})).status, 200);
    assert.ok(!(await list(head)).some((c) => c.id === ids.pr));
    assert.ok((await find(ids.pr))?.archivedAt);
  });

  it("an archived category cannot be edited or given subcategories", async () => {
    assert.equal((await head.patch(`/categories/${ids.pr}`, { name: "Z" })).status, 422);
    assert.equal((await head.post("/categories", { divisionId: ids.div_FIN, parentId: ids.pr, code: "Q", name: "Q" })).status, 422);
  });

  it("restores top-down", async () => {
    assert.equal((await head.post(`/categories/${ids.prExtra}/restore`, {})).status, 422, "parent still archived");
    assert.equal((await head.post(`/categories/${ids.pr}/restore`, {})).status, 200);
    assert.equal((await head.post(`/categories/${ids.prExtra}/restore`, {})).status, 200);
  });
});

describe("categories that already hold binders", () => {
  before(async () => {
    await pool.query(
      `insert into files (file_code, qr_token, natural_key, title, division_id, category_id, status, registered_by)
       values ('T-1', 'qrtokenqrtokenqrtoken1', 'test-1', 'Test binder', ?, ?, 'ARCHIVED', ?)`,
      [ids.div_FIN, ids.pr, ids.headUser],
    );
  });

  it("reports how many binders use each category", async () => {
    assert.equal((await find(ids.pr))?.fileCount, 1);
  });

  it("locks the code and filing rules but still allows a rename", async () => {
    const res = await head.patch(`/categories/${ids.pr}`, { code: "PRX", periodGranularity: "YEAR", requiresSubOffice: true });
    assert.equal(res.status, 422);
    assert.ok(res.body.error.fields.code && res.body.error.fields.periodGranularity && res.body.error.fields.requiresSubOffice);
    assert.equal((await head.patch(`/categories/${ids.pr}`, { name: "Purchase Requests" })).status, 200);
  });
});

describe("audit trail", () => {
  it("records every category and field change", async () => {
    const [rows] = await pool.query("select action, count(*) n from audit_logs where action like 'CATEGORY%' group by action");
    const counts = Object.fromEntries((rows as { action: string; n: number }[]).map((r) => [r.action, Number(r.n)])) as Record<string, number>;
    for (const action of ["CATEGORY_CREATED", "CATEGORY_UPDATED", "CATEGORY_ARCHIVED", "CATEGORY_RESTORED", "CATEGORY_FIELD_ADDED", "CATEGORY_FIELD_UPDATED", "CATEGORY_FIELD_ARCHIVED", "CATEGORY_FIELD_RESTORED"]) {
      assert.ok((counts[action] ?? 0) > 0, `${action} is audited`);
    }
  });
});
