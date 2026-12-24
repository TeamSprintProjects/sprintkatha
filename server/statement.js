import { Problem } from "./store.js";
import { digest } from "./access.js";
import { dayKey } from "../public/js/ledger.js";
import { lineTotal } from "../public/js/pricing.js";

// This public capability is scoped to one current grant. Never serialize a
// raw party, entry, payment reference, employee, or inventory object here.
export async function statement(db, sql, { shop, id, token, reply, revision }) {
  const invalid = () => new Problem(404, "Link expired or unavailable.");
  if (
    typeof shop !== "string" ||
    shop.length > 64 ||
    !Number.isSafeInteger(id) ||
    id < 0 ||
    typeof token !== "string" ||
    !/^[0-9a-f]{64}$/.test(token)
  )
    throw invalid();
  const hash = await digest(token),
    now = Date.now();
  const scope =
    "shop=? AND kind='parties' AND position=? AND json_extract(payload,'$.share.hash')=? AND json_extract(payload,'$.share.expires')>?";
  const args = [shop, id, hash, now];
  const [party, entries] = await db.batch([
    sql(
      "SELECT payload,shops.name,shops.revision,(SELECT json_extract(profile,'$.currency') FROM shop_profiles WHERE shop=shops.id) AS currency FROM records JOIN shops ON records.shop=shops.id WHERE " +
        scope,
      ...args,
    ),
    sql(
      "SELECT position,payload FROM records WHERE shop=? AND kind='entries' AND json_extract(payload,'$.party')=? AND EXISTS(SELECT 1 FROM records WHERE " +
        scope +
        ") ORDER BY json_extract(payload,'$.time'),position",
      shop,
      id,
      ...args,
    ),
  ]);
  const data = party.results[0];
  if (!data) throw invalid();
  const p = JSON.parse(data.payload);
  if (p.archived || p.supplier) throw invalid();
  let balance = p.opening;
  const history = entries.results.map(({ position, payload }) => {
    const t = JSON.parse(payload);
    balance += t.delta;
    return {
      number: position + 1,
      day: dayKey(t.time),
      type: t.bill
        ? "Invoice #" + t.bill
        : t.reverses
          ? "Reversal"
          : t.returnOf
            ? "Return"
            : t.adjustment || (t.delta < 0 ? "Payment" : "Credit"),
      change: t.delta,
      balance,
      ...(t.bill
        ? {
            paid: t.cash + (t.funds || 0),
            lines: (t.lines || []).map((l) => ({
              name: l.name,
              qty: l.qty,
              unit: l.unit || "",
              size: l.size || "",
              total: lineTotal(l),
            })),
          }
        : {}),
    };
  });
  if (reply !== undefined) {
    if (!["Acknowledged", "Disputed"].includes(reply))
      throw new Problem(400, "Choose a response.");
    // A link holder can respond once to the statement they reviewed. A race
    // with revocation or a new entry aborts the entire update.
    if (revision !== data.revision)
      throw new Problem(409, "The books changed. Reload before responding.");
    if (p.share.reply)
      throw new Problem(409, "This statement already has a response.");
    p.share.reply = { status: reply, time: now, balance };
    await db.batch([
      sql(
        "UPDATE shops SET revision=CASE WHEN revision=? THEN revision+1 ELSE -1 END WHERE id=?",
        data.revision,
        shop,
      ),
      sql(
        "UPDATE records SET payload=? WHERE " + scope,
        JSON.stringify(p),
        ...args,
      ),
    ]);
  }
  return {
    business: data.name,
    customer: p.name,
    currency: data.currency || "PKR",
    opening: p.opening,
    balance,
    due: p.due,
    history,
    reply: p.share.reply?.status,
    revision: data.revision,
  };
}

// Owners opt in to the exact fields below. Read the grant and prices in
// one snapshot. An order request cannot alter stock or charge a customer.
export async function catalog(db, sql, { shop, token }) {
  const invalid = () => new Problem(404, "Catalog expired or unavailable.");
  if (
    typeof shop !== "string" ||
    shop.length > 64 ||
    typeof token !== "string" ||
    !/^[0-9a-f]{64}$/.test(token)
  )
    throw invalid();
  const scope =
    "SELECT shop FROM shop_profiles WHERE shop=? AND json_extract(profile,'$.catalogLink.hash')=? AND json_extract(profile,'$.catalogLink.expires')>?";
  const args = [shop, await digest(token), Date.now()];
  const [account, items] = await db.batch([
    sql(
      "SELECT name,json_extract(profile,'$.catalogLink.phone') AS phone,json_extract(profile,'$.currency') AS currency FROM shops JOIN shop_profiles ON shops.id=shop_profiles.shop WHERE shops.id IN (" +
        scope +
        ")",
      ...args,
    ),
    sql(
      "SELECT payload FROM records WHERE shop IN (" +
        scope +
        ") AND kind='stock' ORDER BY position",
      ...args,
    ),
  ]);
  const info = account.results[0];
  if (!info) throw invalid();
  const products = items.results.flatMap((item) => {
    const p = JSON.parse(item.payload);
    if (p.archived || !p.qty || (p.expiry && p.expiry < dayKey(Date.now())))
      return [];
    return [
      {
        name: p.name,
        unit: p.unit || "",
        size: p.size || "",
        brand: p.brand || "",
        price: p.price,
      },
    ];
  });
  return {
    business: info.name,
    currency: info.currency || "PKR",
    phone: info.phone,
    products,
  };
}
