import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "../server/api.js";
import { openStore } from "../server/local.js";
import { digest } from "../server/access.js";
import { reads } from "../server/resources.js";
const origin = "https://books.example";
async function fixture(t) {
  const db = openStore();
  t.after(() => db.close());
  const sql = (q, ...args) => db.prepare(q).bind(...args);
  const shop = crypto.randomUUID(),
    uid = crypto.randomUUID(),
    foreign = crypto.randomUUID();
  for (const id of [uid, foreign]) {
    const sid = id === uid ? shop : crypto.randomUUID();
    sql(
      "INSERT INTO owners(id,email,password,recovery) VALUES(?,?,?,?)",
      id,
      id + "@example.org",
      "!",
      "!",
    ).run();
    sql(
      "INSERT INTO shops(id,owner_id,name,name_key,owner,opening) VALUES(?,?,?,?,?,?)",
      sid,
      id,
      "Test",
      "test",
      "Owner",
      0,
    ).run();
    sql(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      await digest(id),
      id,
      1,
      Date.now() + 60000,
    ).run();
  }
  async function call(
    name,
    data,
    account = uid,
    key = crypto.randomUUID(),
    from = origin,
  ) {
    const req = new Request(origin + "/api/v1/" + name, {
      method: data ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        cookie: "__Host-sk_session=" + account,
        "Idempotency-Key": key,
        origin: from,
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const res = await handle(req, db, "127.0.0.1");
    const body = await res.json();
    assert.equal(body.success, res.ok);
    assert.ok(body.meta.requestId);
    assert.equal(res.headers.get("cache-control"), "no-store");
    return { status: res.status, ...body };
  }
  const write = (revision, action, data, key) =>
    call("commands", { shop, revision, action, data }, uid, key);
  return { call, write, shop, uid, foreign, sql };
}
test("Business resources are scoped, versioned, paginated and deny foreign or guest access", async (t) => {
  const { call, shop, write, foreign, uid } = await fixture(t);
  await write(0, "stock", {
    name: "Tin",
    amount: "10.11",
    qty: 2,
    unit: "Tin",
    size: "1L",
  });
  for (const name of reads) {
    const all = ["businesses", "consolidated"].includes(name);
    const path =
      name + "?limit=1&q=" + (all ? "Test" : "") + (all ? "" : "&shop=" + shop);
    const value = await call(path);
    assert.equal(value.status, 200, name + ":" + value.message);
    assert.ok(value.data.length <= 1);
    assert.equal((await call(path, null, "")).status, 401);
    const other = await call(path, null, foreign);
    if (!all) assert.equal(other.status, 404, name);
    else assert.ok(other.data.every((b) => b.id !== shop));
  }
  for (const name of ["backups", "exports", "draft-key", "commands"]) {
    const data =
      name === "commands"
        ? {
            shop,
            action: "in",
            data: { name: "Cash", amount: "1" },
            revision: 1,
          }
        : { shop };
    assert.equal((await call(name, data, foreign)).status, 404);
    assert.equal((await call(name, data, "")).status, 401);
    assert.equal(
      (await call(name, data, uid, "key", "https://foreign.example")).status,
      403,
    );
  }
  const key = (await call("draft-key", { shop })).data.material;
  assert.equal((await call("draft-key", { shop })).data.material, key);
  assert.equal(
    (await call("backups", { shop, format: "json", revision: 0 })).status,
    409,
  );
  assert.equal(
    (await call("backups", { shop, format: "json", revision: 1 })).data.version,
    1,
  );
  assert.equal(
    (await call("exports", { shop, format: "print", revision: 1 })).status,
    200,
  );
  assert.equal(
    (await call("sessions?shop=" + shop + "&role=cashier")).status,
    400,
  );
  assert.deepEqual((await call("branches?shop=" + shop)).data, [
    { name: "Main" },
  ]);
  assert.equal((await call("unknown?shop=" + shop)).status, 404);
  assert.equal((await call("products?limit=999&shop=" + shop)).status, 400);
  assert.equal((await call("products?q=Tin&shop=" + shop)).data[0].index, 0);
});
test("One payment receipt survives lost replies and two phones racing the last unit", async (t) => {
  const { shop, call, write, uid } = await fixture(t);
  const key = crypto.randomUUID();
  const stock = {
    name: "Paint",
    unit: "Drum",
    size: "4L",
    qty: 1,
    amount: "120.45",
  };
  const first = await write(0, "stock", stock, key);
  assert.equal(first.status, 200);
  assert.deepEqual(await write(0, "stock", { ...stock }, key), first);
  assert.equal(
    (await write(0, "stock", { ...stock, qty: 2 }, key)).status,
    409,
  );
  assert.equal(
    (await write(1, "party", { name: "Buyer", amount: "0", supplier: false }))
      .status,
    200,
  );
  const sale = {
    cart: { 0: 1 },
    party: 0,
    paid: "90",
    digital: "30",
    wallet: "Bank",
  };
  for (const extra of [
    { total: 1 },
    { cash: 1 },
    { actor: uid },
    { role: "owner" },
    { lineOptions: { 3: { rate: "1" } } },
  ]) {
    assert.equal((await write(2, "sale", { ...sale, ...extra })).status, 400);
  }
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const race = await Promise.all(keys.map((k) => write(2, "sale", sale, k)));
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  const winner = race.findIndex((r) => r.status === 200);
  const result = race[winner];
  assert.deepEqual(await write(2, "sale", sale, keys[winner]), result);
  assert.deepEqual(await write(0, "stock", stock, key), first);
  const read = async (name) => (await call(name + "?shop=" + shop)).data;
  assert.equal((await read("invoices")).length, 1);
  assert.equal((await read("products"))[0].qty, 0);
  assert.equal(
    (await read("wallets")).find((w) => w.name === "Bank").balance,
    3000,
  );
  assert.equal((await read("parties"))[0].balance, 3045);
  assert.equal((await read("audit")).length, 3);
  assert.equal((await read("movements")).length, 2);
  assert.equal((await read("reports"))[0].grossProfit, null);
});
test("Repeated identical requests at the same time have one durable receipt", async (t) => {
  const { write, sql } = await fixture(t);
  const key = crypto.randomUUID(),
    save = () => write(0, "in", { amount: "12", name: "Cash" }, key);
  const [a, b] = await Promise.all([save(), save()]);
  assert.equal(a.status, 200);
  assert.deepEqual(a, b);
  assert.equal(sql("SELECT count(*) AS n FROM command_receipts").first().n, 1);
  assert.equal(sql("SELECT count(*) AS n FROM records").first().n, 1);
});

test("Shop-scoped OCR edits, quote snapshots, order receipt, returns, balances and backup restore", async (t) => {
  const { write, call, shop } = await fixture(t);
  let revision = 0;
  const save = async (action, data) => {
    const result = await write(revision, action, data);
    assert.equal(result.status, 200, action + " " + result.message);
    revision++;
    return result.data;
  };
  const read = async (name) => (await call(name + "?shop=" + shop)).data;
  const items = ["750 ml", "2 L"].map((size) => ({
    name: "Primer",
    qty: "2",
    amount: "250",
    unit: "Mini tub",
    size,
    category: "Painting",
  }));
  await save("stock-list", { items });
  await save("party", { name: "Ali", supplier: false, amount: "0" });
  await save("party", { name: "Store", supplier: true, amount: "0" });
  assert.equal(
    (
      await write(revision, "order", {
        party: 1,
        lines: [{ key: 77, qty: 1, cost: "30" }],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await write(revision, "stock-list", {
        items: [{ ...items[0], price: 10 }],
      })
    ).status,
    400,
  );
  await save("order", { party: 1, lines: [{ key: 0, qty: "1", cost: "120" }] });
  await save("receive", { party: 1, id: 0, paid: "20" });
  assert.ok((await read("purchase-orders"))[0].received);
  assert.equal((await read("products"))[0].qty, 3);
  await save("quote", {
    party: 0,
    cart: { 1: "1" },
    discountType: "flat",
    lineOptions: { 1: { rate: "222.23", discount: "0.01", type: "flat" } },
  });
  await save("convert", {
    party: 0,
    id: 0,
    paid: "100",
    wallet: "Bank",
    digital: "30",
  });
  assert.equal((await read("invoices"))[0].lines[0].size, "2 L");
  await save("return", { bill: 1, note: "Wrong colour", quantities: ["1"] });
  assert.equal((await read("returns")).length, 1);
  assert.equal((await read("products"))[1].qty, 2);
  const backup = (await call("backups", { shop, revision, format: "json" }))
    .data;
  const created = await save("import", { file: backup, name: "Review" });
  assert.notEqual(created.shop, shop);
  const confirmed = await call("products?shop=" + created.shop);
  assert.deepEqual(
    confirmed.data.map((p) => [p.unit, p.size, p.qty]),
    items.map((p, i) => [p.unit, p.size, 3 - i]),
  );
  const consolidated = await call("consolidated");
  assert.equal(consolidated.data.length, 2);
  assert.equal(consolidated.data[0].cash, consolidated.data[1].cash);
  const material = async (shop) =>
    (await call("draft-key", { shop })).data.material;
  assert.notEqual(await material(shop), await material(created.shop));
});
test("Locked preview cannot create accounts or use an authenticated write", async (t) => {
  const { sql, uid } = await fixture(t);
  for (const endpoint of [
    "signup",
    "command",
    "v1/commands",
    "v1/draft-key",
    "v1/select-shop",
    "pair-start",
  ]) {
    const req = new Request(origin + "/api/" + endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin,
        cookie: "__Host-sk_session=" + uid,
      },
      body: "{}",
    });
    assert.equal(
      (
        await handle(req, { prepare: sql }, "127.0.0.1", {
          SK_PREVIEW_LOCK: "true",
        })
      ).status,
      403,
    );
  }
});
