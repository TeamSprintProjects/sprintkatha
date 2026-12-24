import test from "node:test";
import assert from "node:assert/strict";
import { catalog, businessTypes } from "../public/js/catalog.js";
import { scanDestinations } from "../public/js/scan-review.js";
import {
  extract,
  readingScore,
  checkReading,
  itemsMatchTotal,
} from "../public/js/extract.js";

test("every setup type has distinct suggestions within the ledger's name limit", () => {
  for (const type of businessTypes) {
    const items = catalog[type];
    assert.ok(items.length >= 6);
    assert.equal(items.length, new Set(items).size);
    assert.ok(items.every((name) => name.trim() && name.length <= 48));
  }
  assert.ok(catalog.Painting.includes("Gypsum (Jips)"));
  assert.ok(catalog.Painting.includes("Emulsion paint"));
  assert.ok(catalog["Grocery store"].includes("Basmati rice"));
});

test("CNIC with bilingual labels, blank lines and a separate address", () => {
  const data = extract(
    "PAKISTAN National Identity Card\nName نام\n\nAmna Khan\nFather Name\nOther Person\n35201-1234567-8\nPresent Address\nStreet 5, Karachi",
  );
  assert.equal(data.name, "Amna Khan");
  assert.equal(data.address, "Street 5, Karachi");
  assert.equal(data.cnic, "35201-1234567-8");
  assert.deepEqual(scanDestinations(data, "auto", "auto"), [
    "customer",
    "supplier",
  ]);
  assert.deepEqual(scanDestinations(data, "supplier", "contact"), ["supplier"]);
  assert.equal(extract("Present Address: Park Road, Lahore").name, "");
});

test("a low-confidence name prompts another pass despite a strong overall score", () => {
  const data = extract("Name: Arnna Khan\nCNIC: 35201-1234567-8");
  const reading = {
    confidence: 92,
    lines: [{ text: "Arnna Khan", confidence: 86 }],
  };
  const corrected = { ...data, name: "Amna Khan" };
  const second = {
    confidence: 95,
    lines: [{ text: "Amna Khan", confidence: 92 }],
  };
  assert.equal(checkReading(data, reading), true);
  assert.equal(checkReading(corrected, second), false);
  assert.ok(readingScore(corrected, second) > readingScore(data, reading));
});

test("a dropped line triggers a second read and the matching bill wins", () => {
  const raw =
    "City Paints\nItem Qty Price Amount\nPrimer 2 35C 700\nRoller 3 100 300\n*** Grand Total\nRs. 1,000.00\nAmount paid 1500";
  const partial = extract(raw),
    full = extract(raw.replace("35C", "350"));
  const first = { confidence: 96, lines: [], text: raw };
  const other = { confidence: 88, lines: [], text: raw };
  assert.equal(itemsMatchTotal(partial), false);
  assert.equal(checkReading(partial, first), true);
  assert.equal(itemsMatchTotal(full), true);
  assert.ok(readingScore(full, other) > readingScore(partial, first));
  assert.equal(full.amount, "1000.00");
  assert.deepEqual(scanDestinations(full, "auto", "auto"), [
    "out",
    "in",
    "stock",
  ]);
  assert.deepEqual(scanDestinations(full, "out", "receipt"), ["out"]);
  assert.deepEqual(scanDestinations(full, "auto", "stock"), ["stock"]);
  assert.deepEqual(
    scanDestinations(extract("Bill total 100"), "auto", "auto"),
    ["out", "in"],
  );
  const lines = extract("Invoice\n2 x Primer 350 700");
  assert.equal(lines.items[0].name, "Primer");
  assert.deepEqual(scanDestinations(lines, "auto", "auto"), ["stock"]);
});

test("Urdu and Pakistani Pashto cover scanner guidance, review, consent and stock suggestions", async () => {
  const { changeLanguage, tr } = await import("../public/js/language.js");
  try {
    for (const locale of ["ur", "ps"]) {
      changeLanguage(locale);
      for (const key of [
        "Allow camera access, or choose a photo.",
        "Reading text on this device…",
        "Unclear scan. Rotate the photo, correct the text or try again.",
        "Check or correct scanned text",
        "Include CNIC with permission",
        "Confirm where to fill these details. You can edit before saving.",
        "CNIC detected",
        "Contact detected",
        "Bill detected",
        "Product detected",
        "Scan again",
        ...businessTypes,
        ...Object.values(catalog).flat(),
      ])
        assert.match(tr(key), /\p{Script=Arabic}/u, key);
    }
  } finally {
    changeLanguage("en");
  }
});
