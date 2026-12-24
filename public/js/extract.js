// Scan results are untrusted input. Return only candidate form values, never
// commands, external destinations or the source image.
const clean = (s, max = 48) =>
  typeof s === "string"
    ? s
        .replace(/[\x00-\x1f]/g, " ")
        .trim()
        .slice(0, max)
    : "";
const digits = (s) =>
  s.replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) & 15));
function phone(s) {
  const n = clean(s, 30).replace(/[^0-9+]/g, "");
  if (/^03\d{9}$/.test(n)) return "+92" + n.slice(1);
  if (/^923\d{9}$/.test(n)) return "+" + n;
  return /^\+?\d{7,12}$/.test(n) ? n : "";
}
function number(value) {
  const s = String(value ?? "")
    .replace(/,/g, "")
    .replace(/^(?:rs\.?|pkr|usd|aed|sar|gbp|eur|[$£€])\s*/i, "")
    .trim();
  return /^\d{1,9}(?:\.\d{1,2})?$/.test(s) ? s : "";
}
const sku = (value) =>
  /^[\w./-]{1,48}$/.test(value ?? "") ? String(value) : "";
function person(obj) {
  return {
    kind: "contact",
    name: clean(obj.name || obj.fullName),
    phone: phone(obj.phone || obj.tel || obj.mobile),
    email: clean(obj.email, 120),
    address: clean(obj.address, 160),
  };
}
function card(s) {
  const v = s
    .replace(/\r?\n[ \t]/g, "")
    .replace(/^MECARD:/i, "")
    .replace(/;(?=(?:N|FN|TEL|EMAIL|ADR|ORG):)/gi, "\n");
  function get(key) {
    return (
      v.match(new RegExp("^" + key + "(?:;[^:\\n]*)?:(.+)", "im"))?.[1] || ""
    )
      .trim()
      .replace(/;+$|^tel:/gi, "")
      .replace(/\\([,;])/g, "$1");
  }
  return person({
    name:
      get("FN") ||
      get("N").split(/[;,]/).reverse().join(" ").trim() ||
      get("ORG"),
    phone: get("TEL"),
    email: get("EMAIL"),
    address: get("ADR").split(";").filter(Boolean).join(", "),
  });
}
export function contactsFromText(raw) {
  const s = raw.replace(/^\uFEFF/, "");
  const cards = s.match(/BEGIN:VCARD[\s\S]*?END:VCARD/gi);
  if (cards)
    return cards
      .slice(0, 5000)
      .map(card)
      .filter((p) => p.name || p.phone);
  const rows = s.split(/\r?\n/).filter(Boolean).slice(0, 5001);
  const cells = (line) =>
    Array.from((line + ",").matchAll(/(?:"((?:[^"]|"")*)"|([^,]*)),/g), (m) =>
      (m[1] ?? m[2]).replaceAll('""', '"').trim(),
    );
  const headers = cells(rows.shift() || "").map((x) => x.toLowerCase());
  return rows
    .map((line) => {
      const fields = cells(line);
      const get = (re) => fields[headers.findIndex((x) => re.test(x))] || "";
      return person({
        name:
          get(/^(?:full )?name$/) ||
          [get(/^first name|given name/), get(/^last name|family name/)]
            .join(" ")
            .trim(),
        phone: get(/^(?:phone|mobile|tel|phone number|phone \d+ - value)$/),
        email: get(/^(?:e-?mail|e-?mail \d+ - value)$/),
        address: get(/^address$/),
      });
    })
    .filter((p) => p.name || p.phone);
}
function product(o) {
  return {
    kind: "stock",
    name: clean(o.name || o.product || o.item),
    barcode: sku(o.barcode ?? o.sku ?? o.code),
    qty: /^[1-9]\d{0,4}$/.test(o.qty ?? o.quantity)
      ? String(o.qty ?? o.quantity)
      : "1",
    amount: number(o.price ?? o.unitPrice ?? o.amount),
  };
}
function receiptLines(lines) {
  const result = [];
  for (const line of lines) {
    if (
      /^(?:sub.?total|total|grand|tax|amount|cash|balance|paid|change|discount|invoice|date|phone|tel|gst|receipt|bill|qty|item\s+qty)\b/i.test(
        line,
      )
    )
      continue;
    const m =
      line.match(
        /^(.{2,48}?)\s+(\d{1,5})\s*(?:[x×@*]\s*|\s+)(?:rs\.?\s*)?([\d,.]+)(?:\s+[\d,.]+)?$/i,
      ) ||
      line
        .match(/^(\d{1,5})\s*[x×*]\s*(.+?)\s+([\d,.]+)$/i)
        ?.map((s, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : s));
    if (m && number(m[3]) && /[\p{L}]/u.test(m[1]))
      result.push(product({ name: m[1], qty: m[2], price: m[3] }));
    else if (lines.some((l) => /total|receipt|invoice|کل رقم/i.test(l))) {
      const simple = line.match(
        /^([\p{L}][\p{L} .()/-]{1,45})\s+(?:rs\.?\s*)?([\d,.]+)$/iu,
      );
      if (simple && number(simple[2]))
        result.push(product({ name: simple[1], qty: 1, price: simple[2] }));
    }
  }
  return result.slice(0, 50);
}
export function extract(raw, format = "text") {
  if (typeof raw !== "string" || raw.length > 30000) return null;
  const s = digits(raw.trim());
  if (!s) return null;
  if (/^BEGIN:VCARD|^MECARD:/i.test(s)) return card(s);
  if (/^tel:/i.test(s)) return person({ phone: s.slice(4) });
  if (/^https?:\/\//i.test(s)) return null;
  if (s.startsWith("{")) {
    let o;
    try {
      o = JSON.parse(s);
    } catch {
      return null;
    }
    if (
      Array.isArray(o.items) ||
      o.total != null ||
      o.type === "cash" ||
      o.type === "bill" ||
      o.type === "receipt"
    ) {
      return {
        kind: "receipt",
        name: clean(o.store || o.merchant || o.name || o.description),
        amount: number(o.total ?? o.amount),
        items: Array.isArray(o.items)
          ? o.items
              .filter((i) => i && typeof i === "object")
              .slice(0, 50)
              .map(product)
          : [],
      };
    }
    if (
      o.barcode ||
      o.product ||
      o.sku ||
      o.price != null ||
      o.type === "stock"
    )
      return product(o);
    if (/^\d{5}-?\d{7}-?\d$/.test(o.cnic))
      return { ...person(o), kind: "cnic", cnic: String(o.cnic) };
    if (o.phone || o.name || o.fullName) return person(o);
    return null;
  }
  if (/^[- \d]{14,24}$/.test(s) && s.replace(/\D/g, "").length >= 15)
    return null;
  if (format !== "text" && sku(s) && !/^\d{5}-\d{7}-\d$/.test(s))
    return product({ barcode: s });
  const lines = s
    .split(/[\r\n]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 400);
  const cnic = s.match(/\b(\d{5})[ -]?(\d{7})[ -]?(\d)\b/);
  const identity =
    cnic &&
    (/\b(?:cnic|pakistan|identity|nadra|شناختی)\b/i.test(s) ||
      cnic[0].includes("-"));
  const total = lines
    .map((line) =>
      line.match(
        /^(?:grand\s*total|net\s*(?:total|amount|payable)|total(?:\s+(?:amount|due|payable))?|amount\s*(?:due|paid|payable)|balance\s*due|کل رقم|میزان)\s*[:=\-]?\s*(?:(?:rs\.?|pkr|usd|aed|sar|eur|gbp|[$£€])\s*)?([\d,.]+)/i,
      ),
    )
    .filter(Boolean);
  const tel =
    s.match(/(?:\+?92[ -]?|0)3\d{2}[ -]?\d{3}[ -]?\d{4}\b/)?.[0] ||
    s.match(
      /(?:tel|cell|mob(?:ile)?|phone|whatsapp)\s*[:.]?\s*(\+?[\d ()-]{7,20})/i,
    )?.[1];
  const email = s.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  const address = s.match(/^(?:address|addr|پتہ)\s*:?\s*(.+)$/im)?.[1];
  const label = s.match(/^(?:full name|name|نام)\s*:?\s*([^\n\r]+)/im)?.[1];
  const first = lines.find(
    (l) =>
      /[\p{L}]/u.test(l) &&
      !/@|^(?:tel|mob|phone|email|address|invoice|receipt|total|cnic|identity|pakistan|islamic|national|father|date|gender|country|www\.)/i.test(
        l,
      ),
  );
  if (identity) {
    return {
      ...person({ name: label || first, phone: tel, email, address }),
      kind: "cnic",
      cnic: cnic.slice(1).join("-"),
    };
  }
  const items = receiptLines(lines);
  if (
    total.length ||
    items.length ||
    /\b(?:invoice|receipt|cash memo)\b/i.test(s)
  ) {
    return {
      kind: "receipt",
      name: clean(first),
      amount: number(total.at(-1)?.[1]),
      items,
    };
  }
  if (tel || email || label || address)
    return person({ name: label || first, phone: tel, email, address });
  const price = s.match(
    /(?:price|mrp|rs\.?|pkr)\s*[:=]?\s*(?:(?:rs\.?|pkr)\s*)?([\d,.]+)/i,
  )?.[1];
  const barcode =
    s.match(/(?:sku|barcode|item code)\s*[:=]?\s*([\w./-]+)/i)?.[1] ||
    s.match(/^\d{8,14}$/m)?.[0];
  if (price || barcode)
    return product({
      name: first?.replace(/^(?:product|item)\s*:\s*/i, ""),
      price,
      barcode,
      qty: s.match(/(?:qty|quantity)\s*[:=]?\s*(\d+)/i)?.[1],
    });
  if (format === "text" && first && !/(?:\d[ -]*){14}/.test(s))
    return person({ name: first });
  return null;
}
