import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "../server/api.js";
import { openStore } from "../server/local.js";
import { summary } from "../public/js/ledger.js";

const origin = "https://shop.example";
const credentials = { email: "Shop@example.org", password: "testing-password" };
const config = {
  ...credentials,
  name: "Lahore",
  owner: "Ali",
  amount: "40.50",
};
function fixture(t) {
  const db = openStore();
  t.after(() => db.close());
  async function call(path, data, cookie = "", from = origin) {
    const req = new Request(origin + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: { origin: from, "content-type": "application/json", cookie },
      body: data ? JSON.stringify(data) : undefined,
    });
    const res = await handle(req, db, "localhost");
    assert.equal(res.headers.get("cache-control"), "no-store");
    const setCookie = res.headers.get("set-cookie");
    return {
      status: res.status,
      body: await res.json(),
      setCookie,
      cookie: setCookie?.split(";")[0],
    };
  }
  const command = (session, action, data, overrides = {}) =>
    call(
      "command",
      {
        user: session.body.user.id,
        shop: session.body.shop.id,
        revision: session.body.shop.revision,
        action,
        data,
        ...overrides,
      },
      session.cookie,
    );
  return { call, command, db };
}
test("sign in, wrong passwords, CSRF, recovery, rotation and logout", async (t) => {
  const { call, db } = fixture(t);
  assert.equal(
    (await call("signup", config, "", "https://other.example")).status,
    403,
  );
  assert.equal(
    (await call("signup", { ...config, password: "short" })).status,
    400,
  );
  const a = await call("signup", config);
  assert.equal(a.status, 200);
  assert.match(
    a.setCookie,
    /__Host-sk_session=.+; Path=\/; HttpOnly; SameSite=Strict;.*Secure/,
  );
  assert.equal(a.body.user.email, "shop@example.org");
  const raw = db.prepare("SELECT password,recovery FROM owners").bind().first();
  assert.notEqual(raw.password, config.password);
  assert.notEqual(raw.recovery, a.body.recovery);
  assert.equal(
    (await call("login", { ...credentials, password: "wrong-password" }))
      .status,
    401,
  );
  const b = await call("login", credentials);
  assert.equal(b.body.shop.id, a.body.shop.id);
  assert.notEqual(a.cookie, b.cookie);
  const reset = {
    email: config.email,
    code: a.body.recovery,
    password: "replacement-1",
  };
  const c = await call("reset", reset);
  assert.equal(c.status, 200);
  assert.notEqual(c.body.recovery, a.body.recovery);
  assert.equal((await call("reset", reset)).status, 400);
  for (const cookie of [a.cookie, b.cookie]) {
    assert.equal((await call("state", null, cookie)).body.user, null);
  }
  assert.equal((await call("login", credentials)).status, 401);
  const d = await call(
    "password",
    { ...credentials, current: reset.password },
    c.cookie,
  );
  assert.equal(d.status, 200);
  assert.equal((await call("state", null, c.cookie)).body.user, null);
  assert.equal((await call("logout", {}, d.cookie)).status, 200);
  assert.equal((await call("state", null, d.cookie)).body.user, null);
});
test("requests are limited and sessions expire", async (t) => {
  const { call, db } = fixture(t);
  const a = await call("signup", config);
  db.prepare("UPDATE sessions SET expires=0").bind().run();
  assert.equal((await call("state", null, a.cookie)).body.user, null);
  db.prepare("UPDATE attempts SET hits=100").bind().run();
  assert.equal((await call("login", credentials)).status, 429);
});
test("a shop is isolated even when another owner knows its ID", async (t) => {
  const { call, command } = fixture(t);
  const a = await call("signup", config);
  const b = await call("signup", { ...config, email: "other@example.org" });
  assert.equal(
    (await call("state?shop=" + a.body.shop.id, null, b.cookie)).status,
    404,
  );
  assert.equal(
    (await command(b, "in", config, { shop: a.body.shop.id })).status,
    404,
  );
  assert.equal(
    (await command(b, "in", config, { user: a.body.user.id })).status,
    403,
  );
  assert.equal((await call("command", {})).status, 401);
  assert.equal((await command(a, "create", config)).status, 400);
  const shop = await command(a, "create", { ...config, name: "Karachi" });
  assert.equal(shop.body.shops.length, 2);
  assert.equal((await call("state", null, b.cookie)).body.shops.length, 1);
});
test("racing split bills cannot double-sell the same stock or overwrite a payment", async (t) => {
  const { call, command } = fixture(t);
  const a = await call("signup", config);
  async function save(action, data) {
    const res = await command(a, action, data);
    assert.equal(res.status, 200, res.body.error);
    a.body = res.body;
  }
  await save("party", { name: "Customer", amount: "0", supplier: false });
  await save("stock", { name: "Rice", qty: 2, amount: "100.25" });
  const sale = {
    party: 0,
    cart: { 0: 2 },
    paid: "50",
    price: 1,
    cash: 77,
    due: "2025-05-31",
  };
  assert.equal(
    (await command(a, "sale", { ...sale, paid: "205" })).status,
    400,
  );
  assert.equal(
    (await command(a, "sale", { ...sale, cart: { 0: 3 } })).status,
    400,
  );
  assert.equal(
    (await command(a, "sale", { ...sale, cart: { constructor: 1 } })).status,
    400,
  );
  const responses = await Promise.all([
    command(a, "sale", sale),
    command(a, "sale", sale),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await command(a, "sale", sale)).status, 409);
  a.body = (await call("state", null, a.cookie)).body;
  const { shop } = a.body;
  assert.equal(shop.stock[0].qty, 0);
  assert.equal(shop.entries.length, 1);
  assert.equal(shop.entries[0].lines[0].price, 10025);
  assert.equal(summary(shop).cash, 9050);
  assert.equal(summary(shop).receivable, 15050);
  assert.equal(
    (await command(a, "settle", { id: 0, amount: "151" })).status,
    400,
  );
  await save("settle", { id: 0, amount: "150.50" });
  assert.equal(summary(a.body.shop).receivable, 0);
  assert.equal(summary(a.body.shop).cash, 24100);
  assert.equal(
    (
      await call(
        "state?shop=" + shop.id + "&revision=" + a.body.shop.revision,
        null,
        a.cookie,
      )
    ).body.shop,
    undefined,
  );
  const file = {
    version: 1,
    currency: "PKR",
    unit: "paisa",
    business: a.body.shop,
  };
  const imported = await command(a, "import", { file, name: "New shop" });
  assert.equal(imported.status, 200, imported.body.error);
  assert.notEqual(imported.body.shop.id, shop.id);
  assert.equal(summary(imported.body.shop).cash, 24100);
  assert.equal(imported.body.shop.entries[0].note, "Payment received");
  file.business.entries[1].cash = 10;
  assert.equal(
    (await command(a, "import", { file, name: "Broken" })).status,
    400,
  );
  assert.equal((await call("state", null, a.cookie)).body.shops.length, 2);
});
