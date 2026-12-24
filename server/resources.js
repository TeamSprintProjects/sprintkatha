import { Problem, snapshot } from "./store.js";
import { random } from "./access.js";
import { accounts, dayKey, summary } from "../public/js/ledger.js";
import {
  walletBalance,
  creditBills,
  payroll,
  activeEntries,
  analysis,
} from "../public/js/books.js";
import { extended } from "../public/js/units.js";

export const reads = [
  "businesses",
  "membership",
  "roles",
  "parties",
  "staff",
  "attendance",
  "payroll",
  "products",
  "variants",
  "units",
  "movements",
  "cash",
  "wallets",
  "transfers",
  "invoices",
  "quotes",
  "purchase-orders",
  "returns",
  "utilities",
  "installments",
  "recurring",
  "reminders",
  "reports",
  "audit",
  "sessions",
  "settings",
  "consolidated",
];
const invalid = () =>
  new Problem(400, "Check the selected business and filters.");
const missing = () => new Problem(404, "Business not found.");
const numeric = (value, max, def) => {
  if (value === null) return def;
  if (!/^\d+$/.test(value) || Number(value) > max) throw invalid();
  return Number(value);
};
function scope(params, allowed) {
  if (
    [...params.keys()].some(
      (k) => !allowed.includes(k) || params.getAll(k).length !== 1,
    )
  )
    throw invalid();
}
function page(rows, params) {
  const limit = numeric(params.get("limit"), 100, 25),
    offset = numeric(params.get("offset"), 10000000, 0);
  const q = (params.get("q") || "").trim().toLowerCase();
  if (!limit || q.length > 96) throw invalid();
  if (q)
    rows = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q));
  return {
    data: rows.slice(offset, offset + limit),
    meta: {
      limit,
      offset,
      total: rows.length,
      more: offset + limit < rows.length,
    },
  };
}
// This app has a single business principal. An employee is a payroll record,
// never a principal. Do not return these views for delegated roles.
async function authorize(sql, user, id) {
  if (
    !id ||
    !(await sql(
      "SELECT id FROM shops WHERE id=? AND owner_id=?",
      id,
      user.id,
    ).first())
  )
    throw missing();
}
export async function exportData(ctx, name, data) {
  const { db, sql, user, requestId } = ctx;
  if (
    Object.keys(data).some(
      (k) => !["shop", "revision", "format"].includes(k),
    ) ||
    typeof data.shop !== "string"
  )
    throw invalid();
  await authorize(sql, user, data.shop);
  if (name === "draft-key") {
    if (Object.keys(data).length !== 1) throw invalid();
    const [, key] = await db.batch([
      sql(
        "INSERT OR IGNORE INTO draft_keys(shop,owner_id,material) VALUES(?,?,?)",
        data.shop,
        user.id,
        random(),
      ),
      sql(
        "SELECT material FROM draft_keys WHERE shop=? AND owner_id=?",
        data.shop,
        user.id,
      ),
    ]);
    if (!key.results[0]) throw missing();
    return key.results[0];
  }
  if (
    !["json", "csv", "print"].includes(data.format) ||
    (name === "backups") !== (data.format === "json")
  )
    throw invalid();
  const { shop } = await snapshot(db, sql, user, data.shop, -1);
  if (data.revision !== shop.revision)
    throw new Problem(409, "Refresh before exporting.");
  await sql(
    "INSERT INTO export_events VALUES(?,?,?,?,?)",
    requestId,
    user.id,
    data.shop,
    data.format,
    Date.now(),
  ).run();
  if (name !== "backups")
    return { format: data.format, revision: shop.revision };
  const { id, revision, ...business } = shop;
  const currency = shop.profile?.currency || "PKR";
  return {
    version: 1,
    currency,
    unit: currency === "PKR" ? "paisa" : "minor",
    business,
  };
}
export function totals(shop) {
  const s = summary(shop),
    a = analysis(shop, s.all, dayKey(Date.now()));
  return {
    name: shop.name,
    currency: shop.profile?.currency || "PKR",
    cash: s.cash,
    receivable: s.receivable,
    payable: s.payable,
    stockRetail: shop.stock.reduce((n, p) => n + extended(p.qty, p.price), 0),
    revenue: a.revenue,
    grossProfit: a.missing ? null : a.revenue - a.cost,
  };
}
export async function resources(ctx, name, params) {
  const { db, sql, user, hash } = ctx;
  const all = ["businesses", "consolidated"].includes(name);
  scope(params, [
    "limit",
    "offset",
    "q",
    ...(all ? [] : ["shop"]),
    ...(name === "payroll" ? ["month"] : []),
  ]);
  const shop = params.get("shop");
  const today = dayKey(Date.now());
  const rows = async (q, ...args) => (await sql(q, ...args).run()).results;
  if (all) {
    const list = await rows(
      "SELECT id,name,owner,revision FROM shops WHERE owner_id=? ORDER BY rowid",
      user.id,
    );
    if (name === "businesses") return page(list, params);
    if (!params.has("limit")) params.set("limit", "10");
    const selection = page(list, params);
    // Bound D1 work per request. Combine different currencies only within
    // the same currency group on the client.
    if (selection.meta.limit > 12)
      throw new Problem(400, "Use a limit of 12 or fewer businesses.");
    const data = [];
    for (const b of selection.data)
      data.push({
        id: b.id,
        ...totals((await snapshot(db, sql, user, b.id, -1)).shop),
      });
    return { ...selection, data };
  }
  await authorize(sql, user, shop);
  if (name === "membership" || name === "roles")
    return page([{ role: "owner", business: shop, account: user.id }], params);
  if (name === "sessions")
    return page(
      await rows(
        "SELECT expires,token=? AS current FROM sessions s JOIN owners o ON o.id=s.owner_id WHERE o.id=? AND s.expires>? AND s.generation=o.generation ORDER BY expires DESC",
        hash,
        user.id,
        Date.now(),
      ),
      params,
    );
  if (name === "audit" || name === "movements") {
    const filter = (params.get("q") || "").trim().toLowerCase();
    const limit = numeric(params.get("limit"), 100, 25),
      offset = numeric(params.get("offset"), 10000000, 0);
    if (!limit || filter.length > 96) throw invalid();
    const base =
      name === "audit"
        ? `SELECT request_id,revision,action,recorded FROM command_receipts WHERE shop=? AND actor=?
    UNION ALL SELECT request_id,NULL,'export-'||format,recorded FROM export_events WHERE shop=? AND actor=?`
        : `SELECT r.request_id,r.revision,r.action,r.recorded,json_extract(m.value,'$.index') AS product,
     json_extract(m.value,'$.before') AS previous,json_extract(m.value,'$.after') AS quantity
     FROM command_receipts r, json_each(r.movements) m WHERE r.shop=? AND r.actor=?`;
    const args =
      name === "audit" ? [shop, user.id, shop, user.id] : [shop, user.id];
    const data = await rows(
      "SELECT * FROM (" +
        base +
        ") WHERE instr(lower(action),?) ORDER BY recorded DESC,request_id" +
        (name === "movements" ? ", product" : "") +
        " LIMIT ? OFFSET ?",
      ...args,
      filter,
      limit + 1,
      offset,
    );
    return {
      data: data.slice(0, limit),
      meta: { offset, limit, more: data.length > limit },
    };
  }
  const b = (await snapshot(db, sql, user, shop, -1)).shop;
  const indexed = (xs) => xs.map((v, index) => ({ ...v, index }));
  const parties = () => accounts(b);
  const entries = () =>
    b.entries.map((t, i) => ({ ...t, number: b.entries.length - i }));
  const nested = (key) =>
    b.parties.flatMap((p, party) =>
      indexed(p[key] || []).map((row) => ({ ...row, party })),
    );
  const views = {
    parties,
    staff: () => indexed(b.staff),
    products: () => indexed(b.stock),
    attendance: () =>
      b.staff.flatMap((s, staff) =>
        Object.entries(s.attendance || {}).map(([day, status]) => ({
          staff,
          day,
          status,
          hours: s.hours?.[day],
          overtime: s.overtime?.[day],
        })),
      ),
    payroll: () => {
      const month = params.get("month") ?? today.slice(0, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw invalid();
      return b.staff.map((s, i) => ({
        staff: i,
        name: s.name,
        month,
        ...payroll(b, i, month, {}, dayKey),
      }));
    },
    variants: () =>
      b.stock.map(({ name, unit, size, batch, sku, barcode, qty }, index) => ({
        index,
        name,
        unit,
        size,
        batch,
        sku,
        barcode,
        qty,
      })),
    units: () =>
      [...new Set(b.stock.map((p) => p.unit).filter(Boolean))].map((unit) => ({
        unit,
      })),
    cash: () => entries().filter((t) => t.cash !== 0),
    wallets: () =>
      Array.from(walletBalance(b), ([name, balance]) => ({ name, balance })),
    transfers: () => entries().filter((t) => t.method === "Transfer"),
    invoices: () => entries().filter((t) => t.bill),
    quotes: () => nested("quotes"),
    "purchase-orders": () => nested("orders"),
    returns: () => entries().filter((t) => t.returnOf),
    utilities: () => entries().filter((t) => t.method === "Utility"),
    installments: () =>
      creditBills(b, parties(), today)
        .filter((r) => r.plan)
        .map(({ plan, rest, schedule }) => ({ ...plan, rest, schedule })),
    recurring: () => {
      const active = activeEntries(b);
      return active.filter(
        (t) =>
          t.next &&
          !active.some(
            (r) => r.repeats === b.entries.length - b.entries.indexOf(t),
          ),
      );
    },
    reminders: () =>
      parties()
        .filter((p) => p.balance && p.due && p.due <= today)
        .map(({ id, name, balance, due, supplier }) => ({
          id,
          name,
          balance,
          due,
          supplier,
        })),
    reports: () => [totals(b)],
    settings: () => [
      { currency: "PKR", ...b.profile, name: b.name, owner: b.owner },
    ],
  };
  return page(views[name](), params);
}
