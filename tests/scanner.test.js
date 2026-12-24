import test from "node:test";
import assert from "node:assert/strict";
import {
  extract,
  contactsFromText,
  acceptsScan,
  stockIndex,
} from "../public/js/extract.js";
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

test("noise and incomplete results cannot dismiss the camera into a wrong form", () => {
  assert.equal(extract("aee NN !!!"), null);
  assert.equal(extract("Arbitrary words here\nMore words"), null);
  assert.equal(extract("hello", "QRCode"), null);
  const phone = extract("03001234567", "QRCode");
  assert.equal(phone.phone, "+923001234567");
  assert.equal(acceptsScan(phone, "stock"), false);
  const code = extract("03001234567", "Code128");
  assert.equal(code.kind, "stock");
  assert.equal(acceptsScan(code, "contact"), false);
  assert.equal(acceptsScan(code, "receipt", "out"), false);
  assert.equal(acceptsScan(extract("Total 150"), "stock", "bill"), false);
  const items = extract("Invoice\nTea 2 x 10");
  assert.equal(acceptsScan(items, "stock"), true);
  assert.equal(acceptsScan(items, "receipt", "in"), false);
  assert.equal(acceptsScan(extract("Invoice"), "auto"), false);
  assert.equal(acceptsScan(extract("tel:invalid"), "auto"), false);
});

test("card layout, ID spaces, Unicode dashes and formatted mobile numbers", () => {
  const text =
    "PAKISTAN\nName: \nAmna Khan\nFather Name\nOther Name\nCNIC ۳۵۲۰۱ – ۰۳۰۰۱۲۳ – ۴\nMobile +92 (300) 123-4567";
  const card = extract(text);
  assert.equal(card.name, "Amna Khan");
  assert.equal(card.cnic, "35201-0300123-4");
  assert.equal(card.phone, "+923001234567");
  assert.equal(extract("CNIC 35201-0300123-4").phone, "");
  assert.equal(extract("3520103001234", "qr_code", "contact").kind, "cnic");
  const printed = extract("Amna Khan\n+92 (300) 123-4567\namna@example.org");
  assert.equal(printed.name, "Amna Khan");
  assert.equal(printed.phone, "+923001234567");
});

test("select the total over cash tendered, change, balance and tax", () => {
  const data = extract(
    "Market Store\nInvoice 276\nQty Item Rate Amount\n2 Soap 200 400\nMilk 2 x 150\nSubtotal 700\nGST 25\nGrand Total PKR: 725.00\nAmount Paid 1000\nChange 275\nBalance due 0",
  );
  assert.equal(data.amount, "725.00");
  assert.deepEqual(
    data.items.map((i) => [i.name, i.qty, i.amount]),
    [
      ["Soap", "2", "200"],
      ["Milk", "2", "150"],
    ],
  );
  assert.equal(extract("TOTAL Rs. 1,50,000.00").amount, "150000.00");
  assert.equal(extract("Total: 1,50")?.amount || "", "");
  assert.equal(extract("Grand total 1 500")?.amount || "", "");
  assert.equal(extract("Total Rs. 1,500,000").amount, "1500000");
  assert.equal(extract("TOTAL 55\nCash 100\nChange 45").name, "");
});

test("product labels and equivalent UPC/EAN codes match the correct inventory item", () => {
  const label = extract(
    "Product: Basmati Rice\nSKU: AB-2034\nPrice: Rs. 570.00\nQty: 4",
  );
  assert.deepEqual(label, {
    kind: "stock",
    name: "Basmati Rice",
    barcode: "AB-2034",
    amount: "570.00",
    qty: "4",
  });
  const products = [
    { name: "Tea", barcode: "036000291452" },
    { name: "Milk", barcode: "ABC" },
  ];
  assert.equal(stockIndex(products, { barcode: "0036000291452" }), 0);
  assert.equal(stockIndex(products, { barcode: "ABC", name: "Tea" }), 1);
  assert.equal(stockIndex(products, { barcode: "UNKNOWN", name: "Tea" }), -1);
  assert.equal(stockIndex(products, { name: "tea" }), 0);
  products.push({ name: "Lemon", barcode: "0036000291452" });
  assert.equal(stockIndex(products, { barcode: "0036000291452" }), 2);
});
