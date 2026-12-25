import { prepareTeam } from "./team.js";
import { change, createShop, restore } from "../public/js/commands.js";
import { newBusiness } from "../public/js/ledger.js";

export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const stale = () =>
  new Problem(
    409,
    "This business changed. Review the latest records before trying again.",
  );
export function validate(fn) {
  try {
    return fn();
  } catch (e) {
    throw new Problem(
      400,
      e instanceof TypeError
        ? "Check the supplied fields or backup."
        : e.message,
    );
  }
}

// Keep the optional workspace alongside profile metadata, outside customer
// and transaction arrays. Loading and setting a profile cannot replace it.
const metadata = (shop) =>
  JSON.stringify({
    ...shop.profile,
    ...(shop.invoiceBook ? { invoiceBook: shop.invoiceBook } : {}),
    ...(shop.catalogLink ? { catalogLink: shop.catalogLink } : {}),
    ...(shop.receipts ? { receipts: shop.receipts } : {}),
    ...(shop.office?.length ? { office: shop.office } : {}),
  });
const kinds = ["parties", "staff", "stock", "entries"];
export function insertShop(sql, uid, id, shop) {
  const statements = [
    sql(
      "INSERT INTO shops(id,owner_id,name,name_key,owner,opening) VALUES(?,?,?,?,?,?)",
      id,
      uid,
      shop.name,
      shop.name.toLowerCase(),
      shop.owner,
      shop.opening,
    ),
  ];
  for (const kind of kinds) {
    const rows = shop[kind];
    if (!rows.length) continue;
    statements.push(
      sql(
        "INSERT INTO records SELECT ?, ?, CAST(key AS INTEGER), value FROM json_each(?)",
        id,
        kind,
        JSON.stringify(kind === "entries" ? rows.slice().reverse() : rows),
      ),
    );
  }
  if (shop.profile || shop.office?.length || shop.receipts || shop.invoiceBook)
    statements.push(
      sql("INSERT INTO shop_profiles VALUES(?,?)", id, metadata(shop)),
    );
  return statements;
}

export function rememberShop(sql, owner, shop) {
  return sql(
    `INSERT INTO business_selection(owner_id,shop)
 SELECT owner_id,id FROM shops WHERE owner_id=? AND id=?
 ON CONFLICT(owner_id) DO UPDATE SET shop=excluded.shop RETURNING shop`,
    owner,
    shop,
  );
}

export async function snapshot(db, sql, user, id, revision) {
  // A new device has no local preference. Prefer a real book over a
  // placeholder from initial setup. Never change another tab's open shop.
  if (!id) {
    const preferred = await sql(
      `SELECT s.id FROM shops s
      LEFT JOIN business_selection a ON a.owner_id=s.owner_id
      WHERE s.owner_id=?
      ORDER BY (a.shop=s.id) DESC, (s.name<>'' OR s.revision>0 OR s.opening<>0) DESC,
      (SELECT max(recorded) FROM command_receipts WHERE shop=s.id) DESC, s.rowid LIMIT 1`,
      user.id,
    ).first();
    if (!preferred) throw new Problem(404, "Business not found.");
    id = preferred.id;
  }
  const list = sql(
    "SELECT id,name,owner,opening,revision FROM shops WHERE owner_id=? ORDER BY rowid",
    user.id,
  );
  const activeShop = (shops) => {
    const active = id ? shops.find((s) => s.id === id) : shops[0];
    if (!active) throw new Problem(404, "Business not found.");
    return active;
  };
  const response = (shops, active) => ({
    user: {
      id: user.id,
      email: user.email.replace(/@phone\.sprint\.invalid$/, ""),
    },
    shops,
    active: active.id,
  });
  // Most polls have no changes. Read just the account's business list once,
  // avoiding a D1 batch and the record and profile queries in that case.
  if (id && revision >= 0) {
    const { results } = await list.run();
    const active = activeShop(results);
    if (active.revision === revision) return response(results, active);
  }
  // On a change, read fresh metadata and its records in one transaction.
  // Including the business ID in the check prevents another business with
  // the same revision from being mistaken for an unchanged snapshot.
  const selected =
    "SELECT id FROM shops WHERE owner_id=? AND (?='' OR id=?) ORDER BY rowid LIMIT 1";
  const [shops, rows, profiles] = await db.batch([
    list,
    sql(
      `SELECT kind,position,payload FROM records WHERE shop=(${selected}) ORDER BY kind,position`,
      user.id,
      id,
      id,
    ),
    sql(
      `SELECT profile FROM shop_profiles WHERE shop=(${selected})`,
      user.id,
      id,
      id,
    ),
  ]);
  const active = activeShop(shops.results);
  const result = response(shops.results, active);
  const shop = Object.assign(
    newBusiness(active.name, active.owner, active.opening),
    active,
  );
  for (const r of rows.results) shop[r.kind].push(JSON.parse(r.payload));
  if (profiles.results[0]) {
    const { office, receipts, catalogLink, invoiceBook, ...profile } =
      JSON.parse(profiles.results[0].profile);
    if (catalogLink) shop.catalogLink = catalogLink;
    if (invoiceBook) shop.invoiceBook = invoiceBook;
    if (office) shop.office = office;
    if (receipts) shop.receipts = receipts;
    if (Object.keys(profile).length) shop.profile = profile;
  }
  shop.entries.reverse();
  return { ...result, shop };
}

export async function execute(
  db,
  sql,
  user,
  input,
  record,
  { p, log, now, sessionHash },
) {
  const { action, data, revision } = input;
  const creating = action === "create" || action === "import";
  const id = creating ? crypto.randomUUID() : input.shop;
  if (typeof id !== "string" || !id || input.user !== user.id)
    throw new Problem(403, "Check your signed-in account.");
  if (creating) {
    const shop = validate(() =>
      action === "create" ? createShop(data) : restore(data.file, data.name),
    );
    log.add("business", id, null, {
      name: shop.name,
      opening: shop.opening,
      owner: shop.owner,
    });
    await db.batch([
      // Check the source business and session again in the transaction.
      // A concurrent sign-out or edit fails fresh_revision and rolls back.
      sql(
        `UPDATE shops SET revision=CASE WHEN revision=? AND EXISTS(
          SELECT 1 FROM sessions s JOIN owners o ON o.id=s.owner_id
          WHERE s.token=? AND o.id=? AND s.generation=o.generation AND s.expires>?
        ) THEN revision ELSE -1 END WHERE id=? AND owner_id=?`,
        revision,
        sessionHash,
        user.id,
        Date.now(),
        input.shop,
        user.id,
      ),
      ...insertShop(sql, user.id, id, shop),
      rememberShop(sql, user.id, id),
      ...log.statements(sql, id, 0),
      record(
        id,
        0,
        shop.stock.map((p, index) => ({ index, before: 0, after: p.qty })),
      ),
    ]);
    return snapshot(db, sql, user, id, -1);
  }
  // This owner-shaped snapshot is internal. Only an actual owner on the
  // original route can receive it. All team writes return a receipt.
  const result = await snapshot(
      db,
      sql,
      { id: p.owner_id, email: user.email },
      id,
      -1,
    ),
    shop = result.shop;
  if (revision !== shop.revision) throw stale();
  const before = Object.fromEntries(
    kinds.map((k) => [k, shop[k].map((x) => JSON.stringify(x))]),
  );
  const business = ({ name, owner, opening, profile }) => ({
    name,
    owner,
    opening,
    ...profile,
  });
  const prior = business(shop);
  const priorStyle = shop.invoiceBook?.style || 1;
  const officeIndex = shop.office?.length || 0;
  const previousReceipt =
    action === "attachment" && data.kind === "entries"
      ? shop.receipts?.[data.id]
      : null;
  const catalog = shop.catalogLink;
  const plan = await prepareTeam({
    sql,
    user,
    p,
    shop,
    action,
    data,
    log,
    now,
  });
  if (plan.command) validate(() => change(shop, plan.command, plan.fields));
  log.add("business", id, prior, business(shop));
  if (action === "invoiceStyle")
    log.add(
      "business",
      id,
      { invoiceStyle: priorStyle },
      { invoiceStyle: shop.invoiceBook.style },
    );
  if (action === "invoice")
    log.add("business", id, null, {
      customInvoices: shop.invoiceBook.documents.length,
    });
  if (action === "office") {
    const {
      kind,
      id: position,
      time,
      party,
      product,
      employee,
      amount,
      date,
      status,
      parent,
    } = shop.office[officeIndex];
    const record = shop.office[officeIndex];
    const movement = ["relocate", "dispatch"].includes(kind)
      ? { from: record.from, to: record.to, qty: record.qty }
      : {};
    log.add("office", position, null, {
      kind,
      time,
      party,
      product,
      employee,
      amount,
      date,
      status,
      parent,
      ...movement,
    });
  }
  if (action === "attachment" && data.kind === "entries")
    log.add(
      "receipt",
      data.id,
      { file: previousReceipt },
      { file: shop.receipts?.[data.id] },
    );
  if (action === "catalogLink")
    log.add("catalog", id, catalog, shop.catalogLink);
  // A concurrent write fails the fresh_revision CHECK. D1 rolls back the
  // entire batch (including every stock deduction) on any constraint error.
  const writes = [
    sql(
      `UPDATE shops SET name=?,name_key=?,owner=?,
    revision=CASE WHEN revision=? AND EXISTS (
      SELECT 1 FROM sessions s JOIN owners o ON o.id=s.owner_id
      WHERE s.token=? AND o.id=? AND s.generation=o.generation AND s.expires>?
    ) THEN revision+1 ELSE -1 END WHERE id=? AND owner_id=?`,
      shop.name,
      shop.name.toLowerCase(),
      shop.owner,
      revision,
      sessionHash,
      user.id,
      Date.now(),
      id,
      p.owner_id,
    ),
  ];
  writes.push(...plan.writes);
  for (const k of kinds) {
    // Transactions are append-only on disk and newest first in the UI.
    const rows =
      k === "entries"
        ? shop.entries.slice(0, shop.entries.length - before[k].length)
        : shop[k];
    const changes = [];
    rows.forEach((item, i) => {
      if (k === "entries" || before[k][i] !== JSON.stringify(item)) {
        log.add(
          k,
          k === "entries" ? shop.entries.length - i : i,
          k === "entries" || !before[k][i] ? null : JSON.parse(before[k][i]),
          item,
        );
        changes.push({
          pos: k === "entries" ? shop.entries.length - 1 - i : i,
          item,
        });
      }
    });
    if (changes.length)
      writes.push(
        sql(
          `INSERT OR REPLACE INTO records
      SELECT ?,?,json_extract(value,'$.pos'),json_extract(value,'$.item') FROM json_each(?)`,
          id,
          k,
          JSON.stringify(changes),
        ),
      );
  }
  if (
    action === "invoice" ||
    action === "invoiceStyle" ||
    action === "profile" ||
    action === "catalogLink" ||
    action === "office" ||
    (action === "attachment" && data.kind === "entries")
  )
    writes.push(
      sql(
        "INSERT OR REPLACE INTO shop_profiles VALUES(?,?)",
        id,
        metadata(shop),
      ),
    );
  const moves = shop.stock.flatMap((p, index) => {
    const old = before.stock[index] ? JSON.parse(before.stock[index]).qty : 0;
    return p.qty === old ? [] : [{ index, before: old, after: p.qty }];
  });
  writes.push(
    ...log.statements(sql, id, revision + 1),
    record(id, revision + 1, moves),
  );
  await db.batch(writes);
  if (p.role !== "owner") return null;
  shop.revision++;
  Object.assign(
    result.shops.find((s) => s.id === id),
    { name: shop.name, owner: shop.owner, revision: shop.revision },
  );
  return result;
}
