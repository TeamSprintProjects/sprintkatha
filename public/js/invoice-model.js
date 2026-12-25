// A custom invoice is a standalone document. Only a sale posts to the
// ledger and moves stock. Always recompute totals from the original fields.
import { decimal, percent } from "./pricing.js";
import { extended, thousandths } from "./units.js";

export const styles = [
  "Electric blue",
  "Olive garden",
  "Industrial",
  "Bloom",
  "Press",
  "Ocean",
  "Desert",
  "Midnight",
  "Art deco",
  "Playful",
  "Vermilion",
  "Blueprint",
  "Burgundy",
  "Air mail",
  "Mint",
  "Retro",
  "Alpine",
  "Racing",
  "Porcelain",
  "Bauhaus",
  "Minimal",
];
const check = (ok, msg = "Check the invoice fields.") => {
  if (!ok) throw Error(msg);
};
function fields(value, allowed) {
  check(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => Object.hasOwn(allowed, k)),
  );
  const result = {};
  for (const [k, n] of Object.entries(allowed)) {
    const v = value[k] ?? "";
    check(
      typeof v === "string" &&
        v.length <= n &&
        !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(v),
    );
    if (v.trim()) result[k] = v.trim();
  }
  return result;
}
function validDate(s) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
export function styleNumber(n) {
  check(
    Number.isInteger(n) && n >= 1 && n <= styles.length,
    "Choose an invoice style.",
  );
  return n;
}
export function customTotals(d, preview = false) {
  const lines = d.rows.map((row) => {
    const qty = thousandths(row.qty) / 1000,
      price = decimal(row.rate);
    check(qty > 0, "Quantity must be positive.");
    const amount = extended(qty, price);
    check(amount <= 99999999999, "Check the invoice total.");
    return {
      item: [row.description, row.unit].filter(Boolean).join(" · "),
      qty,
      price,
      amount,
    };
  });
  const subtotal = lines.reduce((n, l) => n + l.amount, 0),
    discount = decimal(d.discount || "0");
  check(
    (discount < subtotal || (preview && !subtotal && !discount)) &&
      subtotal <= 99999999999,
    "Enter a positive total after discount.",
  );
  const tax = percent(subtotal - discount, decimal(d.taxRate || "0"));
  const total = subtotal - discount + tax,
    paid = decimal(d.paid || "0");
  check(total <= 99999999999, "Check the invoice total.");
  check(paid <= total, "Amount paid exceeds the invoice total.");
  return {
    lines,
    subtotal,
    discount,
    tax,
    total,
    paid,
    remaining: total - paid,
  };
}
export function invoiceDocument(data) {
  check(
    data &&
      Array.isArray(data.rows) &&
      data.rows.length >= 1 &&
      data.rows.length <= 50,
    "Add between 1 and 50 invoice lines.",
  );
  const { rows, ...values } = data;
  const d = fields(values, {
    number: 32,
    date: 10,
    due: 10,
    reference: 48,
    seller: 60,
    owner: 48,
    address: 100,
    phone: 24,
    email: 120,
    customer: 80,
    customerAddress: 120,
    customerEmail: 120,
    customerPhone: 24,
    method: 48,
    bank: 100,
    notes: 500,
    terms: 120,
    discount: 12,
    taxRate: 6,
    paid: 12,
  });
  check(
    d.seller && d.customer && d.number,
    "Enter the business, customer and invoice number.",
  );
  check(
    validDate(d.date) && (!d.due || (validDate(d.due) && d.due >= d.date)),
    "Check the invoice and due dates.",
  );
  for (const email of [d.email, d.customerEmail])
    check(
      !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      "Check the email address.",
    );
  d.rows = rows.map((row) => {
    const line = fields(row, { description: 100, unit: 24, qty: 13, rate: 12 });
    check(line.description, "Enter an item or service.");
    return line;
  });
  customTotals(d);
  return d;
}
const key = (s) => s.normalize("NFKC").toLowerCase();
function capacity(book) {
  check(
    book.documents.length <= 1000 &&
      new TextEncoder().encode(JSON.stringify(book)).length < 320000,
    "Custom invoice storage is full. Keep a backup of your business.",
  );
  return book;
}
export function restoreInvoices(value) {
  check(
    value && Array.isArray(value.documents) && value.documents.length <= 1000,
  );
  const numbers = new Set();
  const documents = value.documents.map((source) => {
    const d = invoiceDocument(source);
    check(
      !numbers.has(key(d.number)),
      "This invoice number is already in use.",
    );
    numbers.add(key(d.number));
    return d;
  });
  return capacity({ style: styleNumber(value.style), documents });
}
export function changeInvoice(db, action, data) {
  const book = db.invoiceBook || { style: 1, documents: [] };
  if (action === "invoiceStyle") {
    db.invoiceBook = { ...book, style: styleNumber(data.style) };
    return;
  }
  const d = invoiceDocument(data.document);
  check(
    !book.documents.some((x) => key(x.number) === key(d.number)),
    "This invoice number is already in use.",
  );
  db.invoiceBook = capacity({ ...book, documents: [...book.documents, d] });
}
