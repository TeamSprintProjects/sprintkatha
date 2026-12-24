import test from "node:test";
import assert from "node:assert/strict";
import { newBusiness, summary } from "../public/js/ledger.js";
import { guest, saveGuest, guestKey } from "../public/js/session.js";

const previousKey = "sprint-katha.v1";

function browser(t, previous) {
  const contents = new Map();
  if (previous) contents.set(previousKey, JSON.stringify(previous));
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => contents.get(key) ?? null,
      setItem: (key, value) => contents.set(key, value),
    },
  });
  t.after(() => {
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  });
  return contents;
}

test("a guest starts empty and setup keeps records entered before naming the shop", (t) => {
  const storage = browser(t);
  const initial = guest();
  assert.deepEqual(initial.businesses, [newBusiness("", "")]);
  assert.equal(storage.size, 0);
  const saved = saveGuest(initial, "in", {
    amount: "100",
    name: "Cash deposit",
  });
  saveGuest(saved, "profile", {
    name: "Grocery",
    owner: "Owner",
    profile: { currency: "PKR" },
  });
  const state = guest();
  assert.equal(state.businesses.length, 1);
  const shop = state.businesses[state.active];
  assert.equal(shop.name, "Grocery");
  assert.equal(summary(shop).cash, 10000);
  assert.equal(shop.entries.length, 1);
});

test("old marked shops disappear without altering user-created businesses or the previous snapshot", (t) => {
  const personal = newBusiness("Store", "Owner", 5200);
  const previous = {
    businesses: [
      { ...newBusiness("Store", "Example", 300), demo: true },
      newBusiness("Shop", "B"),
      personal,
    ],
    active: 2,
    hidden: true,
  };
  const storage = browser(t, previous);
  const state = guest();
  assert.equal(state.businesses.length, 2);
  assert.deepEqual(state.businesses[state.active], personal);
  assert.equal(state.hidden, true);
  saveGuest(state, "hide", {});
  assert.equal(storage.get(previousKey), JSON.stringify(previous));
  assert.deepEqual(
    JSON.parse(storage.get(guestKey)).businesses,
    previous.businesses.slice(1),
  );
  assert.equal(guest().hidden, false);
});

test("a removed active shop falls back to a real shop or a new empty book", (t) => {
  const real = newBusiness("Store", "Owner", 200);
  const old = { ...newBusiness("First", "Example", 999), demo: true };
  const storage = browser(t, { businesses: [old, real], active: 0 });
  assert.deepEqual(guest().businesses, [real]);
  storage.set(
    previousKey,
    JSON.stringify({ businesses: [old], active: 0, hidden: true }),
  );
  const state = guest();
  assert.deepEqual(state.businesses, [newBusiness("", "")]);
  assert.equal(state.hidden, true);
});
