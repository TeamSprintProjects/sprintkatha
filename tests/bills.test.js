import test from "node:test";
import assert from "node:assert/strict";
import { billRow, matchesBill, receipt } from "../public/js/bills.js";

const sale = {
  name: "Ali & Sons",
  time: Date.UTC(2026, 3, 23),
  bill: 123,
  note: "Bill #123",
  method: "Split",
  cash: 3500,
  delta: 9000,
  lines: [{ name: "Tea <large>", price: 6250, qty: 2 }],
};

test("Bill search matches identifiers, customers and sold items", () => {
  for (const term of ["#123", "123", "ALI & sons", " tea "])
    assert.equal(matchesBill(sale, term, "Split", false), true);
  assert.equal(matchesBill(sale, "other", "All", false), false);
  assert.equal(matchesBill(sale, "", "Cash", false), false);
  assert.equal(matchesBill(sale, "", "Split", true), false);
  assert.equal(matchesBill(sale, "", "Reversed", true), true);
  assert.equal(matchesBill(sale, "", "All", true), true);
});

test("Receipt uses historical quantities and prices and escapes displayed text", () => {
  const markup = receipt(sale, "Bakery <1>", 37, false, (n) => `[${n}]`);
  assert.match(markup, /Bakery &#60;1&#62;/);
  assert.match(markup, /Ali &#38; Sons/);
  assert.match(markup, /Tea &#60;large&#62;/);
  assert.match(markup, /2 × \[6250\]/);
  assert.match(markup, /Bill total.*\[12500\]/);
  assert.match(markup, /Paid at sale.*\[3500\]/);
  assert.match(markup, /Added to khata.*\[9000\]/);
  assert.match(markup, /Entry #37/);
});

test("Bill rows and receipts mask all money and handle non-itemized demo bills", () => {
  const hide = () => "••••••";
  const markup =
    billRow(sale, 4, true, hide) + receipt(sale, "A", 5, true, hide);
  assert.match(markup, /data-action="entry:4"/);
  assert.match(markup, /Reversed/);
  assert.doesNotMatch(markup, /6250|12500|3500|9000/);
  assert.doesNotMatch(
    receipt({ ...sale, lines: undefined }, "Test", 1, false, hide),
    /receipt-items/,
  );
});
