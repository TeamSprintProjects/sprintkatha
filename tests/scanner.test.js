import test from "node:test";
import assert from "node:assert/strict";
import { extract, contactsFromText } from "../public/js/extract.js";
test("cards and contacts recognize names, addresses and Pakistani phones", () => {
  const c =
    "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Test Person\r\nTEL;TYPE=CELL:0300-1234567\r\nADR:;;Test Street;Mardan;;;\r\nEND:VCARD";
  assert.deepEqual(extract(c, "QRCode"), {
    kind: "contact",
    name: "Test Person",
    phone: "+923001234567",
    email: "",
    address: "Test Street, Mardan",
  });
  assert.equal(contactsFromText(c + "\n" + c).length, 2);
  const list = contactsFromText(
    'Name,Phone,Email\n"Customer, Sample",03001234567,test@example.org',
  );
  assert.equal(list[0].name, "Customer, Sample");
  assert.equal(list[0].phone, "+923001234567");
  assert.equal(extract("MECARD:N:Ali;TEL:03001234567;;").name, "Ali");
});
test("printed ID values are candidate fields, not a card image", () => {
  const doc = extract(
    "PAKISTAN National Identity Card\nName\nExample Name\nFather Name\nOther Person\nIdentity Number\n12345-1234567-8",
  );
  assert.equal(doc.kind, "cnic");
  assert.equal(doc.name, "Example Name");
  assert.equal(doc.cnic, "12345-1234567-8");
  assert.equal(doc.phone, "");
  assert.equal(extract("1234512345678", "EAN-13").kind, "stock");
});
test("receipts distinguish totals, quantities and unit prices", () => {
  const data = extract(
    "Sample Store\nTea 2 x 250.00\nRice 3 300 900\nSubtotal 1400\nGrand Total Rs. 1,400.00",
  );
  assert.equal(data.amount, "1400.00");
  assert.deepEqual(
    data.items.map((i) => [i.name, i.qty, i.amount]),
    [
      ["Tea", "2", "250.00"],
      ["Rice", "3", "300"],
    ],
  );
  assert.equal(extract("کل رقم ۵۵۰").amount, "550");
  assert.equal(
    extract('{"type":"cash","amount":500,"description":"Shop"}').amount,
    "500",
  );
});
test("scanned destinations are never opened", () => {
  assert.equal(extract("https://example.com/", "QRCode"), null);
  assert.equal(extract("javascript:alert(1)", "QRCode"), null);
  assert.equal(
    extract('{"name":"Soap","price":25,"sku":"abc-1","action":"in"}').kind,
    "stock",
  );
});
