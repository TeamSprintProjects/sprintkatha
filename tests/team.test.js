import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "../server/api.js";
import { openStore } from "../server/local.js";
import { digest } from "../server/access.js";
import { reads } from "../server/resources.js";
const origin = "https://shop.example",
  uid = () => crypto.randomUUID();
async function fixture(t) {
  const db = openStore();
  t.after(() => db.close());
  const sql = (text, ...a) => db.prepare(text).bind(...a);
  const owner = uid(),
    staff = uid(),
    other = uid(),
    shop = uid();
  for (const id of [owner, staff, other]) {
    sql(
      "INSERT INTO owners(id,email,password,recovery) VALUES(?,?,?,?)",
      id,
      id + "@example.org",
      "!",
      "!",
    ).run();
    sql(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      await digest(id),
      id,
      1,
      Date.now() + 900000,
    ).run();
    sql(
      "INSERT INTO shops(id,owner_id,name,name_key,owner,opening) VALUES(?,?,?,?,?,?)",
      id === owner ? shop : uid(),
      id,
      "Market",
      "market",
      "Person",
      0,
    ).run();
  }
  const revision = () =>
    sql("SELECT revision FROM shops WHERE id=?", shop).first().revision;
  async function call(id, path, data, key = uid(), from = origin) {
    const req = new Request(origin + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        origin: from,
        cookie: "__Host-sk_session=" + id,
        "Idempotency-Key": key,
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const r = await handle(req, db, "127.0.0.1");
    const body = await r.json();
    assert.equal(r.headers.get("Cache-Control"), "no-store");
    if (path.startsWith("v1/"))
      assert.equal(r.headers.get("X-Request-ID"), body.meta.requestId);
    return { status: r.status, ...body };
  }
  const command = (actor, action, data, key = uid(), rev = revision()) =>
    call(actor, "v1/commands", { shop, revision: rev, action, data }, key);
  const ok = async (...args) => {
    const r = await command(...args);
    assert.equal(r.status, 200, args[1] + " " + r.message);
    return r;
  };
  const work = (actor, view, extra = "") =>
    call(actor, "v1/work?shop=" + shop + "&view=" + view + extra);
  await ok(owner, "staff", {
    name: "Employee",
    role: "Owner",
    rate: "876.54",
    cnic: "35201-1234567-8",
  });
  await ok(owner, "party", {
    name: "Customer A",
    supplier: false,
    amount: "210",
    limit: "300",
    cnic: "35201-1234567-8",
    address: "Private address",
    phone: "03001234567",
  });
  await ok(owner, "party", {
    name: "Customer B",
    supplier: false,
    amount: "15",
  });
  await ok(owner, "party", { name: "Supplier B", supplier: true, amount: "5" });
  await ok(owner, "stock", {
    name: "Paint",
    size: "4 L",
    unit: "Drum",
    qty: 4,
    amount: "100",
    cost: "76.55",
    wholesale: "80",
    tax: "5",
  });
  async function invite(role, accept = true, assignments = []) {
    await ok(owner, "invite", { account: staff, staff: 0, role, assignments });
    const [{ member }] = (await call(staff, "v1/team")).data;
    if (accept) await ok(staff, "accept", { member });
    return member;
  }
  return {
    db,
    sql,
    shop,
    owner,
    staff,
    other,
    revision,
    call,
    command,
    ok,
    work,
    invite,
  };
}
test("A title confers no authority. Invites require an owner, a specific account, a live staff record and acceptance", async (t) => {
  const { sql, owner, staff, other, shop, call, work, command, invite, ok } =
    await fixture(t);
  assert.equal((await work(staff, "products")).status, 404);
  for (const path of ["team", "work?shop=" + shop, "history?shop=" + shop])
    assert.equal((await call("", "v1/" + path)).status, 401);
  for (const override of [
    { role: "owner" },
    { staff: 9 },
    { account: owner },
    { account: uid() },
    { role: "rider", assignments: [2] },
    { assignments: [0] },
  ]) {
    assert.equal(
      (
        await command(owner, "invite", {
          account: staff,
          role: "manager",
          staff: 0,
          ...override,
        })
      ).status,
      400,
    );
  }
  const member = await invite("cashier", false);
  assert.equal(
    (
      await command(owner, "invite", {
        account: other,
        role: "manager",
        staff: 0,
      })
    ).status,
    409,
  );
  assert.equal((await work(staff, "products")).status, 403);
  assert.equal((await command(staff, "accept", { member: uid() })).status, 403);
  assert.equal((await command(other, "accept", { member })).status, 404);
  assert.equal((await command(staff, "sale", { cart: { 0: 1 } })).status, 403);
  await ok(staff, "decline", { member });
  assert.deepEqual((await call(staff, "v1/team")).data, []);
  const again = await invite("cashier", false);
  sql("UPDATE shop_members SET expires=0 WHERE id=?", again).run();
  assert.equal((await command(staff, "accept", { member: again })).status, 404);
  await ok(owner, "revoke", { member: again });
});
test("Cashier receives allowlisted fields only. No snapshot, pricing overrides, admin, exports or cross-shop access", async (t) => {
  const {
    shop,
    owner,
    staff,
    other,
    revision,
    call,
    command,
    work,
    ok,
    invite,
  } = await fixture(t);
  const member = await invite("cashier");
  const products = await work(staff, "products"),
    customers = await work(staff, "customers");
  assert.equal(products.data[0].size, "4 L");
  assert.equal(customers.data.length, 2);
  assert.doesNotMatch(
    JSON.stringify([products, customers]),
    /cnic|address|phone|wholesale|cost|profit|7655|87654|Supplier B|35201/i,
  );
  assert.equal((await work(staff, "products", "&q=7655")).data.length, 0);
  for (const view of [
    "entries",
    "invoices",
    "balances",
    "wallets",
    "statement",
    "payroll",
    "collections",
    "members",
    "suppliers",
  ])
    assert.equal((await work(staff, view)).status, 403);
  for (const name of reads) {
    if (!["businesses", "consolidated"].includes(name))
      assert.equal(
        (await call(staff, "v1/" + name + "?shop=" + shop)).status,
        404,
        name,
      );
    else
      assert.equal(
        (await call(staff, "v1/" + name)).data.some((v) => v.id === shop),
        false,
      );
  }
  assert.equal((await call(staff, "state?shop=" + shop)).status, 404);
  assert.equal((await call(staff, "owner", {})).status, 403);
  assert.equal((await call(staff, "v1/history?shop=" + shop)).status, 403);
  for (const name of ["draft-key", "exports", "team-export", "backups"]) {
    const r = await call(staff, "v1/" + name, {
      shop,
      format: "csv",
      revision: revision(),
    });
    assert.ok([403, 404].includes(r.status), name);
  }
  const sale = {
    shop,
    user: staff,
    revision: revision(),
    action: "sale",
    data: { cart: { 0: 1 } },
  };
  assert.equal((await call(staff, "command", sale)).status, 404);
  assert.equal(
    (await call(staff, "v1/commands", { ...sale, user: owner })).status,
    403,
  );
  assert.equal(
    (await call(staff, "v1/commands", sale, uid(), "https://other.example"))
      .status,
    403,
  );
  for (const action of [
    "invite",
    "permissions",
    "revoke",
    "office",
    "archive",
    "catalogLink",
    "attachment",
    "share",
    "balance",
    "bulk",
    "correct",
    "supplierReturn",
    "stock",
    "party",
    "order",
    "in",
    "credit",
    "staff",
    "profile",
    "import",
    "reverse",
    "approve",
    "adjust",
  ])
    assert.equal((await command(staff, action, {})).status, 403, action);
  for (const extra of [
    { discount: "80" },
    { override: true },
    { lineOptions: { 0: { rate: "0.01" } } },
    { tax: false },
    { wallet: "Personal" },
    { wholesale: true },
  ])
    assert.equal(
      (await command(staff, "sale", { cart: { 0: 1 }, ...extra })).status,
      403,
    );
  assert.equal(
    (await command(staff, "settle", { id: 2, amount: "1" })).status,
    403,
  );
  const key = uid(),
    rev = revision();
  const receipt = await ok(staff, "sale", { cart: { 0: 1 } }, key, rev);
  assert.deepEqual(
    await command(staff, "sale", { cart: { 0: 1 } }, key, rev),
    receipt,
  );
  assert.equal(
    (await call(owner, "state?shop=" + shop)).shop.entries[0].cash,
    10500,
  );
  await ok(staff, "settle", { id: 0, amount: "20" });
  assert.equal((await work(staff, "customers")).data[0].balance, 19000);
  assert.equal((await work(other, "customers")).status, 404);
  assert.equal(
    (await call(owner, "v1/audit?shop=" + shop + "&q=sale")).data[0].actor,
    staff,
  );
  const history = (
    await call(owner, "v1/history?shop=" + shop + "&kind=stock&position=0")
  ).data;
  assert.equal(history[0].role, "cashier");
  assert.deepEqual(history[0].diff, [{ field: "qty", before: 4, after: 3 }]);
  assert.doesNotMatch(
    JSON.stringify((await call(owner, "v1/history?shop=" + shop)).data),
    /35201|03001234567|Private address/,
  );
  await ok(owner, "revoke", { member });
  assert.equal(
    (await command(staff, "sale", { cart: { 0: 1 } }, key, rev)).status,
    404,
  );
  assert.equal((await work(staff, "products")).status, 404);
});
test("Managers can manage inventory and balances, never grant access or bypass credit limits. Role changes stop access immediately", async (t) => {
  const { shop, owner, staff, call, command, work, ok, invite, revision } =
    await fixture(t);
  const member = await invite("manager");
  await ok(staff, "in", { name: "Deposit", amount: "10" });
  await ok(staff, "party", { id: 0, name: "Ali", phone: "03001234567" });
  const saved = (await call(owner, "state?shop=" + shop)).shop;
  assert.equal(saved.parties[0].cnic, "35201-1234567-8");
  assert.equal(saved.parties[0].limit, 30000);
  await ok(staff, "stock", { id: 0, qty: 1, amount: "100" });
  await ok(staff, "sale", { cart: { 0: 1 } });
  for (const [action, d] of [
    ["permissions", { member, role: "owner" }],
    ["credit", { id: 0, override: true, amount: "901" }],
    ["party", { id: 0, name: "Ali", limit: "1" }],
    ["staff", {}],
    ["create", {}],
    ["reverse", {}],
  ])
    assert.equal((await command(staff, action, d)).status, 403);
  await ok(owner, "permissions", { member, role: "accountant" });
  assert.equal((await work(staff, "entries")).status, 403);
  await ok(staff, "accept", { member });
  assert.equal(
    (await command(staff, "in", { name: "Deposit", amount: "10" })).status,
    403,
  );
  const summary = await work(staff, "balances");
  assert.equal(summary.data[0].cash, 11000);
  assert.equal((await work(staff, "payroll")).data[0].name, "Employee");
  assert.equal((await work(staff, "statement", "&party=0")).status, 200);
  assert.equal(
    (
      await call(staff, "v1/team-export", {
        shop,
        revision: revision(),
        format: "csv",
      })
    ).data.rows.length,
    2,
  );
  assert.equal(
    (await call(staff, "v1/team-export", { shop, revision: 0, format: "csv" }))
      .status,
    409,
  );
  assert.equal(
    (await call(owner, "v1/audit?shop=" + shop + "&q=export")).data[0].actor,
    staff,
  );
});
test("Rider sees assigned customers only. Collection is pending until exactly one approval posts cash and reduces credit", async (t) => {
  const { owner, staff, shop, revision, ok, work, call, command, invite } =
    await fixture(t);
  const member = await invite("rider", true, [0]);
  await ok(owner, "sale", { party: 0, cart: { 0: 1 }, paid: "100" });
  await ok(owner, "sale", { party: 1, cart: { 0: 1 }, paid: "100" });
  assert.deepEqual(
    (await work(staff, "customers")).data.map((c) => c.name),
    ["Customer A"],
  );
  assert.equal((await work(staff, "invoices")).data.length, 1);
  assert.equal(
    (await command(staff, "collect", { party: 1, amount: "1" })).status,
    403,
  );
  await ok(staff, "collect", { party: 0, amount: "110.50", note: "Delivered" });
  assert.equal(
    (await command(staff, "collect", { party: 0, amount: "100" })).status,
    400,
  );
  const collection = (await work(owner, "collections")).data[0].id;
  assert.equal((await work(staff, "customers")).data[0].balance, 21000);
  assert.equal((await command(staff, "approve", { collection })).status, 403);
  const rev = revision();
  const race = await Promise.all(
    [1, 2].map(() => command(owner, "approve", { collection }, uid(), rev)),
  );
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await work(staff, "customers")).data[0].balance, 9950);
  assert.equal(
    (await call(owner, "state?shop=" + shop)).shop.entries.length,
    3,
  );
  await ok(staff, "collect", { party: 0, amount: "10" });
  const second = (await work(staff, "collections")).data[0];
  await ok(owner, "reject", { collection: second.id });
  assert.equal(
    (await command(owner, "approve", { collection: second.id })).status,
    409,
  );
  await ok(owner, "permissions", { member, role: "rider", assignments: [1] });
  assert.equal((await work(staff, "collections")).data.length, 0);
  assert.equal(
    (await command(staff, "collect", { party: 0, amount: "1" })).status,
    403,
  );
});

test("A previous collector cannot review their own payment after elevation", async (t) => {
  const { owner, staff, ok, invite, work, command } = await fixture(t);
  const member = await invite("rider", true, [0]);
  await ok(staff, "collect", { party: 0, amount: "1" });
  const collection = (await work(owner, "collections")).data[0].id;
  await ok(owner, "permissions", { member, role: "manager" });
  await ok(staff, "accept", { member });
  for (const action of ["approve", "reject"])
    assert.equal((await command(staff, action, { collection })).status, 403);
  await ok(owner, "approve", { collection });
});

test("Customer assignments limit delivery records. Only the owner can attach files. History omits file contents and free text", async (t) => {
  const { owner, staff, shop, work, command, invite, ok, call } =
    await fixture(t);
  const member = await invite("rider", true, [0]);
  const old = (await work(staff, "customers")).meta;
  for (const party of ["0", "1"])
    await ok(owner, "office", {
      kind: "delivery",
      values: {
        party,
        reference: "Order " + party,
        name: "Location " + party,
        date: "2026-01-02",
        status: "Pending",
        note: "Private notes",
      },
    });
  const response = await work(staff, "deliveries");
  assert.equal(old.changed, response.meta.changed);
  assert.equal(response.data.length, 1);
  assert.equal(response.data[0].address, "Location 0");
  assert.doesNotMatch(JSON.stringify(response), /Private notes|Location 1/);
  const file = "data:image/png;base64,QUJD";
  await ok(owner, "attachment", { kind: "parties", id: 0, file });
  assert.doesNotMatch(
    JSON.stringify(await work(staff, "customers")),
    /base64|QUJD/,
  );
  assert.equal(
    (await command(staff, "attachment", { kind: "parties", id: 0, file }))
      .status,
    403,
  );
  await ok(owner, "permissions", { member, role: "rider", assignments: [1] });
  assert.equal((await work(staff, "deliveries")).data[0].address, "Location 1");
  const history = (await call(owner, "v1/history?shop=" + shop)).data;
  assert.equal(history.filter((r) => r.kind === "office").length, 2);
  assert.doesNotMatch(
    JSON.stringify(history),
    /base64|QUJD|Private notes|Location 0/,
  );
});

test("Branch reads and confirmations are owner scoped, idempotent and atomic under competing receipts", async (t) => {
  const { shop, staff, owner, revision, ok, invite, command, call } =
    await fixture(t);
  await invite("manager");
  const send = {
    kind: "dispatch",
    values: { from: "Main", to: "North", product: 0, qty: "2" },
  };
  await ok(owner, "office", { kind: "branch", values: { name: "North" } });
  assert.equal((await command(staff, "office", send)).status, 403);
  await ok(owner, "office", send);
  const list = () => call(owner, "v1/stock-transfers?shop=" + shop);
  assert.equal((await list()).data[0].status, "In transit");
  assert.equal((await call(owner, "v1/branches?shop=" + shop)).data.length, 2);
  const rev = revision(),
    r = { kind: "arrival", values: { parent: 1, status: "Received" } },
    keys = [uid(), uid()];
  const race = await Promise.all(
    keys.map((k) => command(owner, "office", r, k, rev)),
  );
  assert.deepEqual(race.map((v) => v.status).sort(), [200, 409]);
  const i = race.findIndex((v) => v.status === 200);
  assert.deepEqual(await command(owner, "office", r, keys[i], rev), race[i]);
  assert.equal((await list()).data[0].status, "Received");
  assert.equal((await command(owner, "office", r)).status, 400);
});

test("Unkeyed legacy calls, privileged exports, revoked sessions and outstanding-balance changes are enforced on the server", async (t) => {
  const {
    db,
    owner,
    staff,
    sql,
    shop,
    work,
    invite,
    command,
    call,
    ok,
    revision,
  } = await fixture(t);
  await invite("rider", true, [0]);
  const res = await handle(
    new Request(origin + "/api/command", {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        cookie: "__Host-sk_session=" + staff,
      },
      body: JSON.stringify({
        shop,
        user: staff,
        revision: revision(),
        action: "collect",
        data: { party: 0, amount: "1" },
      }),
    }),
    db,
    "127.0.0.1",
  );
  assert.equal(res.status, 404);
  assert.equal(
    (
      await call(staff, "v1/team-export", {
        shop,
        format: "xlsx",
        revision: revision(),
      })
    ).status,
    403,
  );
  await ok(staff, "collect", { party: 0, amount: "180" });
  const collection = (await work(owner, "collections")).data[0].id;
  await ok(owner, "settle", { id: 0, amount: "50" });
  assert.equal((await command(owner, "approve", { collection })).status, 400);
  assert.equal((await work(staff, "customers")).data[0].balance, 16000);
  await ok(owner, "reject", { collection });
  sql("UPDATE owners SET generation=generation+1 WHERE id=?", staff).run();
  assert.equal((await work(staff, "customers")).status, 401);
  assert.equal(
    (await command(staff, "collect", { party: 0, amount: "1" })).status,
    401,
  );
});
