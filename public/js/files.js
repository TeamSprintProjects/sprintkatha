import { contactsFromText } from "./extract.js";
import { dayKey } from "./ledger.js";
import { check } from "./finance.js";
import { change } from "./commands.js";
import { pair, esc, go } from "./ui.js";

export function csv(rows) {
  return rows
    .map((row) =>
      row
        .map((v) => {
          const text = String(v ?? "");
          return (
            '"' +
            (typeof v === "string" && /^\s*[=+@-]/.test(text) ? "'" : "") +
            text.replaceAll('"', '""') +
            '"'
          );
        })
        .join(","),
    )
    .join("\r\n");
}
export function parseCSV(raw) {
  const rows = [];
  let row = [],
    cell = "",
    quoted = false;
  const input = raw.replace(/^\uFEFF/, "").trim();
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && [",", "\r", "\n"].includes(c)) {
      row.push(cell.trim());
      cell = "";
      if (c !== ",") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (c === "\r" && input[i + 1] === "\n") i++;
      }
    } else cell += c;
  }
  check(!quoted, "Unclosed quoted value.");
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  const keys = rows.shift()?.map((k) => k.toLowerCase().trim());
  check(
    keys &&
      new Set(keys).size === keys.length &&
      keys.every(Boolean) &&
      rows.length,
    "Check the header and data rows.",
  );
  return rows.map((values, i) => {
    check(
      keys.length === values.length,
      "Column count differs on row " + (i + 2) + ".",
    );
    return Object.fromEntries(keys.map((k, j) => [k, values[j]]));
  });
}
const columns = [
  "name",
  "unit",
  "size",
  "qty",
  "amount",
  "cost",
  "sku",
  "barcode",
  "category",
  "brand",
  "batch",
  "wholesale",
  "tax",
  "minimum",
  "expiry",
];
export function fileTools(
  kind,
  { db, stats, form, field, show, download, update, error, money },
) {
  if (kind === "ledgerCSV")
    return download(
      csv([
        [
          "ID",
          "Date",
          "Name",
          "Note",
          "Reference",
          "Cash",
          "Wallet",
          "Digital",
          "Khata",
          "Category",
        ],
        ...db.entries.map((t, i) => [
          db.entries.length - i,
          dayKey(t.time),
          t.name,
          t.note,
          t.reference,
          t.cash / 100,
          t.wallet,
          (t.funds || 0) / 100,
          t.delta / 100,
          t.category,
        ]),
      ]),
      "text/csv",
      "csv",
    );
  if (kind === "stockCSV")
    return download(
      csv([
        columns,
        ...db.stock.map((p) =>
          columns.map((k) =>
            k === "amount"
              ? p.price / 100
              : ["cost", "wholesale", "tax"].includes(k) && p[k] != null
                ? p[k] / 100
                : p[k],
          ),
        ),
      ]),
      "text/csv",
      "csv",
    );
  const stock = kind === "stockImport",
    bank = kind === "statementCSV",
    cash = kind === "cashImport";
  const header = stock
    ? "name,qty,amount,unit,size,cost,sku,barcode,brand,category,batch"
    : bank
      ? "date,reference,amount"
      : cash
        ? "name,amount,date,reference,category"
        : "name,phone,email,address,amount";
  show(
    "Import & verify",
    "<p>" +
      (bank
        ? "Use signed amounts for your bank statement. Matches require a unique date, reference, account and amount."
        : stock
          ? "Positive quantities only. Amount is the retail price per selling unit."
          : "Choose up to 100 rows for review.") +
      '</p><p>CSV columns</p><p dir="ltr">' +
      header +
      "</p>" +
      (bank
        ? field("Bank or wallet", "wallet", 'maxlength="32"', "Bank")
        : cash
          ? '<label>Entry<select name="kind"><option value="in">Cash in</option><option value="out">Cash out</option></select></label>'
          : "") +
      "<label>Choose CSV" +
      (!bank && !cash && !stock ? " or vCard" : "") +
      '<input id="rowsFile" type="file" accept=".csv,.vcf,text/csv"></label>',
  );
  document.querySelector("#rowsFile").onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      check(f.size <= 500000, "Choose a file under 500 KB.");
      const text = await f.text();
      if (!e.target.isConnected) return;
      const data = /BEGIN:VCARD/i.test(text)
        ? contactsFromText(text)
        : parseCSV(text);
      check(
        data.length && data.length <= (bank ? 2000 : 100),
        "Check the number of rows.",
      );
      if (bank) {
        const wallet = document
          .querySelector('#modal [name="wallet"]')
          .value.trim();
        const used = new Set();
        return show(
          "Bank reconciliation",
          data
            .map((item) => {
              const match = db.entries.filter(
                (t) =>
                  item.reference &&
                  t.reference === item.reference &&
                  dayKey(t.time) === item.date &&
                  t.wallet === wallet &&
                  /^-?\d+(\.\d{1,2})?$/.test(item.amount) &&
                  t.funds === Math.round(Number(item.amount) * 100),
              );
              const valid = match.length === 1 && !used.has(match[0]);
              if (valid) used.add(match[0]);
              return pair(
                item.date + " · " + item.reference,
                valid ? "Matched" : "Review",
                true,
              );
            })
            .join("") + go("print", "Print / Save PDF"),
        );
      }
      const command = cash
        ? document.querySelector('#modal [name="kind"]').value
        : stock
          ? "stock"
          : "party";
      const rows = data.map((v) =>
        stock
          ? Object.fromEntries(
              columns.filter((k) => v[k]).map((k) => [k, v[k]]),
            )
          : cash
            ? {
                name: v.name,
                amount: v.amount,
                date: v.date,
                reference: v.reference,
                category: v.category,
              }
            : {
                name: v.name,
                phone: v.phone || "",
                address: v.address || "",
                email: v.email || "",
                amount: v.amount || "0",
                supplier: kind === "supplierImport",
              },
      );
      const input = { kind: command, rows };
      change(structuredClone(db), "bulk", input);
      form(
        "Review import",
        rows
          .map((r) =>
            pair(
              [r.name, r.qty, r.unit, r.size, r.phone, r.reference]
                .filter(Boolean)
                .join(" · "),
              money(Math.round(Number(r.amount) * 100)),
              true,
            ),
          )
          .join(""),
        "Import " + rows.length + " records",
        () => update("bulk", input, "Records imported"),
        "The full batch has been validated. Save only after checking every row.",
      );
    } catch (e) {
      error(e.message);
    }
  };
}
export async function attach(kind, id, { db, show, update, error }) {
  const p = kind === "entries" ? { file: db.receipts?.[id] } : db[kind][id];
  show(
    "Photo or document",
    p.file
      ? '<img width="230" alt="Saved image" src="' +
          esc(p.file) +
          '">' +
          go("desk:removeImage:" + kind + ":" + id, "Remove image")
      : "",
  );
  const label = document.createElement("label");
  label.textContent = "Choose photo or scan";
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png,image/jpeg,image/webp";
  label.append(input);
  document.querySelector("#modal .inner").prepend(label);
  input.onchange = async () => {
    try {
      const f = input.files[0];
      if (!f) return;
      check(
        f.size < 10000000 && /^image\/(png|jpeg|webp)$/.test(f.type),
        "Choose a JPG, PNG or WebP under 10 MB.",
      );
      const img = await createImageBitmap(f),
        canvas = document.createElement("canvas");
      const scale = Math.min(1, 900 / Math.max(img.width, img.height));
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      let file = canvas.toDataURL("image/jpeg", 0.8);
      if (file.length > 140000) file = canvas.toDataURL("image/jpeg", 0.5);
      check(file.length <= 140000, "Use a smaller photo.");
      if (!input.isConnected) return;
      if (
        confirm(
          "Save this compressed photo with the business and include it in backups?",
        )
      )
        await update("attachment", { kind, id: +id, file }, "Image saved");
    } catch (e) {
      error(e.message);
    }
  };
}
