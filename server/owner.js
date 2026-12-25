import { Problem } from "./store.js";
import { firebaseConfig } from "./firebase.js";
import { digest, random } from "./access.js";

const seconds = 15 * 60;
const denied = () => new Problem(403, "Access unavailable.");
async function scope(env, origin) {
  const email = env.OWNER_GOOGLE_EMAIL?.trim().toLowerCase();
  const config = firebaseConfig(env);
  if (!email || !config) return null;
  return digest(JSON.stringify([origin, config.projectId, email]));
}

export async function issueOwner({ db, sql, cookie, origin, env }, subject) {
  const key = await scope(env, origin);
  if (!key || !subject) throw denied();
  const token = "owner." + random();
  const now = Date.now(),
    expires = now + seconds * 1000;
  const actor = await digest("google:" + subject);
  await db.batch([
    sql("DELETE FROM owner_sessions WHERE expires<=?", now),
    sql(
      "INSERT INTO owner_sessions(token_hash,scope,actor,expires) VALUES(?,?,?,?)",
      await digest(token),
      key,
      actor,
      expires,
    ),
    sql(
      "INSERT INTO owner_activity(occurred,actor,action) VALUES(?,?,'login')",
      now,
      actor,
    ),
  ]);
  cookie(token, seconds);
  return { owner: true, expires };
}

export async function grant(sql, env, origin, hash) {
  const key = await scope(env, origin);
  if (!key) return null;
  return sql(
    "SELECT actor,expires FROM owner_sessions WHERE token_hash=? AND scope=? AND expires>?",
    hash,
    key,
    Date.now(),
  ).first();
}

const categories = {
  customers: ["parties", "json_extract(payload,'$.supplier')=0"],
  suppliers: ["parties", "json_extract(payload,'$.supplier')=1"],
  inventory: ["stock", "1"],
  staff: ["staff", "1"],
  bills: ["entries", "json_extract(payload,'$.bill') IS NOT NULL"],
  entries: ["entries", "1"],
};
const pageSize = 20;
const validId = (value) =>
  typeof value === "string" && /^[a-f0-9-]{36}$/i.test(value);
const displayEmail = (value) => value.replace(/@phone\.sprint\.invalid$/, "");
function page(rows) {
  return { rows: rows.slice(0, pageSize), more: rows.length > pageSize };
}
function readRecord(row) {
  const item = JSON.parse(row.payload);
  delete item.file;
  delete item.share;
  if (item.cnic) item.cnic = "•••••-••••" + item.cnic.slice(-5);
  return { position: row.position, item };
}

// The only non-session writes performed by this interface are access logs.
// Never return owner credentials, provider subjects or raw session metadata.
export async function ownerRead({ db, sql, data, access }) {
  if (!access || access.expires <= Date.now()) throw denied();
  const {
    view = "accounts",
    account = null,
    shop = null,
    category = null,
    position = null,
    offset = 0,
    query = "",
  } = data;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 10000000 ||
    typeof query !== "string" ||
    query.length > 120 ||
    (account !== null && !validId(account)) ||
    (shop !== null && !validId(shop)) ||
    (category !== null && !Object.hasOwn(categories, category)) ||
    (position !== null && (!Number.isSafeInteger(position) || position < 0))
  )
    throw new Problem(400, "Check the selected record.");
  const term = query.trim().toLowerCase();
  const missing = () => new Problem(404, "Record not found.");
  async function read(...statements) {
    const [, ...results] = await db.batch([
      sql(
        "INSERT INTO owner_activity(occurred,actor,action,account,shop,category,position) VALUES(?,?,?,?,?,?,?)",
        Date.now(),
        access.actor,
        view,
        account,
        shop,
        category,
        position,
      ),
      ...statements,
    ]);
    return results.map((r) => r.results);
  }
  const base = {
    remainingMs: Math.max(0, access.expires - Date.now()),
    offset,
  };
  if (view === "accounts") {
    const [stats, accounts] = await read(
      sql(`SELECT (SELECT count(*) FROM owners) AS users,
                  (SELECT count(*) FROM shops) AS businesses,
                  (SELECT count(*) FROM records WHERE kind='entries') AS entries,
                  (SELECT count(*) FROM records WHERE kind='stock') AS products`),
      sql(
        `SELECT o.id,o.email,(SELECT count(*) FROM shops WHERE owner_id=o.id) AS shops,
        (SELECT count(*) FROM sessions s WHERE s.owner_id=o.id AND s.expires>? AND s.generation=o.generation) AS devices
        FROM owners o WHERE ?='' OR instr(lower(o.email),?)>0 OR EXISTS
        (SELECT 1 FROM shops WHERE owner_id=o.id AND instr(lower(name||' '||owner),?)>0)
        ORDER BY o.email LIMIT ? OFFSET ?`,
        Date.now(),
        term,
        term,
        term,
        pageSize + 1,
        offset,
      ),
    );
    return {
      ...base,
      stats: stats[0],
      ...page(accounts.map((a) => ({ ...a, email: displayEmail(a.email) }))),
    };
  }
  if (view === "account" && validId(account)) {
    const [people, methods, shops] = await read(
      sql("SELECT id,email FROM owners WHERE id=?", account),
      sql(
        "SELECT provider,label FROM identities WHERE owner_id=? ORDER BY provider",
        account,
      ),
      sql(
        `SELECT s.id,s.name,s.owner,s.revision,
        (SELECT count(*) FROM records r WHERE r.shop=s.id AND kind='entries') AS entries
        FROM shops s WHERE owner_id=? ORDER BY name_key LIMIT ? OFFSET ?`,
        account,
        pageSize + 1,
        offset,
      ),
    );
    if (!people[0]) throw missing();
    return {
      ...base,
      email: displayEmail(people[0].email),
      methods,
      ...page(shops),
    };
  }
  if (
    !validId(account) ||
    !validId(shop) ||
    !Object.hasOwn(categories, category)
  )
    throw missing();
  const [kind, condition] = categories[category];
  if (
    view === "identity" &&
    position !== null &&
    ["parties", "staff"].includes(kind)
  ) {
    const [rows] = await read(
      sql(
        `SELECT json_extract(payload,'$.cnic') AS cnic FROM records
      WHERE shop=? AND kind=? AND position=? AND ${condition}
      AND EXISTS(SELECT 1 FROM shops WHERE id=? AND owner_id=?)`,
        shop,
        kind,
        position,
        shop,
        account,
      ),
    );
    if (!rows[0]?.cnic) throw missing();
    return { ...base, cnic: rows[0].cnic };
  }
  if (view !== "shop") throw missing();
  // SQL fragments come exclusively from the fixed categories above.
  const [shops, totals, records, balances] = await read(
    sql(
      `SELECT s.id,s.name,s.owner,s.opening,s.revision,p.profile FROM shops s
         LEFT JOIN shop_profiles p ON p.shop=s.id WHERE s.id=? AND s.owner_id=?`,
      shop,
      account,
    ),
    sql(
      `SELECT count(*) AS entries,
                coalesce(sum(json_extract(payload,'$.cash')),0) AS cash,
                count(json_extract(payload,'$.bill')) AS bills
         FROM records WHERE shop=? AND kind='entries' AND EXISTS(SELECT 1 FROM shops WHERE id=? AND owner_id=?)`,
      shop,
      shop,
      account,
    ),
    sql(
      `SELECT position,payload FROM records
         WHERE shop=? AND kind=? AND ${condition}
         AND EXISTS(SELECT 1 FROM shops WHERE id=? AND owner_id=?)
         AND (?='' OR instr(lower(json_remove(payload,'$.cnic','$.file','$.share')),?)>0)
         ORDER BY position ${kind === "entries" ? "DESC" : "ASC"} LIMIT ? OFFSET ?`,
      shop,
      kind,
      shop,
      account,
      term,
      term,
      pageSize + 1,
      offset,
    ),
    ...(kind === "parties"
      ? [
          sql(
            `SELECT json_extract(payload,'$.party') AS idx,
       sum(json_extract(payload,'$.delta')) AS movement FROM records
       WHERE shop=? AND kind='entries' AND json_extract(payload,'$.party') IS NOT NULL
       AND EXISTS(SELECT 1 FROM shops WHERE id=? AND owner_id=?) GROUP BY idx`,
            shop,
            shop,
            account,
          ),
        ]
      : []),
  );
  if (!shops[0]) throw missing();
  const info = shops[0];
  const { office, receipts, catalogLink, invoiceBook, ...profile } = JSON.parse(
    info.profile || "{}",
  );
  info.profile = profile;
  const result = page(records);
  const movements = new Map(balances?.map((r) => [r.idx, r.movement]));
  const rows = result.rows.map(readRecord);
  if (kind === "parties")
    for (const r of rows)
      r.item.balance = r.item.opening + (movements.get(r.position) || 0);
  return {
    ...base,
    shop: info,
    stats: { ...totals[0], cash: info.opening + totals[0].cash },
    more: result.more,
    rows,
  };
}
