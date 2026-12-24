import test from "node:test";
import assert from "node:assert/strict";
import { connected, load, request } from "../public/js/session.js";

const shop = { id: "a", revision: 0 };
const snapshot = { user: { id: "user" }, active: shop.id, shops: [shop] };

test("A dropped connection and a temporary gateway failure recover on a read", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) throw new TypeError("connection reset");
    if (calls === 2)
      return new Response("Gateway unavailable", { status: 502 });
    return Response.json(snapshot);
  });
  const result = await load("a", 0);
  const current = { ...shop, entries: [{ cash: 500 }] };
  const state = connected(result, { businesses: [current], active: 0 });
  assert.equal(calls, 3);
  assert.equal(state.businesses[state.active], current);
  assert.equal(state.businesses[state.active].entries[0].cash, 500);
});

test("An ongoing outage stops after three read attempts", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "Busy" }, { status: 503 }),
  );
  await assert.rejects(load(), { status: 503, temporary: true });
  assert.equal(fetch.mock.callCount(), 3);
});

test("A lost response never causes an automatic second write or sign-in", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("no response");
  });
  await assert.rejects(request("command", { action: "in" }), {
    uncertain: true,
  });
  await assert.rejects(request("firebase", { token: "fixture" }));
  await assert.rejects(request("pair-approve", {}));
  assert.equal(fetch.mock.callCount(), 3);
});

test("No read retry on session expiry, access denial, missing business or rate limits", async (t) => {
  let status;
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "Denied" }, { status }),
  );
  for (status of [401, 403, 404, 429]) {
    await assert.rejects(load(), { status });
  }
  assert.equal(fetch.mock.callCount(), 4);
});

test("Invalid snapshots cannot silently switch to guest or replace an unrelated shop", async (t) => {
  let result;
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(result),
  );
  for (result of [
    {},
    snapshot,
    { ...snapshot, active: "b", shops: [{ id: "b", revision: 1 }] },
    { ...snapshot, shop: { id: "unrelated" } },
  ]) {
    await assert.rejects(load("a", 1), /verify these records/);
  }
  result = { user: null };
  assert.deepEqual(await load("a", 1), result);
  assert.equal(fetch.mock.callCount(), 5);
});
