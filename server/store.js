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
  if (shop.profile || shop.office?.length || shop.receipts)
    statements.push(
      sql("INSERT INTO shop_profiles VALUES(?,?)", id, metadata(shop)),
    );
  return statements;
}

export async function snapshot(db, sql, user, id, revision) {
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
    const { office, receipts, catalogLink, ...profile } = JSON.parse(
      profiles.results[0].profile,
    );
    if (catalogLink) shop.catalogLink = catalogLink;
    if (office) shop.office = office;
    if (receipts) shop.receipts = receipts;
    if (Object.keys(profile).length) shop.profile = profile;
  }
  shop.entries.reverse();
  return { ...result, shop };
}

export async function execute(db, sql, user, input, record) {
  const { action, data, revision } = input;
  const creating = action === "create" || action === "import";
  const id = creating ? crypto.randomUUID() : input.shop;
  if (typeof id !== "string" || !id || input.user !== user.id)
    throw new Problem(403, "Check your signed-in account.");
  if (creating) {
    const shop = validate(() =>
      action === "create" ? createShop(data) : restore(data.file, data.name),
    );
    await db.batch([
      ...insertShop(sql, user.id, id, shop),
      record(
        id,
        0,
        shop.stock.map((p, index) => ({ index, before: 0, after: p.qty })),
      ),
    ]);
    return snapshot(db, sql, user, id, -1);
  }
  const result = await snapshot(db, sql, user, id, -1),
    shop = result.shop;
  if (revision !== shop.revision) throw stale();
  const before = Object.fromEntries(
    kinds.map((k) => [k, shop[k].map((x) => JSON.stringify(x))]),
  );
  validate(() => change(shop, action, data));
  // A concurrent write fails the fresh_revision CHECK. D1 rolls back the
  // entire batch (including every stock deduction) on any constraint error.
  const writes = [
    sql(
      `UPDATE shops SET name=?,name_key=?,owner=?,
    revision=CASE WHEN revision=? THEN revision+1 ELSE -1 END WHERE id=? AND owner_id=?`,
      shop.name,
      shop.name.toLowerCase(),
      shop.owner,
      revision,
      id,
      user.id,
    ),
  ];
  for (const k of kinds) {
    // Transactions are append-only on disk and newest first in the UI.
    const rows =
      k === "entries"
        ? shop.entries.slice(0, shop.entries.length - before[k].length)
        : shop[k];
    const changes = [];
    rows.forEach((item, i) => {
      if (k === "entries" || before[k][i] !== JSON.stringify(item)) {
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
  writes.push(record(id, revision + 1, moves));
  await db.batch(writes);
  shop.revision++;
  Object.assign(
    result.shops.find((s) => s.id === id),
    { name: shop.name, owner: shop.owner, revision: shop.revision },
  );
  return result;
}
