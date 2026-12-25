import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { change, restore } from "../public/js/commands.js";
import { newBusiness, summary } from "../public/js/ledger.js";
import {
  invoiceDocument,
  customTotals,
  styles,
} from "../public/js/invoice-model.js";
import { saleDocument, asset } from "../public/js/invoice-render.js";
import { layouts } from "../public/js/invoice-layouts.js";

const sample = {
  number: "C-0001",
  date: "2026-01-01",
  seller: "North",
  customer: "Example customer",
  rows: [
    { description: "Inspection", qty: "2.5", rate: "100.01" },
    { description: "Paint", qty: "1", rate: "50" },
  ],
  taxRate: "10",
  discount: "10",
  paid: "100",
};
test("Custom invoices round once per line, apply tax after discount and never post to stock or cash", () => {
  const db = newBusiness("North", "Owner", 2500);
  const before = summary(db);
  change(db, "invoiceStyle", { style: 21 });
  change(db, "invoice", { document: sample });
  const d = db.invoiceBook.documents[0];
  const totals = customTotals(d);
  assert.deepEqual(
    [
      totals.subtotal,
      totals.discount,
      totals.tax,
      totals.total,
      totals.remaining,
    ],
    [30003, 1000, 2900, 31903, 21903],
  );
  assert.deepEqual(summary(db), before);
  assert.equal(db.entries.length + db.stock.length, 0);
  change(db, "profile", {
    name: "North",
    owner: "Owner",
    profile: { currency: "PKR" },
  });
  assert.throws(
    () =>
      change(db, "profile", {
        name: "North",
        owner: "Owner",
        profile: { currency: "USD" },
      }),
    /currency/,
  );
  const file = { version: 1, currency: "PKR", unit: "paisa", business: db };
  assert.deepEqual(restore(file, "Restored").invoiceBook, db.invoiceBook);
  assert.throws(
    () => change(db, "invoice", { document: { ...sample, number: "c-0001" } }),
    /already/,
  );
  assert.equal(db.invoiceBook.documents.length, 1);
  assert.throws(() =>
    restore(
      {
        ...file,
        business: { ...db, invoiceBook: { style: 22, documents: [] } },
      },
      "Restored",
    ),
  );
  assert.throws(() =>
    restore(
      {
        ...file,
        business: { ...db, invoiceBook: { style: 2, documents: [d, d] } },
      },
      "Restored",
    ),
  );
});
test("Invalid invoice payloads and client-supplied totals are rejected", () => {
  for (const patch of [
    { number: " " },
    { date: "2026-02-30" },
    { due: "2025-12-31" },
    { discount: "311" },
    { taxRate: "100.1" },
    { paid: "400" },
    { paid: "-1" },
    { total: 1 },
    { customerEmail: "?" },
    { rows: [] },
    { rows: Array(51).fill(sample.rows[0]) },
    { rows: [{ ...sample.rows[0], qty: "1.2345" }] },
    { rows: [{ ...sample.rows[0], amount: 0 }] },
    { rows: [{ ...sample.rows[0], rate: "1e2" }] },
  ])
    assert.throws(() => invoiceDocument({ ...sample, ...patch }));
  for (const style of [0, "1", 1.5, 22, null])
    assert.throws(() =>
      change(newBusiness("a", "b"), "invoiceStyle", { style }),
    );
});
test("Stock bill display reconciles included and excluded taxes, discounts and split receipts", () => {
  for (const taxIncluded of [false, true]) {
    const db = newBusiness("North", "Owner");
    change(db, "stock", {
      name: "Paint",
      unit: "Litre",
      qty: "20",
      amount: "120",
      tax: "15",
    });
    change(db, "party", { name: "Client", supplier: false, amount: "0" });
    change(db, "sale", {
      cart: { 0: "1.5" },
      party: 0,
      paid: "90",
      digital: "20",
      wallet: "Bank",
      tax: true,
      taxIncluded,
      discount: "10",
    });
    const entry = db.entries[0];
    const d = saleDocument(db, entry, entry.delta);
    assert.equal(d.subtotal, d.lines[0].amount);
    assert.equal(d.total, d.subtotal - d.discount + d.tax);
    assert.equal(d.paid, 9000);
    assert.equal(d.paid + d.remaining, d.total);
    assert.equal(d.customer, "Client");
  }
});
test("All 21 designs have matching fields and self-contained vector artwork", () => {
  assert.equal(styles.length, 21);
  assert.equal(layouts.length, styles.length);
  for (const [i, layout] of layouts.entries()) {
    const count = (k) => layout.filter((s) => s[0] === k).length;
    assert.ok(count("item") >= 3);
    for (const key of ["qty", "price", "amount"])
      assert.equal(count(key), count("item"));
    assert.ok(count("seller") >= 1);
    for (const key of [
      "number",
      "date",
      "due",
      "customer",
      "tax",
      "discount",
      "total",
      "subtotal",
    ])
      assert.equal(count(key), 1);
    const svg = readFileSync("public" + asset(i + 1), "utf8");
    assert.doesNotMatch(
      svg,
      /<script|<foreignObject|href="(?!#|data:image\/)|\[Customer Name\]/i,
    );
  }
});
