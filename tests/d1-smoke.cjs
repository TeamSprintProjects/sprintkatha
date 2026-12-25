const { Miniflare } = require("miniflare");
const { buildSync } = require("esbuild");
const fs = require("node:fs");
const js = buildSync({
  stdin: {
    contents: `import {onRequest} from "./functions/api/[[path]].js";export default {fetch(request,env){return onRequest({request,env})}}`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  target: "es2022",
}).outputFiles[0].text;
(async () => {
  const mf = new Miniflare({
    modules: true,
    script: js,
    compatibilityDate: "2026-01-01",
    d1Databases: ["DB"],
  });
  try {
    const d = await mf.getD1Database("DB");
    for (const file of fs.readdirSync("migrations")) {
      const sql = fs
        .readFileSync("migrations/" + file, "utf8")
        .replace(/^--.*$/gm, "")
        .trim();
      for (const line of sql.split(";").filter((x) => x.trim()))
        await d.prepare(line).run();
    }
    const origin = "https://sk.example.org";
    let cookie = "";
    async function call(path, data, key = crypto.randomUUID()) {
      const result = await mf.dispatchFetch(origin + "/api/" + path, {
        method: data ? "POST" : "GET",
        headers: {
          origin,
          "Idempotency-Key": key,
          "content-type": "application/json",
          cookie,
        },
        body: data ? JSON.stringify(data) : undefined,
      });
      cookie = result.headers.get("set-cookie")?.split(";")[0] || cookie;
      const body = await result.json();
      return { body, status: result.status };
    }
    const assert = require("node:assert/strict");
    const user = crypto.randomUUID(),
      shop = crypto.randomUUID(),
      hash = (v) =>
        require("node:crypto").createHash("sha256").update(v).digest("hex");
    const q = (s, ...args) => d.prepare(s).bind(...args);
    await d.batch([
      q(
        "INSERT INTO owners(id,email,password,recovery) VALUES(?,?,?,?)",
        user,
        "user@example.org",
        "!",
        "!",
      ),
      q(
        "INSERT INTO shops(id,owner_id,name,name_key,owner,opening) VALUES(?,?,?,?,?,?)",
        shop,
        user,
        "Test",
        "test",
        "Owner",
        0,
      ),
      q(
        "INSERT INTO shop_profiles VALUES(?,?)",
        shop,
        JSON.stringify({
          currency: "PKR",
          type: "Grocery",
          logo: "X".repeat(8100),
        }),
      ),
      q(
        "INSERT INTO sessions VALUES(?,?,?,?)",
        hash("local"),
        user,
        1,
        Date.now() + 600000,
      ),
    ]);
    cookie = "__Host-sk_session=local";
    assert.equal(
      (await call("v1/select-shop", { user, shop })).body.data.shop,
      shop,
    );
    assert.equal((await call("state")).body.active, shop);
    const read = (revision = -1) =>
      call("state?shop=" + shop + "&revision=" + revision);
    const poll = async (revision) => {
      for (let i = 0; i < 5; i++) {
        const r = await read(revision);
        assert.equal(r.status, 200);
        assert.equal(r.body.shop, undefined);
        assert.equal(r.body.active, shop);
      }
    };
    assert.equal((await read()).body.shop.revision, 0);
    await poll(0);
    const command = () =>
      call("command", {
        user,
        shop,
        revision: 0,
        action: "in",
        data: { amount: "75", name: "test" },
      });
    const saved = await command();
    assert.equal(saved.status, 200, JSON.stringify(saved.body.error));
    assert.equal((await read(0)).body.shop.entries.length, 1);
    assert.equal((await command()).status, 409);
    await poll(1);
    assert.equal((await read()).body.shop.entries.length, 1);
    const key = crypto.randomUUID();
    const write = (revision, action, data, operation) =>
      call("v1/commands", { shop, revision, action, data }, operation);
    const stock = { name: "Unit", qty: 1, amount: "14.50" };
    const first = await write(1, "stock", stock, key);
    assert.equal(first.status, 200);
    assert.deepEqual((await write(1, "stock", stock, key)).body, first.body);
    assert.equal(
      (await write(1, "stock", { ...stock, qty: 8 }, key)).status,
      409,
    );
    const sell = () => write(2, "sale", { cart: { 0: "1" } });
    assert.deepEqual(
      (await Promise.all([sell(), sell()])).map((r) => r.status).sort(),
      [200, 409],
    );
    assert.equal((await call("v1/movements?shop=" + shop)).body.data.length, 2);
    assert.equal((await call("v1/audit?shop=" + shop)).body.data.length, 3);
    assert.equal((await call("v1/products?shop=" + shop)).body.data[0].qty, 0);
    assert.equal(
      (await call("v1/draft-key", { shop })).body.data.material.length,
      64,
    );
    assert.equal(
      (await call("v1/backups", { shop, revision: 3, format: "json" })).body
        .data.version,
      1,
    );
    const groupKey = crypto.randomUUID();
    const values = {
      group: "Trip",
      name: "Fare",
      payer: "A",
      amount: "10",
      members: "A,B",
      date: "2026-01-01",
      split: "Equal",
    };
    const expense = () =>
      write(3, "office", { kind: "expense", values }, groupKey);
    const response = await expense();
    assert.equal(response.status, 200);
    assert.deepEqual((await expense()).body, response.body);
    assert.equal((await read()).body.shop.office.length, 1);
    assert.equal(
      (await write(4, "party", { name: "A", amount: "30", supplier: false }))
        .status,
      200,
    );
    const token = "1".repeat(64);
    assert.equal(
      (await write(5, "share", { id: 0, hash: hash(token), days: 1 })).status,
      200,
    );
    const link = { shop, id: 0, token };
    cookie = "";
    assert.equal((await call("statement", link)).status, 401);
    assert.equal((await call("catalog", { shop, token })).status, 401);
    cookie = "__Host-sk_session=local";
    const view = await call("statement", link);
    assert.equal(view.status, 200, JSON.stringify(view.body));
    assert.equal(view.body.balance, 3000);
    assert.equal(
      (await call("statement", { ...link, reply: "Acknowledged", revision: 6 }))
        .status,
      200,
    );
    assert.equal(
      (await read()).body.shop.parties[0].share.reply.status,
      "Acknowledged",
    );
    assert.equal(
      (await write(7, "share", { id: 0, hash: "", days: 0 })).status,
      200,
    );
    assert.equal((await call("statement", link)).status, 404);
    const staff = crypto.randomUUID();
    const ownerCookie = cookie;
    await d.batch([
      q(
        "INSERT INTO owners(id,email,password,recovery) VALUES(?,?,?,?)",
        staff,
        "employee@example.org",
        "!",
        "!",
      ),
      q(
        "INSERT INTO sessions VALUES(?,?,?,?)",
        hash("employee"),
        staff,
        1,
        Date.now() + 900000,
      ),
    ]);
    assert.equal(
      (await write(8, "staff", { name: "Clerk", role: "Assistant" })).status,
      200,
    );
    assert.equal(
      (await write(9, "invite", { staff: 0, role: "cashier", account: staff }))
        .status,
      200,
    );
    const member = (await call("v1/work?shop=" + shop + "&view=members")).body
      .data[0].id;
    cookie = "__Host-sk_session=employee";
    assert.equal((await call("v1/work?shop=" + shop)).status, 403);
    assert.equal((await write(10, "accept", { member })).status, 200);
    assert.equal((await call("v1/work?shop=" + shop)).status, 200);
    assert.equal(
      (await call("v1/work?shop=" + shop + "&view=entries")).status,
      403,
    );
    assert.equal((await write(11, "invoiceStyle", { style: 7 })).status, 403);
    assert.equal((await write(11, "invoice", { document: {} })).status, 403);
    const payment = await write(11, "settle", { id: 0, amount: "10" });
    assert.equal(payment.status, 200);
    assert.equal(payment.body.data.entries, undefined);
    cookie = ownerCookie;
    const changes = (await call("v1/history?shop=" + shop + "&kind=entries"))
      .body.data;
    assert.equal(changes[0].actor, staff);
    assert.equal(changes[0].role, "cashier");
    assert.equal((await write(12, "revoke", { member })).status, 200);
    cookie = "__Host-sk_session=employee";
    assert.equal((await call("v1/work?shop=" + shop)).status, 404);
    cookie = ownerCookie;
    const document = {
      number: "C-1",
      date: "2026-01-02",
      seller: "Shop",
      customer: "Account",
      rows: [{ qty: "2", rate: "9.15", description: "Service" }],
    };
    assert.equal((await write(13, "invoiceStyle", { style: 22 })).status, 400);
    assert.equal((await write(13, "invoiceStyle", { style: 14 })).status, 200);
    const op = crypto.randomUUID();
    const before = (await read()).body.shop;
    assert.equal((await write(14, "invoice", { document }, op)).status, 200);
    assert.equal((await write(14, "invoice", { document }, op)).status, 200);
    assert.equal((await write(15, "invoice", { document })).status, 400);
    const after = (await read()).body.shop;
    assert.deepEqual(after.invoiceBook, { style: 14, documents: [document] });
    assert.deepEqual(after.entries, before.entries);
    assert.deepEqual(after.stock, before.stock);
    assert.equal(after.revision, 15);
    const backup = await call("v1/backups", {
      shop,
      revision: 15,
      format: "json",
    });
    assert.deepEqual(backup.body.data.business.invoiceBook, after.invoiceBook);
    console.log(
      "D1 invoice access, style, duplicate rejection, replay, backup and stock isolation passed",
    );
    console.log(
      "D1 membership, role checks, payment, history and revocation passed",
    );
    console.log(
      "D1 Pages Function transactions, revision, idempotent retry, last-unit race, draft key, exports and history passed",
    );
  } finally {
    await mf.dispose();
  }
})();
