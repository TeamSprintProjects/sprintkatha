import { layouts } from "./invoice-layouts.js";
import { esc } from "./ui.js";
import { latest } from "./office.js";
import { dayKey } from "./ledger.js";
import { extended } from "./units.js";
import { productTitle } from "./units.js";
import { invoiceTotal } from "./books.js";
import { styleNumber } from "./invoice-model.js";

export const asset = (n) =>
  "/assets/invoice-" + String(styleNumber(n)).padStart(2, "0") + ".svg";
export const amount = (n) => (n / 100).toFixed(2);
export function sellerFields(db) {
  const biz = latest(db, "business") || {},
    profile = db.profile || {};
  return {
    seller: db.name,
    owner: db.owner,
    phone: profile.phone || "",
    address: profile.address || biz.location || "",
    email: biz.email || "",
    bank: biz.bank || "",
    notes: biz.terms || "",
  };
}
export function saleDocument(db, t, remaining, preview = false) {
  const biz = latest(db, "business") || {},
    client = db.parties[t.party] || {};
  const total = invoiceTotal(t),
    paid = t.cash + (t.funds || 0);
  const lines = (t.lines || []).map((l) => ({
    item: productTitle(l),
    qty: l.qty,
    price: l.price,
    amount: extended(l.qty, l.price) - (l.taxIncluded ? l.tax || 0 : 0),
  }));
  if (!lines.length)
    lines.push({
      item: t.description || t.note || "Sale",
      qty: 1,
      price: total,
      amount: total,
    });
  const tax = (t.lines || []).reduce((sum, l) => sum + (l.tax || 0), 0);
  const discount = (t.lines || []).reduce(
    (sum, l) => sum + (l.discount || 0),
    0,
  );
  const notes = [
    t.description,
    t.lines?.some((l) => l.taxIncluded) &&
      "Unit prices include tax. Line amounts exclude tax.",
    biz.registration && "Tax ID " + biz.registration,
    biz.terms,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    ...sellerFields(db),
    number: preview ? "DRAFT" : (biz.prefix || "#") + t.bill,
    date: dayKey(t.time),
    due: remaining ? t.due || t.nextDue || "" : "",
    customer: t.name,
    customerEmail: client.email,
    customerPhone: client.phone,
    customerAddress: client.address,
    reference: t.reference,
    method: [t.method, t.wallet].filter(Boolean).join(" · "),
    notes,
    lines,
    tax,
    discount,
    subtotal: total + discount - tax,
    total,
    paid,
    remaining,
    posted: !preview,
    draft: preview,
  };
}

let context;
function measure(text, size, bold) {
  context ??= document.createElement("canvas").getContext("2d");
  context.font =
    (bold ? "bold " : "") + size + "px Arial, LedgerArabic, sans-serif";
  return context.measureText(text).width;
}
function wrap(value, width) {
  const lines = [];
  let line = "";
  for (const word of value.split(/\s+/u)) {
    if (line && measure(line + " " + word, 9) > width) {
      lines.push(line);
      line = "";
    }
    if (measure(word, 9) > width) {
      for (const c of word) {
        if (measure(line + c, 9) > width) {
          lines.push(line);
          line = "";
        }
        line += c;
      }
    } else line += (line ? " " : "") + word;
  }
  if (line) lines.push(line);
  return lines;
}
function label(slot, value) {
  const [, x, y, size, color, width, align, bold] = slot;
  const str = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!str) return "";
  const actual = measure(str, size, bold);
  const font = Math.max(
    7,
    Math.min(size, (size * width) / Math.max(actual, 1)),
  );
  const fit =
    (actual * font) / size > width
      ? ' textLength="' + width + '" lengthAdjust="spacingAndGlyphs"'
      : "";
  const rtl = /^[^a-zA-Z\d]*[\u0590-\u08ff]/u.test(str);
  return (
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    font.toFixed(2) +
    '" font-weight="' +
    (bold ? 700 : 400) +
    '" fill="#' +
    color +
    '" direction="' +
    (rtl ? "rtl" : "ltr") +
    '" text-anchor="' +
    ["start", "middle", "end"][rtl ? 2 - align : align] +
    '"' +
    fit +
    ">" +
    esc(str) +
    "</text>"
  );
}
const cell = (x, y, size, w, color = "142342", bold = 0) => [
  "",
  x,
  y,
  size,
  color,
  w,
  0,
  bold,
];
const sheet = (body) =>
  '<svg class="invoice-page" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 595.276 866" width="100%" style="display:block;break-inside:avoid;direction:ltr;font-family:Arial,LedgerArabic,sans-serif;background:#fff">' +
  body +
  "</svg>";
export function invoicePages(d, style, db) {
  const layout = layouts[styleNumber(style) - 1];
  const data = { ...d };
  const has = (key) => layout.some(([k]) => k === key);
  const notes = [];
  if (!has("reference") && d.reference) notes.push("Ref " + d.reference);
  if (!has("terms") && d.terms) notes.push(d.terms);
  if (d.notes) notes.push(d.notes);
  data.notes = notes.join(" · ");
  if (!has("customerPhone"))
    data.customerEmail = [d.customerEmail, d.customerPhone]
      .filter(Boolean)
      .join(" · ");
  if (!has("email") && d.email)
    data.address = [d.address, d.email].filter(Boolean).join(" · ");
  data.due = d.due || "—";
  if (!data.address && data.seller) data.address = data.seller;
  const items = layout.filter(([k]) => k === "item");
  const rows = [];
  d.lines.forEach((line, i) => {
    const fragments = wrap(line.item, items[0][5] - 3);
    fragments.forEach((item, j) =>
      rows.push(
        j
          ? { item }
          : {
              item,
              "#": i + 1,
              qty: line.qty,
              price: amount(line.price),
              amount: amount(line.amount),
            },
      ),
    );
  });
  const totals = ["total", "subtotal", "tax", "discount"];
  const extra = [];
  const logo = db.profile?.logo;
  const main = [];
  for (const slot of layout) {
    const [key, x, y, , color, width] = slot;
    if (key === "logo" || key === "image") {
      if (/^data:image\/(?:png|webp|jpeg);base64,[\w+/]+=*$/.test(logo || "")) {
        const h = key === "image" ? 52 : 30;
        main.push(
          '<image href="' +
            esc(logo) +
            '" x="' +
            (x - width / 2) +
            '" y="' +
            (y - h / 2 - 4) +
            '" width="' +
            width +
            '" height="' +
            h +
            '" preserveAspectRatio="xMidYMid meet"/>',
        );
      } else
        main.push(
          label(
            slot,
            (d.seller || "SK")
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => [...w][0])
              .join("")
              .toUpperCase(),
          ),
        );
    } else if (
      !["item", "qty", "price", "amount", "#", ...totals].includes(key)
    ) {
      const value = data[key];
      if (!value) continue;
      if (measure(String(value), 7, slot[7]) > width && key !== "number") {
        const title =
          {
            notes: "Notes",
            seller: "From",
            customer: "Bill to",
            address: "Address",
            customerAddress: "Customer address",
            bank: "Account details",
            email: "Email",
            customerEmail: "Customer contact",
            terms: "Terms",
            reference: "Reference",
            method: "Payment method",
          }[key] || key;
        extra.push(...wrap(title + " · " + value, 365));
        main.push(label(slot, "See details"));
      } else main.push(label(slot, value));
    }
  }
  const count = Math.max(1, Math.ceil(rows.length / items.length));
  const pageCount = count + Math.ceil(extra.length / 27);
  function footer(index) {
    const balance = [
      db.profile?.currency || "PKR",
      "Total " + amount(d.total),
      (d.posted ? "Paid at sale " : "Paid ") + amount(d.paid),
      "Due " + amount(d.remaining),
      d.due && "By " + d.due,
    ]
      .filter(Boolean)
      .join("    ·    ");
    return (
      label(cell(12, 857, 10, 501, "182345", 1), balance) +
      label(cell(532, 857, 10, 57), " " + (index + 1) + " / " + pageCount)
    );
  }
  const result = [];
  for (let i = 0; i < count; i++) {
    let body =
      '<image class="invoice-art" href="' +
      asset(style) +
      '" width="595.276" height="841.89"/>' +
      main.join("");
    const counters = {};
    for (const slot of layout) {
      const k = slot[0];
      if (totals.includes(k))
        body += label(slot, i === count - 1 ? amount(d[k]) : "…");
      if (["item", "qty", "price", "amount", "#"].includes(k)) {
        const index = i * items.length + (counters[k] || 0);
        counters[k] = (counters[k] || 0) + 1;
        body += label(slot, rows[index]?.[k]);
      }
    }
    result.push(sheet(body + footer(i)));
  }
  for (let i = 0; i < extra.length; i += 27) {
    const body =
      label(
        cell(35, 63, 23, 525, "182345", 1),
        "Invoice " + d.number + " · Details",
      ) +
      label(cell(35, 96, 13, 525), d.seller + " · " + d.customer) +
      extra
        .slice(i, i + 27)
        .map((s, j) => label(cell(35, 140 + j * 25, 12, 520), s))
        .join("");
    result.push(sheet(body + footer(result.length)));
  }
  return result.join("");
}

// The standalone HTML copy embeds the same public vector art as the preview.
// Only a bundled, numbered template can be read. No customer data leaves the app.
export async function embedArt(sheet) {
  const images = Array.from(sheet.querySelectorAll(".invoice-art"));
  if (!images.length) throw Error("Choose an invoice style.");
  const url = images[0].getAttribute("href");
  if (!/^\/assets\/invoice-(0[1-9]|1\d|2[01])\.svg$/.test(url))
    throw Error("Choose an invoice style.");
  const response = await fetch(url, { credentials: "omit" });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("image/svg+xml")
  )
    throw Error("Could not load the invoice style. Try again.");
  const data = await response.blob();
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () =>
      reject(Error("Could not load the invoice style. Try again."));
    reader.readAsDataURL(data);
  });
  const probe = new Image();
  probe.src = src;
  await probe.decode();
  for (const image of images) image.setAttribute("href", src);
}
