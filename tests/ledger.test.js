import { change, restore } from "../public/js/commands.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  toPaisa,
  summary,
  history,
  dayKey,
  applyParty,
  addEntry,
  newBusiness,
  sale,
} from "../public/js/ledger.js";

test("currency inputs use exact integer paisa", () => {
  assert.equal(toPaisa("0.10") + toPaisa("0.2"), 30);
  assert.equal(toPaisa("5000"), 500000);
  for (const invalid of ["12.345", "1e4", "NaN", "-3", "0xF"])
    assert.throws(() => toPaisa(invalid));
});
test("cash flow rolls over on the Pakistan day boundary", () => {
  const db = newBusiness("Shop", "Owner", 100);
  const midnight = Date.parse("2026-01-31T19:00:00Z");
  addEntry(db, { cash: 320, time: midnight - 1 });
  addEntry(db, { cash: -90, time: midnight });
  assert.equal(dayKey(midnight), "2026-02-01");
  assert.equal(summary(db, midnight).net, -90);
  assert.deepEqual(
    history(db, 2, midnight).map((x) => x.amount),
    [420, 330],
  );
});
test("new books have no balances, history, pending accounts or stock alerts", () => {
  const db = newBusiness("", "");
  const s = summary(db);
  assert.deepEqual(
    [s.cash, s.payable, s.receivable, s.incoming, s.net],
    [0, 0, 0, 0, 0],
  );
  for (const rows of [s.all, s.overdue, s.low, db.staff, db.stock, db.entries])
    assert.deepEqual(rows, []);
});
test("credit, settlement and overpayment protection work for either side of the ledger", () => {
  const db = newBusiness("Shop", "A", 10000);
  db.parties = [
    { name: "Buyer", supplier: false, opening: 0 },
    { name: "Seller", supplier: true, opening: 0 },
  ];
  applyParty(db, 0, 3000, false, "", "2025-02-01");
  applyParty(db, 1, 2000, false);
  assert.equal(summary(db).cash, 10000);
  applyParty(db, 0, 3000, true);
  assert.equal(summary(db).overdue.length, 0);
  applyParty(db, 1, 1000, true);
  assert.equal(summary(db).payable, 1000);
  assert.equal(summary(db).cash, 12000);
  assert.throws(() => applyParty(db, 1, 1001, true));
  assert.equal(summary(db).cash, 12000);
});
test("cash and credit bills update inventory once and keep historical prices", () => {
  const db = newBusiness("Shop", "A");
  db.parties.push({ name: "Buyer", opening: 0 });
  db.stock = [
    { name: "Tea", qty: 5, price: 14525 },
    { name: "Rice", qty: 2, price: 100 },
  ];
  sale(db, { 0: 2 });
  sale(db, { 0: 1, 1: 1 }, 0);
  assert.equal(summary(db).cash, 29050);
  assert.equal(summary(db).receivable, 14625);
  assert.deepEqual(
    db.stock.map((p) => p.qty),
    [2, 1],
  );
  db.stock[0].price = 34500;
  assert.equal(db.entries[0].lines[0].price, 14525);
  assert.throws(() => sale(db, { 0: 1, 1: 2 }));
  assert.throws(() => sale(db, { 0: 1 }, 4));
  assert.deepEqual(
    db.stock.map((p) => p.qty),
    [2, 1],
  );
  assert.equal(db.entries.length, 2);
});

test("correcting a split bill restores stock and both balances, keeping both entries", () => {
  const db = newBusiness("Test", "Owner");
  change(db, "party", {
    name: "Buyer",
    supplier: false,
    amount: "10",
    due: "2026-03-03",
  });
  change(db, "stock", { name: "Product", qty: 3, amount: "5.25" });
  change(db, "sale", {
    cart: { 0: 3 },
    party: 0,
    paid: "5.25",
    due: "2027-01-02",
  });
  assert.equal(summary(db).receivable, 2050);
  change(db, "reverse", { number: 1, reason: "Wrong item" });
  assert.equal(db.entries.length, 2);
  assert.equal(db.entries[0].reverses, 1);
  assert.equal(summary(db).receivable, 1000);
  assert.equal(db.parties[0].due, "2026-03-03");
  assert.equal(summary(db).cash, 0);
  assert.equal(db.stock[0].qty, 3);
  assert.throws(() =>
    change(db, "reverse", { number: 1, reason: "Wrong item" }),
  );
  assert.throws(() => change(db, "reverse", { number: 2, reason: "Repeat" }));
  const restored = restore({
    business: db,
    currency: "PKR",
    unit: "paisa",
    version: 1,
  });
  assert.equal(restored.entries[0].reverses, 1);
  assert.equal(summary(restored).receivable, 1000);
});
test("attendance can be corrected and wages post to cash", () => {
  const db = newBusiness("Test", "Owner", 50000);
  change(db, "staff", { name: "Cashier", role: "Cashier" });
  for (const status of ["Absent", "Present"])
    change(db, "attendance", { id: 0, day: "2025-01-31", status });
  assert.deepEqual(db.staff[0].attendance, { "2025-01-31": "Present" });
  change(db, "wages", { id: 0, amount: "10.25" });
  assert.equal(summary(db).cash, 48975);
  change(db, "reverse", { number: 1, reason: "Incorrect amount" });
  assert.equal(summary(db).cash, 50000);
});
