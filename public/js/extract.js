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
    .replace(/^(?:rs\.?|pkr|usd|aed|sar|gbp|eur|[$£€])\s*/i, "")
    .trim();
  const amount = s.replace(/,/g, "");
  if (
    s.includes(",") &&
    !/^\d{1,3}(?:(?:,\d{2})+|(?:,\d{3})*),\d{3}(?:\.\d{1,2})?$/.test(s)
  )
    return "";
  return /^\d{1,9}(?:\.\d{1,2})?$/.test(amount) ? amount : "";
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
  const bill = lines.some((l) =>
    /total|receipt|invoice|کل رقم|میزان|amount (?:due|payable)/i.test(l),
  );
  for (const line of lines) {
    if (
      /^(?:sub.?total|total|grand|net|tax|amount|cash|balance|paid|change|discount|invoice|date|phone|tel|mobile|cell|whatsapp|gst|vat|receipt|bill|qty|item\s+qty|sku|price|mrp|barcode|rs|pkr|cnic|name|identity|customer|taxes|payment|round|service charge|delivery|tip)\b/i.test(
        line,
      )
    )
      continue;
    const m =
      line
        .match(
          /^(\d{1,5})\s*[x×*]\s*([\p{L}].{1,47}?)\s+([\d,.]+)\s+[\d,.]+$/iu,
        )
        ?.map((v, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : v)) ||
      line
        .match(/^(\d{1,5})\s+([\p{L}].{1,47}?)\s+([\d,.]+)\s+[\d,.]+$/u)
        ?.map((v, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : v)) ||
      line.match(
        /^(.{2,48}?)\s+(\d{1,5})\s*(?:[x×@*]\s*|\s+)(?:rs\.?\s*)?([\d,.]+)(?:\s+[\d,.]+)?$/i,
      ) ||
      line
        .match(/^(\d{1,5})\s*[x×*]\s*(.+?)\s+([\d,.]+)$/i)
        ?.map((s, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : s));
    if (
      /^(?:کل رقم|میزان|[*#|])|(?:\+?92[ -]?|0)3\d{2}[ -]?\d{3}[ -]?\d{4}\b/.test(
        line,
      )
    )
      continue;
    if (m && Number(m[2]) && number(m[3]) && /[\p{L}]/u.test(m[1]))
      result.push(product({ name: m[1], qty: m[2], price: m[3] }));
    else if (bill) {
      const simple = line.match(
        /^([\p{L}][\p{L} .()/-]{1,45})\s+(?:rs\.?\s*)?([\d,.]+)$/iu,
      );
      if (simple && number(simple[2]))
        result.push(product({ name: simple[1], qty: 1, price: simple[2] }));
    }
  }
  return result.slice(0, 50);
}
// Rank explicit invoice totals above tender, which may include change.
function totalAmount(lines) {
  let best = "",
    rank = 0;
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/^[*#| \t]+|[*|]+$/g, "").trim();
    // Narrow receipts sometimes place the amount below the total label.
    if (
      /(?:total|due|amount|payable|paid|کل رقم|میزان)[\s:=-]*(?:rs\.?|pkr)?[\s:=-]*$/i.test(
        line,
      ) &&
      /^(?:(?:rs\.?|pkr)\s*)?[\d,.]+(?:\/-)?$/i.test(lines[i + 1] || "")
    )
      line += " " + lines[i + 1];
    const match = line.match(
      /^(grand\s*total|bill\s*total|net\s*(?:total|amount|payable)|total(?:\s+(?:amount|due|payable))?|amount\s*(?:due|paid|payable)|balance\s*due|کل رقم|میزان)[\s:=.-]*(?:(?:rs\.?|pkr|usd|aed|sar|eur|gbp|[$£€])[\s:=-]*)?([\d,.]+)(?!\s+\d)(?=\s|\/-?$|$)/i,
    );
    if (!match) continue;
    const priority = /^(?:grand|bill|net|کل رقم|میزان)/i.test(match[1])
      ? 3
      : /^(?:amount\s*paid|balance)/i.test(match[1])
        ? 1
        : 2;
    const amount = number(match[2]);
    if (amount && priority >= rank) {
      best = amount;
      rank = priority;
    }
  }
  return best;
}
export function extract(raw, format = "text", mode = "auto") {
  if (typeof raw !== "string" || raw.length > 30000) return null;
  const s = digits(raw.trim()).replace(/[‐‑‒–—−]/g, "-");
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
  const isQR = /qr/i.test(format) || format === "code";
  if (
    (isQR || format === "text") &&
    mode !== "stock" &&
    /^(?:\+?92|0)3\d{9}$/.test(s)
  )
    return person({ phone: s });
  if (
    format !== "text" &&
    sku(s) &&
    !/^\d{5}-\d{7}-\d$/.test(s) &&
    !(mode === "contact" && isQR && /^\d{13}$/.test(s)) &&
    (!isQR || mode === "stock" || /\d/.test(s))
  )
    return product({ barcode: s });
  const lines = s
    .split(/[\r\n]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 400);
  const cnic = s.match(/\b(\d{5})[ \t-]*(\d{7})[ \t-]*(\d)\b/);
  const identity =
    cnic &&
    (/\b(?:cnic|pakistan|identity|nadra)\b|شناختی/i.test(s) ||
      cnic[0].includes("-") ||
      mode === "contact");
  const total = totalAmount(lines);
  const withoutID = identity ? s.replace(cnic[0], "") : s;
  const tel =
    withoutID.match(
      /(?<!\d)(?:\+?92[ .-]?|0)\(?3\d{2}\)?[ .-]?\d{3}[ .-]?\d{4}\b/,
    )?.[0] ||
    withoutID.match(
      /(?:tel|cell|mob(?:ile)?|phone|whatsapp)\b[ \t:.-]*(\+?[\d ()-]{7,20})/i,
    )?.[1];
  const email = s.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  const address = lines
    .join("\n")
    .match(
      /^(?:(?:present|permanent|current|postal)\s+)?(?:address|addr|پتہ|پتا)(?:[ \t:.-]*\n|[ \t:.-]+)([^\n]+)/im,
    )?.[1]
    ?.trim();
  const label = lines
    .join("\n")
    .match(
      /^(?:full name|name(?:[ \t]+نام)?|نام)(?:[ \t:.-]*\r?\n|[ \t:.-]+)[ \t]*([^\n\r]+)/im,
    )?.[1]
    ?.trim();
  const first = lines.find(
    (l) =>
      /[\p{L}]{2}/u.test(l) &&
      !/@|^(?:tel|cell|mob|phone|whatsapp|email|address|addr\b|(?:present|permanent|current|postal)\s+address|پتہ|پتا|invoice|receipt|bill\s*(?:no|#|total)|qty\b|description\s+qty|item\s+(?:name|qty)|receipt|total|sub.?total|grand total|net (?:amount|payable|total)|amount|cash\b|balance|change\b|paid\b|tax\b|gst\b|discount|cnic|identity|pakistan|islamic|national|smart national|father|husband|date|gender|country|signature|holder|nadra|www\.|name\b|sku\b|barcode|price\b|mrp\b|qty\b|quantity|pkr\b|rs\b|کل رقم|میزان)/i.test(
        l,
      ),
  );
  const name =
    /^(?:father|husband|gender|identity|date of|country of|cnic)\b/i.test(label)
      ? ""
      : label
          ?.replace(
            /[ \t]+(?:father|husband|phone|tel|mob(?:ile)?|cnic)\b.*/i,
            "",
          )
          .trim();
  if (identity) {
    return {
      ...person({ name: name || first, phone: tel, email, address }),
      kind: "cnic",
      cnic: cnic.slice(1).join("-"),
    };
  }
  const items = receiptLines(lines);
  const bill = /\b(?:invoice|receipt|cash memo|sub.?total|grand total)\b/i.test(
    s,
  );
  if (total || bill || (items.length && !(tel || email || name))) {
    return {
      kind: "receipt",
      name: clean(
        first && !items.some((i) => first.includes(i.name)) ? first : "",
      ),
      amount: total,
      items,
    };
  }
  if (phone(tel) || email || name || address)
    return person({ name: name || first, phone: tel, email, address });
  const price = s.match(
    /\b(?:price|mrp|rs\.?|pkr)[ \t:=.-]*(?:(?:rs\.?|pkr)[ \t:=.-]*)?([\d,.]+)/i,
  )?.[1];
  const barcode =
    s.match(/\b(?:sku|barcode|item code)\b\s*[:=#-]?\s*([\w./-]+)/i)?.[1] ||
    s.match(/^\d{8,14}$/m)?.[0];
  if (price || barcode)
    return product({
      name: first
        ?.replace(/^(?:product|item)\s*:\s*/i, "")
        .replace(/\s+(?:rs\.?|price|mrp|pkr)\b.*/i, ""),
      price,
      barcode,
      qty: s.match(/(?:qty|quantity)\s*[:=]?\s*(\d+)/i)?.[1],
    });
  return null;
}

// Both the live reader and file/paste inputs use the same destination checks.
export function acceptsScan(data, mode, target) {
  if (!data) return false;
  const contact =
    ["cnic", "contact"].includes(data.kind) &&
    !!(data.name || data.phone || data.email || data.address || data.cnic);
  const product = data.kind === "stock" && !!(data.barcode || data.name);
  const receipt =
    data.kind === "receipt" && !!(data.amount || data.items.length);
  if (target === "bill") return product;
  if (["in", "out", "party"].includes(target)) return receipt && !!data.amount;
  if (mode === "contact") return contact;
  if (mode === "stock") return product || (receipt && !!data.items.length);
  if (mode === "receipt") return receipt;
  return mode === "auto" && (product || contact || receipt);
}

// Different detectors may report the same UPC-A as a zero-prefixed EAN-13.
// Prefer an exact code over an equivalent code, then a non-conflicting name.
export function stockIndex(stock, { barcode, name }) {
  if (barcode) {
    const exact = stock.findIndex((p) => p.barcode === barcode);
    if (exact >= 0) return exact;
    const alias = /^\d{12}$/.test(barcode)
      ? "0" + barcode
      : /^0\d{12}$/.test(barcode)
        ? barcode.slice(1)
        : "";
    if (alias) {
      const match = stock.findIndex((p) => p.barcode === alias);
      if (match >= 0) return match;
    }
  }
  return name
    ? stock.findIndex(
        (p) =>
          (!barcode || !p.barcode) &&
          p.name.toLowerCase() === name.toLowerCase(),
      )
    : -1;
}

// Prefer invoices where the recognized rows reconcile. A discrepancy
// triggers another read, never an automatic change to a price or quantity.
export function itemsMatchTotal(data) {
  if (data.kind !== "receipt" || !data.items.length || !data.amount)
    return null;
  const minor = (value) => Math.round(Number(value) * 100);
  if (data.items.some((item) => !item.amount)) return false;
  return (
    data.items.reduce(
      (sum, item) => sum + Number(item.qty) * minor(item.amount),
      0,
    ) === minor(data.amount)
  );
}

// A strong page average can hide a weak name or a missing total.
export function checkReading(data, output) {
  if (!data || output.confidence < 75) return true;
  if (data.kind === "cnic") {
    return (
      !data.name ||
      output.lines.some(
        (line) =>
          line.confidence < 90 &&
          (line.text.includes(data.name) ||
            line.text
              .replace(/\D/g, "")
              .includes(data.cnic.replace(/\D/g, ""))),
      )
    );
  }
  if (data.kind === "receipt")
    return (
      !data.amount ||
      itemsMatchTotal(data) === false ||
      (!data.items.length && /\b(?:qty|quantity)\b/i.test(output.text)) ||
      output.lines.some((line) => line.confidence < 80 && /\d/.test(line.text))
    );
  return (
    data.kind === "contact" &&
    /\b(?:cnic|nadra|identity card)\b/i.test(output.text)
  );
}

export function readingScore(data, output) {
  if (!data || output.confidence < 55) return -1;
  let score = output.confidence;
  if (data.kind === "cnic") score += 35;
  if (data.name) score += 10;
  if (data.kind === "receipt") {
    if (data.amount) score += 30;
    if (itemsMatchTotal(data)) score += 25;
    score += Math.min(10, data.items.length) * 2;
  }
  if (checkReading(data, output)) score -= 6;
  return score;
}
