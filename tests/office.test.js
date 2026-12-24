import test from "node:test";
import assert from "node:assert/strict";
import { change, restore } from "../public/js/commands.js";
import { summary, dayKey, newBusiness } from "../public/js/ledger.js";
import { walletBalance } from "../public/js/books.js";
import {
  analyze,
  loanBalance,
  loanSchedule,
  splitExpense,
  groupBalance,
  journal,
  alertsFor,
} from "../public/js/finance.js";
import { warehouses, profileOf } from "../public/js/office.js";
import { seal, openBackup } from "../public/js/encrypted.js";
import { parseCSV, csv } from "../public/js/files.js";
import { findEntries } from "../public/js/desk.js";
const date = dayKey(Date.now());
const create = () => newBusiness("Shop", "Owner", 15000);
const office = (db, kind, values) => change(db, "office", { kind, values });
const copy = (db) =>
  restore(
    JSON.parse(
      JSON.stringify({
        version: 1,
        unit: "paisa",
        currency: "PKR",
        business: db,
      }),
    ),
  );
const customer = { name: "Alice", supplier: false, amount: "200" };
const item = {
  name: "Gloss",
  sku: "P01",
  unit: "Gallon",
  size: "4 L",
  qty: "4",
  amount: "30",
  cost: "12",
  tax: "10",
};
test("bank confirmation posts exactly once, with the correct wallet and balance after restore", () => {
  const db = create();
  change(db, "party", customer);
  office(db, "bank", { name: "Savings", bank: "Bank", amount: "40" });
  function pay(reference) {
    office(db, "payment", {
      party: 0,
      wallet: "Savings",
      date,
      amount: "60",
      reference,
    });
  }
  pay("one");
  office(db, "confirm", { parent: 1, status: "Bounced" });
  pay("two");
  assert.equal(summary(db).receivable, 20000);
  office(db, "confirm", { parent: 3, status: "Confirmed" });
  assert.throws(
    () => office(db, "confirm", { parent: 3, status: "Confirmed" }),
    /processed/,
  );
  assert.throws(() => pay("one"));
  assert.throws(() => change(db, "reverse", { number: 2, reason: "test" }));
  assert.equal(walletBalance(db).get("Savings"), 10000);
  const duplicate = copy(db);
  assert.equal(summary(duplicate).receivable, 14000);
  assert.deepEqual(duplicate.office, db.office);
  assert.equal(summary(duplicate).cash, 15000);
});
test("loan amortization conserves principal and treats reversals and early payoff safely", () => {
  const loan = {
    name: "Cash loan",
    direction: "Lent",
    amount: "100",
    interest: "Simple",
    rate: "2",
    periods: "3",
    frequency: "Monthly",
    start: "2024-01-31",
    fee: "5",
  };
  for (const interest of ["EMI", "Compound", "Simple", "Interest-free"]) {
    const rows = loanSchedule({ ...loan, interest });
    assert.equal(rows[0].date, "2024-02-29");
    assert.equal(rows[1].date, "2024-03-31");
    assert.equal(
      rows.reduce((s, x) => s + x.principal, 0),
      10000,
    );
  }
  const db = create();
  office(db, "loan", loan);
  office(db, "fee", { parent: 0, date, reference: "Overdue" });
  office(db, "repayment", { parent: 0, date, amount: "20" });
  assert.equal(loanBalance(db, db.office[0]).left, 9100);
  assert.throws(() =>
    office(db, "repayment", { parent: 0, date, amount: "100" }),
  );
  office(db, "repayment", { parent: 0, date, amount: "91" });
  assert.equal(loanBalance(copy(db), db.office[0]).left, 0);
  assert.equal(summary(db).cash, 16100);
});
test("group splits preserve minor units and cannot be settled twice", () => {
  const db = create(),
    expense = {
      group: "Trip",
      name: "Fare",
      payer: "A",
      amount: "100",
      split: "Equal",
      members: "A,B,C",
      date,
    };
  for (const fields of [
    {},
    { split: "Percentage", members: "A=10,B=90" },
    { split: "Amounts", members: "A=30,B=70" },
  ]) {
    assert.equal(
      splitExpense({ ...expense, ...fields }).reduce((n, x) => n + x.net, 0),
      0,
    );
  }
  assert.throws(() =>
    splitExpense({ ...expense, split: "Percentage", members: "A=5,B=5" }),
  );
  office(db, "expense", expense);
  for (const v of groupBalance(db, "Trip").suggestions) {
    const pay = () =>
      office(db, "settlement", {
        ...v,
        amount: v.amount / 100,
        group: "Trip",
        date,
      });
    pay();
    assert.throws(pay);
  }
  assert.deepEqual(groupBalance(copy(db), "Trip").suggestions, []);
  assert.equal(db.entries.length, 0);
});
test("branch inventory protects reserved stock and supports partial vendor returns", () => {
  const db = create();
  change(db, "party", { ...customer, amount: "0", supplier: true });
  change(db, "stock-list", {
    items: [item],
    purchase: true,
    paid: "36",
    supplier: 0,
  });
  office(db, "branch", { name: "North" });
  office(db, "relocate", { from: "Main", to: "North", product: 0, qty: "1" });
  assert.deepEqual(
    [...warehouses(db, 0)],
    [
      ["Main", 3],
      ["North", 1],
    ],
  );
  assert.throws(() => change(structuredClone(db), "sale", { cart: { 0: 4 } }));
  change(db, "supplierReturn", {
    number: 1,
    index: 0,
    qty: "2",
    reason: "Mismatch",
  });
  assert.equal(summary(db).cash, 12600);
  assert.equal(summary(db).payable, 0);
  assert.equal(copy(db).stock[0].qty, 2);
  assert.equal(analyze(db).purchases, 2400);
  assert.throws(() =>
    change(db, "supplierReturn", {
      number: 1,
      index: 0,
      qty: "3",
      reason: "Again",
    }),
  );
});
test("reconcile, budget alerts, correcting a backdated expense, journal and period lock", () => {
  const db = create(),
    month = date.slice(0, 7);
  office(db, "budget", {
    category: "Rent",
    amount: "20",
    month,
    threshold: "80",
  });
  change(db, "out", { amount: "10", name: "Office", date, category: "Rent" });
  change(db, "correct", {
    amount: "17",
    number: 1,
    reason: "typo",
    name: "Rent",
    date,
  });
  assert.equal(analyze(db).expenses, 1700);
  assert.equal(alertsFor(db, summary(db)).length, 1);
  office(db, "shift", { name: "Till", amount: "133" });
  office(db, "close", { parent: 1, amount: "130" });
  assert.equal(db.office[2].expected, 13300);
  for (const [name, code] of [
    ["Till", "1"],
    ["Bank", "2"],
  ])
    office(db, "chart", { name, type: "Asset", code });
  office(db, "journal", { debit: 3, credit: 4, amount: "10", date });
  assert.deepEqual(
    [...journal(db)],
    [
      ["3", 1000],
      ["4", -1000],
    ],
  );
  office(db, "period", { through: date, note: "close" });
  const locked = copy(db);
  assert.throws(
    () => change(locked, "in", { name: "Late", amount: "1", date }),
    /locked/,
  );
  assert.throws(
    () => change(locked, "reverse", { number: 3, reason: "Test" }),
    /locked/,
  );
  assert.equal(summary(locked).cash, 13300);
});
test("a sale returns change, reports net profit and restores credit preferences and advances", () => {
  const db = create();
  change(db, "party", { ...customer, amount: 0 });
  change(db, "stock", item);
  office(db, "contact", {
    party: 0,
    blocked: "yes",
    favorite: "yes",
    number: "C1",
  });
  assert.throws(
    () =>
      change(structuredClone(db), "sale", {
        cart: { 0: 1 },
        party: 0,
        paid: "0",
      }),
    /blocked/,
  );
  change(db, "sale", {
    cart: { 0: 1 },
    party: 0,
    paid: "33",
    tender: "50",
    tax: true,
  });
  assert.equal(db.entries[0].tender, 5000);
  assert.equal(analyze(db).profit, 1800);
  assert.equal(
    findEntries(db, {
      query: "Alice",
      minimum: "32",
      maximum: "33",
      type: "Bill",
    }).length,
    1,
  );
  change(db, "balance", {
    id: 0,
    type: "Advance",
    amount: "5",
    wallet: "Bank",
    note: "Deposit",
  });
  const clone = copy(db);
  assert.equal(profileOf(clone, 0).blocked, "yes");
  assert.equal(summary(clone).payable, 500);
  assert.throws(() =>
    change(db, "archive", { kind: "parties", id: 0, archived: true }),
  );
});
test("claims, time and leave post to the staff record and cash book", () => {
  const db = create();
  change(db, "staff", { name: "Sara", role: "Clerk" });
  office(db, "punch", {
    employee: 0,
    date,
    start: "08:15",
    end: "17:15",
    break: "30",
  });
  office(db, "request", {
    employee: 0,
    from: "2024-01-01",
    through: "2024-01-03",
    note: "Trip",
  });
  office(db, "leave", { parent: 1, status: "Paid leave" });
  office(db, "claim", { employee: 0, date, category: "Fuel", amount: "10" });
  office(db, "approve", { parent: 3, decision: "Approve and reimburse" });
  assert.throws(() =>
    office(db, "approve", { parent: 3, decision: "Approve and reimburse" }),
  );
  const restored = copy(db);
  assert.equal(restored.staff[0].hours[date], 8.5);
  assert.equal(restored.staff[0].attendance["2024-01-03"], "Paid leave");
  assert.equal(summary(restored).cash, 14000);
});
test("bulk writes are atomic, CSV escapes formulae and encrypted backups require the passphrase", async () => {
  const db = create(),
    pass = "sample secure passphrase";
  assert.throws(
    () => change(db, "bulk", { kind: "party", rows: [customer, customer] }),
    /Duplicate/,
  );
  assert.equal(db.parties.length, 0);
  change(db, "bulk", { kind: "party", rows: [customer] });
  const rows = parseCSV(
    csv([
      ["Name", "Phone"],
      ['Abc " Ltd, Inc', "+1234567"],
    ]),
  );
  assert.equal(rows[0].name, 'Abc " Ltd, Inc');
  assert.equal(rows[0].phone, "'+1234567");
  const sealed = await seal(db, pass);
  assert.deepEqual(await openBackup(sealed, pass), db);
  await assert.rejects(openBackup(sealed, "wrong password"));
});
test("inclusive VAT stays inside price across discounted sales, refunds, attachments and restore", () => {
  const db = create();
  change(db, "stock", { ...item, amount: "110" });
  change(db, "sale", {
    cart: { 0: 2 },
    tax: true,
    taxIncluded: true,
    discount: "22",
  });
  assert.equal(db.entries[0].cash, 19800);
  assert.equal(db.entries[0].lines[0].tax, 1800);
  change(db, "attachment", {
    kind: "entries",
    id: 1,
    file: "data:image/png;base64,AAAA",
  });
  change(db, "return", { bill: 1, quantities: [1], note: "return" });
  const restored = copy(db);
  assert.equal(restored.receipts[1], db.receipts[1]);
  assert.equal(analyze(restored).sales, 9900);
  assert.equal(analyze(restored).tax, 900);
  assert.equal(analyze(restored).profit, 7800);
});
test("calendar time, business information, searches, goals, field collections and branches restore", () => {
  const db = create();
  change(db, "party", customer);
  change(db, "stock", item);
  office(db, "task", { name: "Delivery", type: "Event", date, clock: "08:30" });
  office(db, "done", { parent: 0 });
  office(db, "agent", {
    name: "Collector",
    branch: "Main",
    area: "West",
    amount: "200",
    date,
  });
  office(db, "collection", {
    parent: 2,
    party: 0,
    amount: "20",
    wallet: "Cash",
    reference: "Field-001",
  });
  office(db, "business", {
    year: "2024-07-01",
    email: "test@example.org",
    prefix: "INV",
    payment: "https://example.org/pay",
  });
  office(db, "delivery", {
    name: "Address",
    party: 0,
    reference: "001",
    status: "Dispatched",
    date,
  });
  office(db, "target", {
    name: "Saving",
    type: "Savings",
    from: date,
    through: date,
    amount: "15",
  });
  office(db, "saving", { parent: 6, amount: "10", date });
  office(db, "filter", { name: "Mine", type: "All", minimum: "0.10" });
  office(db, "product", {
    product: 0,
    name: "Primer",
    serial: "001",
    mrp: "40",
    note: "Paint",
  });
  office(db, "count", { product: 0, qty: "3", note: "damaged" });
  office(db, "follow", {
    party: 0,
    channel: "Phone",
    date,
    status: "Promised payment",
  });
  office(db, "reconcile", { wallet: "Cash", amount: "170", date });
  const saved = copy(db);
  assert.equal(saved.office.at(-1).expected, 17000);
  assert.equal(saved.office[0].clock, "08:30");
  assert.equal(dayKey(saved.office[0].time), date);
  assert.equal(saved.parties[0].promise, date);
  assert.equal(saved.stock[0].serial, "001");
  assert.equal(saved.stock[0].qty, 3);
  assert.deepEqual(saved.office, db.office);
});
test("EAN-13 prints all 95 modules and checks existing digits", async () => {
  const { ean13 } = await import("../public/js/barcode.js");
  const r = ean13("400638133393");
  assert.equal(r.code, "4006381333931");
  assert.equal(r.bits.length, 95);
  assert.throws(() => ean13("4006381333930"));
});

test("Branch dispatch reserves only the exact variant, then receipt or return settles it once, including after restore", () => {
  const db = create();
  change(db, "stock", item);
  change(db, "stock", { ...item, sku: "P02", size: "2 L" });
  office(db, "branch", { name: "North" });
  const move = { product: 0, qty: "3", from: "Main", to: "North" };
  office(db, "dispatch", move);
  assert.deepEqual([...warehouses(db, 0).values()], [1, 0]);
  assert.deepEqual([...warehouses(db, 1).values()], [4, 0]);
  assert.throws(() => office(structuredClone(db), "dispatch", move));
  assert.throws(() =>
    office(structuredClone(db), "dispatch", { ...move, to: "East" }),
  );
  assert.throws(() => change(structuredClone(db), "sale", { cart: { 0: 2 } }));
  const saved = copy(db);
  office(saved, "arrival", { parent: 1, status: "Received" });
  assert.deepEqual([...warehouses(saved, 0).values()], [1, 3]);
  assert.throws(() =>
    office(saved, "arrival", { parent: 1, status: "Returned to sender" }),
  );
  office(saved, "dispatch", { ...move, from: "North", to: "Main" });
  assert.deepEqual([...warehouses(saved, 0).values()], [1, 0]);
  office(saved, "arrival", { parent: 3, status: "Returned to sender" });
  assert.deepEqual([...warehouses(copy(saved), 0).values()], [1, 3]);
});
