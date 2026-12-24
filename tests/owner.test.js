import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { handle } from "../server/api.js";
import { openStore } from "../server/local.js";

const origin = "https://shop.example";
const projectId = "example-shop";
const config = {
  projectId,
  apiKey: "test",
  appId: "example-app",
  authDomain: projectId + ".firebaseapp.com",
};
const admin = "owner@example.com";
const keys = await generateKeyPair("RS256");
const jwk = await exportJWK(keys.publicKey);
const provider = {
  sign_in_provider: "google.com",
  identities: { "google.com": ["google-1"] },
};
async function token(extra = {}) {
  return new SignJWT({
    sub: "subject",
    auth_time: Math.floor(Date.now() / 1000),
    email: admin,
    email_verified: true,
    firebase: provider,
    ...extra,
  })
    .setProtectedHeader({ alg: "RS256", kid: "fixture" })
    .setIssuer("https://securetoken.google.com/" + projectId)
    .setAudience(projectId)
    .setIssuedAt()
    .setJti(crypto.randomUUID())
    .setExpirationTime("1h")
    .sign(keys.privateKey);
}
function fixture(t) {
  const db = openStore();
  t.after(() => db.close());
  const env = {
    FIREBASE_WEB_CONFIG: JSON.stringify(config),
    OWNER_GOOGLE_EMAIL: admin,
  };
  const google = { providerId: "google.com", email: admin, rawId: "google-1" };
  const account = {
    localId: "subject",
    email: admin,
    emailVerified: true,
    providerUserInfo: [google],
  };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).startsWith("https://www.googleapis.com/service_accounts/"))
      return Response.json({
        keys: [{ ...jwk, kid: "fixture", alg: "RS256" }],
      });
    assert.equal(
      String(url),
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=test",
    );
    assert.ok(JSON.parse(options.body).idToken);
    return Response.json({ users: [account] });
  });
  async function call(path, data, cookie = "", from = origin) {
    const req = new Request(origin + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: { "content-type": "application/json", cookie, origin: from },
      body: data ? JSON.stringify(data) : undefined,
    });
    const res = await handle(req, db, "127.0.0.1", env);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const setCookie = res.headers.get("set-cookie");
    return {
      status: res.status,
      body: await res.json(),
      cookie: setCookie?.split(";")[0],
      setCookie,
    };
  }
  return { call, db, account, env, google };
}

test("Owner grant requires the verified Google identity, matching provider record and recent sign-in", async (t) => {
  const { call, env, google, account } = fixture(t);
  const login = async (extra) =>
    call("firebase", { token: await token(extra) });
  assert.equal((await call("owner", {})).status, 403);
  const info = await call("providers", {});
  assert.ok(!JSON.stringify(info.body).includes(admin));
  assert.equal(
    (await login({ firebase: { sign_in_provider: "password" } })).status,
    403,
  );
  assert.equal((await login({ email_verified: false })).status, 403);
  assert.equal(
    (await login({ auth_time: Math.floor(Date.now() / 1000) - 165 })).status,
    403,
  );
  assert.equal(
    (await login({ firebase: { sign_in_provider: "google.com" } })).status,
    403,
  );
  google.email = "different@example.com";
  assert.equal((await login()).status, 403);
  google.email = admin;
  google.rawId = "different-id";
  assert.equal((await login()).status, 403);
  google.rawId = "google-1";
  account.disabled = true;
  assert.equal((await login()).status, 403);
  account.disabled = false;
  const other = await login({ sub: "regular", email: "person@example.com" });
  assert.equal(other.body.created, true);
  assert.equal((await call("owner", {}, other.cookie)).status, 403);
  assert.equal(
    (await call("firebase", { token: await token(), link: true }, other.cookie))
      .status,
    403,
  );
  const signed = await token();
  const a = await call("firebase", { token: signed });
  assert.equal(a.status, 200);
  assert.equal(a.body.owner, true);
  assert.equal((await call("firebase", { token: signed })).status, 401);
  assert.match(
    a.setCookie,
    /^__Host-sk_session=owner\..+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=900; Secure$/,
  );
  assert.equal((await call("state", null, a.cookie)).body.owner, true);
  assert.equal(
    (await call("owner", {}, a.cookie, "https://other.example")).status,
    403,
  );
  for (const action of [
    "pair-start",
    "pair-approve",
    "command",
    "access-info",
    "password",
    "revoke-others",
  ])
    assert.equal((await call(action, {}, a.cookie)).status, 403);
  env.OWNER_GOOGLE_EMAIL = "rotated@example.com";
  assert.equal((await call("owner", {}, a.cookie)).status, 403);
  env.OWNER_GOOGLE_EMAIL = admin;
  await call("logout", {}, a.cookie);
  assert.equal((await call("owner", {}, a.cookie)).status, 403);
});

test("Owner directory is paginated, audited and read-only, excludes secrets and masks IDs until explicit disclosure", async (t) => {
  const { call, db } = fixture(t);
  const bind = (q, ...values) => db.prepare(q).bind(...values);
  let first;
  for (let i = 0; i < 22; i++) {
    const uid = crypto.randomUUID(),
      sid = crypto.randomUUID();
    if (!i) first = { account: uid, shop: sid };
    bind(
      "INSERT INTO owners(id,email,password,recovery) VALUES(?,?,?,?)",
      uid,
      "u" + i + "@example.org",
      "private-hash",
      "private-code",
    ).run();
    bind(
      "INSERT INTO identities VALUES('firebase',?,?,?)",
      "sensitive-subject-" + i,
      uid,
      "u" + i + "@example.org",
    ).run();
    bind(
      "INSERT INTO shops(id,owner_id,name,name_key,owner,opening) VALUES(?,?,?,?,?,?)",
      sid,
      uid,
      "Shop " + i,
      "shop " + i,
      "Trader",
      100,
    ).run();
  }
  const insert = (kind, pos, item) =>
    bind(
      "INSERT INTO records VALUES(?,?,?,?)",
      first.shop,
      kind,
      pos,
      JSON.stringify(item),
    ).run();
  const cnic = "12345-1234567-8";
  insert("parties", 0, { name: "Ali", supplier: false, opening: 123, cnic });
  insert("parties", 1, { name: "Noor", supplier: true, opening: 72 });
  insert("entries", 0, { bill: 1, cash: 12, party: 0, delta: 50 });
  insert("staff", 0, { name: "Staff", attendance: {} });
  insert("stock", 0, { name: "Milk", qty: 5 });
  const login = await call("firebase", { token: await token() });
  const read = async (args = {}) => {
    const r = await call("owner", args, login.cookie);
    assert.doesNotMatch(
      JSON.stringify(r.body),
      /private-hash|private-code|sensitive-subject|token_hash/,
    );
    return r;
  };
  const a = await read();
  assert.equal(a.body.rows.length, 20);
  assert.deepEqual(a.body.stats, {
    users: 22,
    businesses: 22,
    entries: 1,
    products: 1,
  });
  assert.equal((await read({ offset: 20 })).body.rows.length, 2);
  assert.equal(
    (await read({ query: "shop 0" })).body.rows[0].id,
    first.account,
  );
  const detail = await read({ view: "account", account: first.account });
  assert.equal(detail.body.rows[0].id, first.shop);
  assert.equal(detail.body.methods[0].provider, "firebase");
  const view = { view: "shop", ...first, category: "customers" };
  const row = await read(view);
  assert.equal(row.status, 200);
  assert.equal(row.body.stats.cash, 112);
  assert.equal(row.body.rows[0].item.balance, 173);
  assert.equal(row.body.rows.length, 1);
  assert.ok(!JSON.stringify(row.body).includes(cnic));
  assert.equal((await read({ ...view, query: cnic })).body.rows.length, 0);
  assert.equal((await read({ ...view, query: "Ali" })).body.rows.length, 1);
  assert.equal(
    (await read({ ...view, view: "identity", position: 0 })).body.cnic,
    cnic,
  );
  assert.equal(
    bind(
      "SELECT count(*) AS n FROM owner_activity WHERE action='identity'",
    ).first().n,
    1,
  );
  for (const category of [
    "suppliers",
    "staff",
    "inventory",
    "entries",
    "bills",
  ])
    assert.equal((await read({ ...view, category })).body.rows.length, 1);
  assert.equal(
    (await read({ ...view, account: crypto.randomUUID() })).status,
    404,
  );
  assert.equal((await read({ ...view, category: "other" })).status, 400);
  assert.equal((await read({ view: "edit" })).status, 404);
  bind("UPDATE owner_sessions SET expires=1").run();
  assert.equal((await read()).status, 403);
});

test("Verified password login checks current Firebase status and retires sessions predating a reset", async (t) => {
  const { call, account, db } = fixture(t);
  account.email = "user@example.org";
  const login = async (extra = {}) =>
    call("firebase", {
      token: await token({
        email: account.email,
        firebase: { sign_in_provider: "password" },
        ...extra,
      }),
    });
  const initial = await login();
  assert.equal(initial.status, 200);
  assert.ok((await call("state", null, initial.cookie)).body.user);
  account.emailVerified = false;
  assert.equal((await login()).status, 401);
  account.emailVerified = true;
  account.validSince = String(Math.floor(Date.now() / 1000) - 1);
  assert.equal(
    (await login({ auth_time: Number(account.validSince) - 5 })).status,
    401,
  );
  db.prepare("UPDATE sessions SET expires=expires-10000").bind().run();
  const second = await login();
  assert.equal(second.status, 200);
  assert.equal((await call("state", null, initial.cookie)).body.user, null);
  assert.ok((await call("state", null, second.cookie)).body.user);
  const third = await login();
  assert.equal(third.status, 200);
  assert.ok((await call("state", null, second.cookie)).body.user);
});
