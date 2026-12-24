import { interpret, upcoming, nextMonth } from "../public/js/entry-tools.js";
import test from "node:test";
import assert from "node:assert/strict";
import { businessTypes } from "../public/js/catalog.js";
import {
  presets,
  unitName,
  quantity,
  extended,
  matchingStock,
  moveQuantity,
  sizeName,
} from "../public/js/units.js";
import { extract, itemsMatchTotal } from "../public/js/extract.js";
import { change, restore } from "../public/js/commands.js";
import { summary, accounts, newBusiness } from "../public/js/ledger.js";
import { lineTotal } from "../public/js/pricing.js";
import {
  points,
  walletBalance,
  installmentSchedule,
  creditBills,
  payroll,
  activeEntries,
  analysis,
} from "../public/js/books.js";
import { stockMetrics, expiring } from "../public/js/stock-fields.js";
const shop = () => newBusiness("ABC", "Test", 50000);
const reload = (business) =>
  restore({
    business: structuredClone(business),
    version: 1,
    currency: "PKR",
    unit: "paisa",
  });
const primer = {
  name: "Primer",
  unit: "Drum",
  size: "16L",
  category: "Painting",
  amount: "200",
  qty: "5",
  cost: "120",
  tax: "10",
  minimum: "6",
  expiry: "2026-02-01",
};
const party = { name: "Customer", supplier: false, amount: "0" };
test("each category has its own presets and user-defined fields stay local", () => {
  const sets = businessTypes.map((c) => presets(c));
  assert.equal(
    new Set(sets.map((v) => JSON.stringify(v))).size,
    businessTypes.length,
  );
  for (const [i, c] of businessTypes.entries()) {
    if (c !== "Other") assert.notDeepEqual(sets[i], presets("Other"));
    assert.ok(sets[i].units.length > 3 && sets[i].sizes.length > 2);
    assert.ok(
      presets(c, [{ unit: "Custom tub", size: "Family size" }]).sizes.includes(
        "Family size",
      ),
    );
    assert.ok(!presets(c).units.includes("Custom tub"));
  }
  for (const unit of ["Gallon", "Quarter", "Drum", "Litre"])
    assert.ok(presets("Painting").units.includes(unit));
  assert.equal(unitName("qtr."), "Quarter");
  assert.equal(sizeName("03.640 lTR"), "3.64 L");
});
test("OCR recognizes unit position, pack capacity, Urdu labels and measured quantities", () => {
  for (const [line, ...want] of [
    ["Primer 2 x 4L Drum 350 700", "Primer", "2", "Drum", "4 L", "350"],
    ["Primer 2x4L 350 700", "Primer", "2", undefined, "4 L", "350"],
    ["Primer 2 Drum 4 L 350 700", "Primer", "2", "Drum", "4 L", "350"],
    ["Primer 4 L 2 800", "Primer", "2", undefined, "4 L", "800"],
    ["Primer 2 gal 350 700", "Primer", "2", "Gallon", undefined, "350"],
    ["Primer 2 QTR 100", "Primer", "2", "Quarter", undefined, "100"],
    ["Paint 1/4 gallon 2 500 1000", "Paint", "2", "Quarter", undefined, "500"],
    ["Shirt size 32 2 300 600", "Shirt", "2", undefined, "32", "300"],
    ["Paint ۲ ڈرم ۵۰۰ ۱۰۰۰", "Paint", "2", "Drum", undefined, "500"],
    ["Gypsum 25 kg bag 3 900 2700", "Gypsum", "3", "Bag", "25 kg", "900"],
    ["Milk 1.5 L @ 220 330", "Milk", "1.5", "Litre", undefined, "220"],
    ["Shirt L 2 300 600", "Shirt", "2", undefined, "L", "300"],
    ["Phone case 2 250", "Phone case", "2", undefined, undefined, "250"],
    [
      "White coat 3 Mini tub 300 900",
      "White coat",
      "3",
      "Mini tub",
      undefined,
      "300",
    ],
    [
      "Paint 2 x 750 ml Mini tub 100 200",
      "Paint",
      "2",
      "Mini tub",
      "750 ml",
      "100",
    ],
    [
      "Paint Family Size Mini tub 2 100 200",
      "Paint",
      "2",
      "Mini tub",
      "Family size",
      "100",
    ],
  ]) {
    const { items } = extract("Invoice #456\n" + line, "text", "auto", [
      { unit: "Mini tub", size: "Family size" },
    ]);
    const i = items[0];
    assert.ok(i, line);
    assert.deepEqual([i.name, i.qty, i.unit, i.size, i.amount], want, line);
  }
  assert.equal(
    itemsMatchTotal(extract("Milk 1.125 L 10 11.25\nTotal 11.25")),
    true,
  );
  assert.equal(itemsMatchTotal(extract("Primer 2 Qtr 10 50\nTotal 20")), false);
  const qr = extract(
    '{"items":[{"name":"Gift box","quantity":2,"uom":"pcs","packSize":"100ml","unitPrice":50}],"total":100}',
    "QR_CODE",
  );
  assert.equal(qr.items[0].name, "Gift box");
  assert.equal(qr.items[0].size, "100 ml");
  assert.equal(itemsMatchTotal(qr), true);
});
test("stock variations, custom sizes, alerts, exact quantities and atomic restocking", () => {
  const db = shop();
  change(db, "stock", { ...primer, barcode: "AB-01", sku: "S1" });
  change(db, "stock", { ...primer, size: "20 L" });
  assert.throws(() => change(db, "stock", { ...primer, size: "16 L" }));
  assert.throws(() =>
    change(db, "stock", { ...primer, size: "12 L", sku: "s1" }),
  );
  assert.throws(() => change(db, "stock", { ...primer, id: 0, size: "12 L" }));
  assert.throws(() =>
    change(db, "stock-list", {
      items: [primer, { ...primer, unit: "", size: "" }],
    }),
  );
  assert.equal(db.stock[0].qty, 5);
  assert.equal(matchingStock(db.stock, { name: "Primer" }), -1);
  assert.equal(matchingStock(db.stock, { barcode: "S1" }), 0);
  assert.equal(summary(db).low.length, 2);
  assert.ok(expiring(db.stock[1], Date.parse("2026-01-15")));
  change(db, "stock-list", {
    items: [
      { name: "primer", qty: 1, unit: "drums", size: "20l", amount: "200" },
    ],
  });
  change(db, "adjust", { id: 0, qty: 2, reason: "Damaged", note: "Dented" });
  assert.deepEqual(
    db.stock.map((x) => x.qty),
    [3, 6],
  );
  assert.deepEqual(stockMetrics(db.stock), {
    retail: 180000,
    cost: 108000,
    margin: 72000,
    unknown: 0,
  });
  assert.throws(() =>
    change(db, "adjust", {
      id: 0,
      qty: 4,
      reason: "Damaged",
      note: "Too many",
    }),
  );
  assert.equal(reload(db).stock[0].moves[0].qty, -2);
  assert.equal(moveQuantity(0.1, 0.2), 0.3);
  assert.equal(extended("0.125", 100), 13);
  for (const q of [-1, 0, "1.1234", "1e4", "0.5"])
    assert.throws(() => quantity(q, "Drum"));
});
test("measured sale, line and bill discounts, tax, wallet split, return and reversal reconcile", () => {
  const db = shop();
  change(db, "party", { ...party, terms: 7, city: "Lahore", limit: "20" });
  change(db, "stock", {
    name: "Oil",
    amount: "120",
    wholesale: "100",
    minimum: "0.1",
    qty: "1.5",
    unit: "Litre",
    tax: "10",
    cost: "50",
  });
  const order = {
    party: 0,
    cart: { 0: "0.5" },
    wholesale: true,
    tax: true,
    lineOptions: { 0: { type: "percent", discount: "10" } },
    discount: "5",
    paid: "20",
    digital: "15",
    wallet: "JazzCash",
  };
  assert.throws(() => change(db, "sale", order), /limit/);
  assert.equal(db.stock[0].qty, 1.5);
  change(db, "sale", { ...order, override: true });
  const t = db.entries[0];
  assert.equal(lineTotal(t.lines[0]), 4400);
  assert.deepEqual([t.cash, t.funds, t.delta], [500, 1500, 2400]);
  assert.deepEqual([...walletBalance(db).values()], [50500, 1500]);
  change(db, "return", { bill: 1, quantities: ["0.25"], note: "Returned" });
  assert.equal(summary(db).receivable, 200);
  assert.equal(db.stock[0].qty, 1.25);
  assert.throws(() =>
    change(db, "reverse", { number: 1, reason: "Return open" }),
  );
  assert.throws(() =>
    change(db, "return", { bill: 1, quantities: ["0.3"], note: "Too much" }),
  );
  const a = analysis(db, accounts(db), "2027-01-01");
  assert.deepEqual([a.revenue, a.tax, a.cost], [2000, 200, 1250]);
  change(db, "return", { bill: 1, quantities: ["0.25"], note: "Remainder" });
  assert.equal(summary(db).cash, 48500);
  assert.equal(summary(reload(db)).receivable, 0);
  for (const number of [3, 2, 1])
    change(db, "reverse", { number, reason: "Correct" });
  assert.equal(activeEntries(db).length, 0);
  assert.equal(reload(db).stock[0].qty, 1.5);
  assert.equal(walletBalance(db).get("JazzCash"), 0);
});
test("quote converts once at its original price, qist handles month ends and partial settlements", () => {
  const db = shop();
  change(db, "party", party);
  change(db, "stock", primer);
  change(db, "quote", { party: 0, cart: { 0: 2 } });
  assert.equal(db.entries.length, 0);
  change(db, "stock", { id: 0, amount: "400", qty: 0 });
  change(db, "convert", { party: 0, id: 0, paid: "100" });
  assert.equal(db.entries[0].delta, 30000);
  assert.throws(() => change(db, "convert", { party: 0, id: 0, paid: "100" }));
  change(db, "plan", { bill: 1, first: "2028-01-31", months: 3 });
  change(db, "settle", { id: 0, amount: "125", wallet: "Bank" });
  const copy = reload(db);
  const [plan] = creditBills(copy, accounts(copy), "2028-03-01");
  assert.deepEqual(
    plan.schedule.map((s) => s.status),
    ["Paid", "Overdue", "Pending"],
  );
  assert.equal(plan.schedule[1].received, 2500);
  assert.equal(plan.schedule[1].due, "2028-02-29");
  assert.equal(plan.schedule[2].due, "2028-03-31");
  assert.equal(copy.parties[0].quotes[0].converted, 1);
  assert.equal(
    installmentSchedule(100, 3, "2027-01-31", 0, "").reduce(
      (n, s) => n + s.value,
      0,
    ),
    100,
  );
});
test("supplier purchases are opt-in and cannot be reversed below available stock", () => {
  const db = shop();
  change(db, "party", { ...party, supplier: true });
  const data = {
    purchase: true,
    supplier: 0,
    items: [{ ...primer, qty: 3 }],
    paid: "100",
  };
  change(db, "stock-list", data);
  assert.equal(summary(db).cash, 40000);
  assert.equal(summary(db).payable, 26000);
  change(db, "sale", { cart: { 0: 2 } });
  assert.throws(() => change(db, "reverse", { number: 1, reason: "Sold" }));
  const copy = reload(db);
  change(copy, "reverse", { number: 2, reason: "Mistake" });
  change(copy, "reverse", { number: 1, reason: "Correct purchase" });
  assert.equal(copy.stock[0].qty, 0);
  assert.equal(summary(copy).payable, 0);
  assert.equal(summary(reload(copy)).cash, 50000);
});
test("wallet transfers and wages can be reversed without affecting unrelated balances", () => {
  const db = shop();
  change(db, "transfer", { from: "Cash", to: "Bank", amount: "200" });
  change(db, "transfer", { from: "Bank", to: "JazzCash", amount: "50" });
  assert.deepEqual(
    [...walletBalance(reload(db)).values()],
    [30000, 15000, 5000],
  );
  assert.throws(() =>
    change(db, "transfer", { from: "Bank", to: "Cash", amount: "151" }),
  );
  change(db, "reverse", { number: 2, reason: "Mistake" });
  change(db, "staff", {
    name: "Ali",
    role: "Sales",
    payType: "Daily",
    rate: "200",
    commission: "2.5",
    overtimeRate: "30",
  });
  change(db, "attendance", {
    id: 0,
    status: "Half day",
    day: "2025-01-12",
    hours: 4,
    overtime: 1,
  });
  change(db, "present-all", { day: "2025-01-12" });
  change(db, "wages", {
    id: 0,
    payMonth: "2025-01",
    advance: true,
    amount: "20",
  });
  assert.equal(payroll(reload(db), 0, "2025-01", { sales: 10000 }).net, 11250);
  assert.equal(summary(db).cash, 28000);
});
test("purchase orders are non-posting until receipt, and load commissions reconcile", () => {
  const db = shop();
  change(db, "stock", primer);
  change(db, "party", { ...party, supplier: true });
  change(db, "order", { party: 0, lines: [{ key: 0, qty: 2, cost: "125" }] });
  assert.equal(db.stock[0].qty, 5);
  assert.equal(db.entries.length, 0);
  change(db, "receive", { party: 0, id: 0, paid: "50" });
  assert.equal(db.stock[0].qty, 7);
  assert.equal(summary(db).payable, 20000);
  assert.throws(() => change(db, "receive", { party: 0, id: 0, paid: "50" }));
  change(db, "transfer", { from: "Cash", to: "EasyPaisa", amount: "100" });
  change(db, "utility", {
    name: "Top up",
    category: "Jazz",
    wallet: "EasyPaisa",
    amount: "100",
    commission: "2",
  });
  assert.deepEqual([...walletBalance(reload(db)).values()], [45000, 200]);
  change(db, "reverse", { number: 3, reason: "Wrong customer" });
  assert.deepEqual([...walletBalance(reload(db)).values()], [35000, 10000]);
});
test("recurring cash entries remain drafts until confirmed and cannot double-post", () => {
  const db = shop();
  change(db, "out", { name: "Rent", amount: "100", next: "2028-01-31" });
  assert.equal(upcoming(db, "2028-01-30")[0].status, "Upcoming");
  const next = nextMonth("2028-01-31");
  assert.equal(next, "2028-02-29");
  change(db, "repeat", { number: 1, next });
  assert.throws(() => change(db, "repeat", { number: 1, next }));
  assert.equal(summary(db).cash, 30000);
  assert.equal(upcoming(reload(db))[0].due, next);
  change(db, "reverse", { number: 2, reason: "Mistake" });
  assert.equal(upcoming(reload(db))[0].number, 1);
});
test("dictation parser accepts one unambiguous amount and direction", () => {
  assert.deepEqual(interpret("Ali ko 1500 diye"), {
    name: "Ali",
    amount: "1500",
    incoming: false,
  });
  assert.deepEqual(interpret("Received 5,000 from Ahmed"), {
    name: "Ahmed",
    amount: "5000",
    incoming: true,
  });
  assert.throws(() => interpret("Received 10 or 30 from Ana"));
});
test("loyalty is opt-in, discounts the direct sale and follows full returns", () => {
  const db = shop();
  change(db, "stock", primer);
  change(db, "party", { ...party, earnRate: "2" });
  const sale = { party: 0, cart: { 0: 1 }, paid: 200 };
  change(db, "sale", sale);
  assert.equal(points(db, 0), 4);
  assert.throws(() => change(db, "sale", { ...sale, paid: 195, redeem: "5" }));
  change(db, "sale", { ...sale, paid: "196", redeem: "4" });
  assert.equal(points(reload(db), 0), 2);
  change(db, "return", { bill: 2, quantities: [1], note: "Changed mind" });
  assert.equal(points(reload(db), 0), 4);
});
