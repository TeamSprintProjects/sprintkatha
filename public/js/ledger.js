import { points, splitPayment } from "./books.js";
import { decimal, billPrice } from "./pricing.js";
import { lowStock, moveQuantity } from "./units.js";
// Monetary values are integer paisa. A party balance is a receivable for a
// customer and a payable for a supplier. A positive cash entry increases cash.
export const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
export const toPaisa = decimal;
export function newBusiness(name, owner, opening = 0) {
  return {
    name,
    owner,
    opening,
    parties: [],
    stock: [],
    entries: [],
    staff: [],
    seen: 0,
  };
}
const dateKey = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Karachi",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const dayKey = (time) => dateKey.format(time);
export const DAY = 86400000;
export const cash = (db) => db.opening + sum(db.entries, "cash");
export function accounts(db) {
  const result = db.parties.map((p, id) => ({ ...p, id, balance: p.opening }));
  for (const t of db.entries) {
    if (t.party == null) continue;
    const p = result[t.party];
    p.balance += t.delta;
    p.last = Math.max(p.last || 0, t.time);
  }
  return result;
}
export function addEntry(db, fields) {
  db.entries.unshift({
    cash: 0,
    delta: 0,
    time: Date.now(),
    method: "Cash",
    ...fields,
  });
}
export function summary(db, now = Date.now()) {
  const all = accounts(db),
    customers = all.filter((x) => !x.supplier && !x.archived),
    suppliers = all.filter((x) => x.supplier && !x.archived);
  const today = db.entries.filter((t) => dayKey(t.time) === dayKey(now));
  const incoming = sum(
    today.filter((t) => t.cash > 0),
    "cash",
  );
  const outgoing = -sum(
    today.filter((t) => t.cash < 0),
    "cash",
  );
  const overdue = customers
    .filter((x) => x.balance > 0 && x.due && x.due < dayKey(now))
    .sort((a, b) => a.due.localeCompare(b.due));
  return {
    all,
    customers,
    suppliers,
    overdue,
    receivable:
      customers.reduce((n, p) => n + Math.max(0, p.balance), 0) +
      suppliers.reduce((n, p) => n + Math.max(0, -p.balance), 0),
    payable:
      suppliers.reduce((n, p) => n + Math.max(0, p.balance), 0) +
      customers.reduce((n, p) => n + Math.max(0, -p.balance), 0),
    cash: cash(db),
    incoming,
    outgoing,
    net: incoming - outgoing,
    low: db.stock.filter((p) => !p.archived && lowStock(p)),
  };
}
export function history(db, days, now = Date.now()) {
  const flows = new Map();
  for (const t of db.entries) {
    const key = dayKey(t.time);
    flows.set(key, (flows.get(key) || 0) + t.cash);
  }
  let balance = cash(db);
  return Array.from({ length: days }, (_, i) => {
    const time = now - i * DAY,
      amount = balance;
    balance -= flows.get(dayKey(time)) || 0;
    return { time, amount };
  }).reverse();
}
export function applyParty(db, id, amount, settling, description, due) {
  const p = accounts(db)[id];
  if (!p || amount <= 0) throw Error("Select an account and enter an amount.");
  if (settling && amount > p.balance)
    throw Error("This payment exceeds the outstanding balance.");
  const delta = settling ? -amount : amount;
  const note = settling
    ? p.supplier
      ? "Supplier payment"
      : "Payment received"
    : p.supplier
      ? "Purchase on credit"
      : "Credit given";
  addEntry(db, {
    party: id,
    name: p.name,
    note,
    cash: settling ? (p.supplier ? -amount : amount) : 0,
    delta,
    description,
    method: settling ? "Cash" : "Credit",
  });
  if (p.balance + delta === 0) db.parties[id].due = "";
  else if (due) db.parties[id].due = due;
}
export function sale(
  db,
  cart,
  party = null,
  received = null,
  due = "",
  options = {},
  quote = null,
) {
  const { lines, total: amount } = quote || billPrice(db.stock, cart, options);
  if (lines.some((l) => db.stock[l.key].qty < l.qty))
    throw Error("Check available stock before converting this quote.");
  const client = party === null ? null : db.parties[party];
  if (party !== null && (!client || client.supplier))
    throw Error("Choose a customer for this bill.");
  const paid = received ?? (client ? 0 : amount);
  if (
    !Number.isSafeInteger(paid) ||
    paid < 0 ||
    paid > amount ||
    (!client && paid !== amount)
  )
    throw Error("Check the amount paid and choose a customer for credit.");
  if (
    client &&
    paid < amount &&
    db.office?.findLast((r) => r.kind === "contact" && +r.party === party)
      ?.blocked === "yes"
  )
    throw Error("New credit is blocked for this account.");
  const payment = splitPayment(paid, options);
  if (options.tender !== "" && options.tender != null) {
    const tender = decimal(options.tender);
    if (tender < payment.cash) throw Error("Cash tendered is too low.");
    payment.tender = tender;
  }
  const redeemed = decimal(options.redeem || 0) / 100;
  if (redeemed && (quote || !client || points(db, party) < redeemed))
    throw Error("Check the customer’s available points.");
  if (
    client &&
    client.limit != null &&
    paid < amount &&
    accounts(db)[party].balance + amount - paid > client.limit &&
    options.override !== true
  )
    throw Error(
      "Credit limit exceeded. Confirm the owner override to proceed.",
    );
  if (client && due && paid < amount) client.due = due;
  const bill = 1 + db.entries.reduce((n, t) => Math.max(n, t.bill || 0), 0);
  for (const line of lines)
    db.stock[line.key].qty = moveQuantity(
      db.stock[line.key].qty,
      line.qty,
      true,
    );
  addEntry(db, {
    name: client?.name || "Walk-in customer",
    note: "Bill #" + bill,
    bill,
    lines,
    party,
    ...payment,
    ...(client?.earnRate ? { earnRate: client.earnRate } : {}),
    ...(redeemed ? { redeemed } : {}),
    delta: amount - paid,
    method: payment.funds
      ? payment.cash || paid < amount
        ? "Split"
        : "Digital"
      : paid === amount
        ? "Cash"
        : paid
          ? "Split"
          : "Credit",
  });
}
