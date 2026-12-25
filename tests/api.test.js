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
function fixture(t, env = {}) {
  const db = openStore();
  t.after(() => db.close());
  async function call(path, data, cookie = "", from = origin) {
    const req = new Request(origin + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: { origin: from, "content-type": "application/json", cookie },
      body: data ? JSON.stringify(data) : undefined,
    });
    const res = await handle(req, db, "localhost", env);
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

test("QR codes require a separate proof, owner approval and one-time redemption", async (t) => {
  const { call, db } = fixture(t);
  const owner = await call("signup", config);
  const { body: pair } = await call("pair-start", {});
  assert.equal((await call("pair-status", pair)).body.waiting, true);
  assert.equal((await call("pair-approve", pair)).status, 401);
  const { id, digits } = pair;
  assert.equal(
    (await call("pair-approve", { id, digits: "wrong" }, owner.cookie)).status,
    400,
  );
  assert.equal(
    (await call("pair-inspect", { id }, owner.cookie)).body.digits,
    digits,
  );
  const approve = () => call("pair-approve", { id, digits }, owner.cookie);
  assert.equal((await approve()).status, 200);
  assert.equal((await approve()).status, 410);
  assert.equal(
    (await call("pair-finish", { id, secret: "0".repeat(64) })).status,
    410,
  );
  const results = await Promise.all([
    call("pair-finish", pair),
    call("pair-finish", pair),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 410]);
  const linked = results.find((r) => r.status === 200);
  assert.notEqual(owner.cookie, linked.cookie);
  assert.equal(
    (await call("state", null, linked.cookie)).body.shop.id,
    owner.body.shop.id,
  );
  assert.equal((await call("access-info", {}, owner.cookie)).body.devices, 2);
  await call("revoke-others", {}, owner.cookie);
  assert.equal((await call("state", null, linked.cookie)).body.user, null);
  const cancelled = await call("pair-start", {});
  await call("pair-cancel", cancelled.body);
  assert.equal(
    (await call("pair-approve", cancelled.body, owner.cookie)).status,
    410,
  );
  const timeout = await call("pair-start", {});
  db.prepare("UPDATE challenges SET expires=1").bind().run();
  assert.equal(
    (await call("pair-approve", timeout.body, owner.cookie)).status,
    410,
  );
});
test("provider screens fail closed without secrets", async (t) => {
  const { call } = fixture(t);
  assert.equal(
    (await call("phone-start", { phone: "03001234567" })).status,
    503,
  );
  assert.equal((await call("google-start", {})).status, 503);
});
test("Google uses single-use state, a verified provider identity and explicit account linking", async (t) => {
  const { call } = fixture(t, {
    GOOGLE_CLIENT_ID: "client",
    GOOGLE_CLIENT_SECRET: "secret",
  });
  let valid = true;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(options.body.get("redirect_uri"), origin + "/");
      assert.equal(options.body.get("code"), "one-time-code");
      assert.ok(options.body.get("code_verifier"));
      return Response.json({ access_token: "test-token" });
    }
    assert.equal(url, "https://openidconnect.googleapis.com/v1/userinfo");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    return Response.json({
      sub: "google-test",
      email: config.email,
      email_verified: valid,
    });
  });
  const start = async (cookie) =>
    (await call("google-start", { link: !!cookie }, cookie)).body;
  const finish = (data, cookie) =>
    call("google-finish", { ...data, code: "one-time-code" }, cookie);
  const a = await start();
  assert.ok(new URL(a.url).searchParams.get("code_challenge"));
  assert.equal((await finish({ ...a, secret: "bad" })).status, 400);
  valid = false;
  assert.equal((await finish(a)).status, 400);
  valid = true;
  assert.equal((await finish(a)).status, 410);
  const owner = await call("signup", config);
  assert.equal((await finish(await start())).status, 409);
  assert.equal(
    (await finish(await start(owner.cookie), owner.cookie)).body.linked,
    true,
  );
  const login = await finish(await start());
  assert.equal(
    (await call("state", null, login.cookie)).body.shop.id,
    owner.body.shop.id,
  );
});
test("Twilio Verify is bound to the requested number and server-issued SID", async (t) => {
  const { call } = fixture(t, {
    TWILIO_ACCOUNT_SID: "ACsample",
    TWILIO_AUTH_TOKEN: "token",
    TWILIO_VERIFY_SERVICE_SID: "VAsample",
  });
  const phone = "+923001234567";
  let verified = phone;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(
      url.startsWith("https://verify.twilio.com/v2/Services/VAsample/"),
    );
    if (url.endsWith("/Verifications")) {
      assert.equal(options.body.get("To"), phone);
      return Response.json({ sid: "VEtest", status: "pending" });
    }
    assert.equal(options.body.get("VerificationSid"), "VEtest");
    return Response.json({
      to: verified,
      sid: "VEtest",
      status: options.body.get("Code") === "654321" ? "approved" : "pending",
    });
  });
  const a = await call("phone-start", { phone: "0300 1234567" });
  assert.equal(a.status, 200);
  assert.equal((await call("phone-start", { phone })).status, 429);
  const check = (code) => call("phone-finish", { ...a.body, code });
  assert.equal((await check("123456")).status, 400);
  verified = "+923009999999";
  assert.equal((await check("654321")).status, 400);
  verified = phone;
  const result = await check("654321");
  assert.equal(result.body.created, true);
  assert.equal((await check("654321")).status, 410);
  assert.equal(
    (await call("state", null, result.cookie)).body.user.email,
    phone,
  );
  assert.equal(
    (await call("access-info", {}, result.cookie)).body.password,
    false,
  );
});
test("saved business card and scanned fields survive refresh and import", async (t) => {
  const { call, command } = fixture(t);
  const session = await call("signup", config);
  const save = async (action, data) => {
    const next = await command(session, action, data);
    assert.equal(next.status, 200, next.body.error);
    session.body = next.body;
  };
  const profile = {
    currency: "PKR",
    type: "Retail shop",
    address: "Mardan",
    phone: "03001234567",
    logo: "",
  };
  await save("profile", { ...config, profile });
  await save("party", {
    supplier: false,
    name: "Example",
    amount: "0",
    cnic: "1234512345678",
    email: "customer@example.org",
    address: "Test",
  });
  await save("stock", {
    name: "Milk",
    barcode: "12345678",
    qty: 2,
    amount: "250",
  });
  assert.equal(
    (
      await command(session, "stock", {
        name: "Other",
        barcode: "12345678",
        qty: 1,
        amount: "2",
      })
    ).status,
    400,
  );
  const loaded = (await call("state", null, session.cookie)).body.shop;
  assert.deepEqual(loaded.profile, profile);
  const file = { business: loaded, version: 1, currency: "PKR", unit: "paisa" };
  await save("import", { file, name: "Imported" });
  assert.equal(session.body.shop.parties[0].cnic, "12345-1234567-8");
  assert.equal(session.body.shop.stock[0].barcode, "12345678");
  assert.deepEqual(session.body.shop.profile, profile);
});

test("Firebase exchanges verified project tokens once and preserves existing owners", async (t) => {
  const { SignJWT, generateKeyPair, exportJWK } = await import("jose");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  t.mock.method(globalThis, "fetch", async (url) => {
    if (
      String(url) ===
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=test"
    )
      return Response.json({
        users: [
          { localId: "user-b", emailVerified: true, email: config.email },
        ],
      });
    assert.equal(
      String(url),
      "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
    );
    return Response.json({ keys: [{ ...jwk, kid: "fixture", alg: "RS256" }] });
  });
  const projectId = "test-project";
  const env = {
    FIREBASE_WEB_CONFIG: JSON.stringify({
      projectId,
      apiKey: "test",
      appId: "test-app",
      authDomain: projectId + ".firebaseapp.com",
      neverExpose: "unrelated",
    }),
  };
  const settings = {};
  const { call, command } = fixture(t, settings);
  const owner = await call("signup", config);
  Object.assign(settings, env);
  const info = (await call("providers", {})).body;
  assert.equal(info.google, true);
  assert.equal(info.phone, false);
  assert.equal(info.firebase.neverExpose, undefined);
  const token = async (overrides = {}) =>
    new SignJWT({
      sub: "user-a",
      email: "new@example.org",
      email_verified: true,
      auth_time: Math.floor(Date.now() / 1000),
      firebase: { sign_in_provider: "google.com" },
      iss: "https://securetoken.google.com/" + projectId,
      aud: projectId,
      ...overrides,
    })
      .setProtectedHeader({ alg: "RS256", kid: "fixture" })
      .setIssuedAt()
      .setJti(crypto.randomUUID())
      .setExpirationTime("1h")
      .sign(privateKey);
  const exchange = async (claims, cookie = "") =>
    call("firebase", { token: await token(claims), link: !!cookie }, cookie);
  assert.equal((await exchange({ email_verified: false })).status, 403);
  assert.equal((await exchange({ aud: "another-project" })).status, 401);
  assert.equal((await exchange({ auth_time: 1 })).status, 401);
  assert.equal(
    (await exchange({ firebase: { sign_in_provider: "anonymous" } })).status,
    401,
  );
  assert.equal(
    (
      await exchange({
        firebase: { sign_in_provider: "phone" },
        phone_number: "+923001234567",
      })
    ).status,
    401,
  );
  const googleToken = await token();
  const google = await call("firebase", { token: googleToken });
  assert.equal(google.status, 200);
  assert.equal(google.body.created, true);
  const initial = (await call("state", null, google.cookie)).body.shop;
  assert.equal(initial.name, "");
  assert.equal(initial.owner, "");
  assert.deepEqual(initial.entries, []);
  assert.equal((await call("firebase", { token: googleToken })).status, 401);
  const claims = {
    sub: "user-b",
    email: config.email,
    firebase: { sign_in_provider: "password" },
  };
  assert.equal((await exchange(claims)).status, 409);
  assert.equal((await exchange(claims, owner.cookie)).body.linked, true);
  assert.equal((await exchange(claims, google.cookie)).status, 409);
  const again = await exchange(claims);
  assert.equal(
    (await call("state", null, again.cookie)).body.shop.id,
    owner.body.shop.id,
  );
  for (const path of ["login", "signup", "password", "reset"])
    assert.equal((await call(path, config)).status, 403);
  settings.FIREBASE_PHONE_ENABLED = "true";
  const phone = await exchange({
    sub: "test-mobile",
    firebase: { sign_in_provider: "phone" },
    phone_number: "+923001234567",
    email: undefined,
  });
  assert.equal(phone.body.created, true);
  assert.equal((await call("state", null, phone.cookie)).status, 200);
  // Fresh Firebase tokens from another browser must resolve the very
  // same owner and shop. Provider labels alone are never authentication.
  for (const [login, identity] of [
    [google, {}],
    [again, claims],
    [
      phone,
      {
        sub: "test-mobile",
        firebase: { sign_in_provider: "phone" },
        phone_number: "+923001234567",
        email: undefined,
      },
    ],
  ]) {
    const original = (await call("state", null, login.cookie)).body;
    const write = await command(
      { body: original, cookie: login.cookie },
      "in",
      { name: "Saved payment", amount: "42.73" },
    );
    assert.equal(write.status, 200);
    await call("logout", {}, login.cookie);
    assert.equal((await call("state", null, login.cookie)).body.user, null);
    const next = await exchange(identity);
    assert.equal(next.body.created, false);
    const remote = (await call("state", null, next.cookie)).body;
    assert.equal(remote.user.id, original.user.id);
    assert.equal(remote.active, original.active);
    assert.deepEqual(remote.shop, write.body.shop);
  }
});

test("Firebase stays off without a configured project", async (t) => {
  const { call } = fixture(t);
  assert.equal((await call("providers", {})).body.firebase, null);
  assert.equal(
    (await call("firebase", { token: "not-configured" })).status,
    503,
  );
});

test("Unchanged sync skips the ledger batch, changed sync includes saved payments exactly once", async (t) => {
  const { call, command, db } = fixture(t);
  const a = await call("signup", config);
  const shop = a.body.shop;
  const poll = () =>
    call(
      "state?shop=" + shop.id + "&revision=" + shop.revision,
      null,
      a.cookie,
    );
  const batch = t.mock.method(db, "batch");
  const unchanged = await poll();
  assert.equal(unchanged.status, 200);
  assert.equal(unchanged.body.shop, undefined);
  assert.equal(unchanged.body.active, shop.id);
  assert.equal(batch.mock.callCount(), 0);
  const entry = { name: "Cash", amount: "23" };
  const changed = await command(a, "in", entry);
  assert.equal(changed.status, 200);
  assert.equal((await command(a, "in", entry)).status, 409);
  const latest = await poll();
  assert.equal(latest.body.shop.revision, shop.revision + 1);
  assert.equal(latest.body.shop.entries.length, 1);
  assert.equal(latest.body.shop.entries[0].cash, 2300);
});

test("custom pack variants, purchases, quotes, installment payments and credit notes survive database reload", async (t) => {
  const { call, command } = fixture(t);
  const session = await call("signup", config);
  async function post(action, data) {
    const result = await command(session, action, data);
    assert.equal(result.status, 200, result.body.error);
    session.body = result.body;
  }
  await post("party", { name: "Factory", supplier: true, amount: "0" });
  await post("party", { name: "Buyer", supplier: false, amount: "0" });
  const item = {
    name: "Paint",
    unit: "Local tin",
    size: "750ml",
    qty: 4,
    amount: "250",
    cost: "180",
    tax: "10",
  };
  await post("stock-list", {
    items: [item, { ...item, size: "1L" }],
    purchase: true,
    supplier: 0,
    paid: "0",
  });
  const bad = await command(session, "stock-list", {
    items: [item, { name: "Paint", qty: 1, amount: "125" }],
  });
  assert.equal(bad.status, 400);
  await post("quote", { party: 1, cart: { 0: 2 }, tax: true });
  await post("convert", {
    party: 1,
    id: 0,
    paid: "200",
    digital: "100",
    wallet: "JazzCash",
  });
  await post("plan", { bill: 1, first: "2027-01-31", months: 3 });
  await post("settle", { id: 1, amount: "50", wallet: "Bank" });
  await post("return", { bill: 1, quantities: [1], note: "Wrong shade" });
  const { shop } = (await call("state", null, session.cookie)).body;
  assert.deepEqual(
    shop.stock.map((p) => p.qty),
    [3, 4],
  );
  assert.equal(shop.stock[1].size, "1 L");
  assert.equal(shop.entries[2].lines[0].unit, "Local tin");
  assert.equal(shop.entries[2].funds, 10000);
  assert.equal(shop.parties[1].plans[0].months, 3);
  assert.equal(summary(shop).receivable, 2500);
  assert.equal(summary(shop).payable, 144000);
  await post("import", {
    file: { business: shop, version: 1, currency: "PKR", unit: "paisa" },
    name: "Restored",
  });
  assert.equal(summary(session.body.shop).receivable, 2500);
});

test("office writes persist and link holders can only view and acknowledge one ledger until revoked", async (t) => {
  const { call, command } = fixture(t);
  const { digest } = await import("../server/access.js");
  let s = await call("signup", config);
  const write = async (action, data) => {
    const result = await command(s, action, data);
    assert.equal(result.status, 200, result.body.error);
    s = { body: result.body, cookie: s.cookie };
  };
  await write("party", {
    name: "Alice",
    supplier: false,
    phone: "03001234567",
    amount: "20",
  });
  await write("party", {
    name: "Other customer",
    supplier: false,
    amount: "10",
  });
  await write("office", {
    kind: "task",
    values: { name: "Private notes", type: "Task" },
  });
  await write("credit", { id: 0, amount: "10", note: "Private details" });
  const token = "a".repeat(64),
    shop = s.body.shop.id;
  await write("share", { id: 0, hash: await digest(token), days: 1 });
  assert.equal((await call("statement", { shop, id: 0, token })).status, 401);
  const reader = await call("signup", {
    ...config,
    email: "viewer@example.org",
  });
  const view = (values = {}) =>
    call("statement", { shop, id: 0, token, ...values }, reader.cookie);
  assert.equal((await view({ token: "0".repeat(64) })).status, 404);
  assert.equal((await view({ id: 1 })).status, 404);
  const result = await view();
  assert.equal(result.status, 200, result.body.error);
  assert.equal(result.body.balance, 3000);
  assert.doesNotMatch(
    JSON.stringify(result.body),
    /Private|Other customer|03001234567|share|hash|email/,
  );
  const reply = { reply: "Disputed", revision: result.body.revision };
  assert.equal((await view(reply)).status, 200);
  assert.equal((await view(reply)).status, 409);
  s.body = (await call("state", null, s.cookie)).body;
  assert.equal(s.body.shop.office[0].name, "Private notes");
  assert.equal(s.body.shop.parties[0].share.reply.status, "Disputed");
  await write("share", { id: 0, hash: "", days: 0 });
  assert.equal((await view()).status, 404);
});

test("catalog exposes current public prices, omits owner and costs, and can be revoked", async (t) => {
  const { call, command } = fixture(t);
  const { digest } = await import("../server/access.js");
  let s = await call("signup", config);
  const write = async (action, data) => {
    const r = await command(s, action, data);
    assert.equal(r.status, 200, r.body.error);
    s.body = r.body;
  };
  const token = "e".repeat(64),
    shop = s.body.shop.id;
  await write("stock", {
    name: "Primer",
    qty: 1,
    unit: "Gallon",
    cost: "3",
    amount: "20",
  });
  await write("catalogLink", {
    phone: "923000000000",
    days: 7,
    hash: await digest(token),
  });
  assert.equal((await call("catalog", { token, shop })).status, 401);
  const reader = await call("signup", {
    ...config,
    email: "reader@example.org",
  });
  const catalog = () => call("catalog", { token, shop }, reader.cookie);
  const res = await catalog();
  assert.equal(res.status, 200, res.body.error);
  assert.deepEqual(res.body.products, [
    { name: "Primer", unit: "Gallon", size: "", brand: "", price: 2000 },
  ]);
  assert.doesNotMatch(
    JSON.stringify(res.body),
    /owner|cost|stock|quantity|qty|hash|email/,
  );
  await write("sale", { cart: { 0: 1 } });
  await write("attachment", {
    kind: "entries",
    id: 1,
    file: "data:image/png;base64,AAAA",
  });
  assert.equal((await catalog()).body.products.length, 0);
  assert.equal(
    (await call("state", null, s.cookie)).body.shop.receipts[1],
    "data:image/png;base64,AAAA",
  );
  await write("catalogLink", { hash: "" });
  assert.equal((await catalog()).status, 404);
});

test("Business selection survives logout on other devices, refuses cross-account switches and is not changed by polling", async (t) => {
  const { call, command } = fixture(t);
  const a = await call("signup", config);
  const b = await call("signup", { ...config, email: "another@example.org" });
  const other = await command(a, "create", {
    name: "Second",
    owner: "Owner",
    amount: "0",
  });
  assert.equal(other.status, 200);
  const select = (shop, cookie = a.cookie, user = a.body.user.id) =>
    call("v1/select-shop", { user, shop }, cookie);
  const saved = await command({ body: other.body, cookie: a.cookie }, "in", {
    name: "Paid",
    amount: "5",
  });
  assert.equal(saved.status, 200);
  const second = await call("login", credentials);
  assert.equal(second.body.active, other.body.active);
  assert.deepEqual(second.body.shop, saved.body.shop);
  assert.equal((await select(a.body.active, "")).status, 401);
  assert.equal((await select(b.body.active)).status, 404);
  assert.equal((await select(a.body.active, b.cookie)).status, 403);
  assert.equal((await select(a.body.active)).status, 200);
  await call("state?shop=" + other.body.active, null, second.cookie);
  await call("logout", {}, a.cookie);
  const third = await call("login", credentials);
  assert.equal(third.body.active, a.body.active);
  assert.equal(third.body.shops.length, 2);
  assert.equal(
    (await call("state?shop=" + other.body.active, null, third.cookie)).body
      .shop.entries[0].cash,
    500,
  );
  assert.equal(
    (await call("state", null, b.cookie)).body.active,
    b.body.active,
  );
});
