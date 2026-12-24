// Monetary values are integer paisa. A party balance is a receivable for a
// customer and a payable for a supplier. A positive cash entry increases cash.
export const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
export const toPaisa = (s) => {
  if (typeof s !== "string" && typeof s !== "number")
    throw Error("Enter an amount.");
  const parts = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(String(s).trim());
  if (!parts)
    throw Error(
      "Enter an amount up to 999,999,999.99 with at most two decimals.",
    );
  return Number(parts[1]) * 100 + Number((parts[2] || "").padEnd(2, "0"));
};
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
    customers = all.filter((x) => !x.supplier),
    suppliers = all.filter((x) => x.supplier);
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
    receivable: sum(customers, "balance"),
    payable: sum(suppliers, "balance"),
    cash: cash(db),
    incoming,
    outgoing,
    net: incoming - outgoing,
    low: db.stock.filter((x) => x.qty < 5),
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
export function sale(db, cart, party = null, received = null, due = "") {
  const lines = [];
  for (const [key, qty] of Object.entries(cart)) {
    const item = db.stock[key];
    if (
      !/^(0|[1-9]\d*)$/.test(key) ||
      !item ||
      !Number.isSafeInteger(qty) ||
      qty < 1 ||
      qty > item.qty
    )
      throw Error("Check the available stock for each item.");
    lines.push({ key, name: item.name, qty, price: item.price });
  }
  const amount = lines.reduce((n, line) => n + line.qty * line.price, 0);
  if (!lines.length || !Number.isSafeInteger(amount) || amount > 99999999999)
    throw Error("Select items for a bill of up to Rs 999,999,999.99.");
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
  if (client && due && paid < amount) client.due = due;
  const bill = 1 + db.entries.reduce((n, t) => Math.max(n, t.bill || 0), 0);
  for (const line of lines) db.stock[line.key].qty -= line.qty;
  addEntry(db, {
    name: client?.name || "Walk-in customer",
    note: "Bill #" + bill,
    bill,
    lines,
    party,
    cash: paid,
    delta: amount - paid,
    method: paid === amount ? "Cash" : paid ? "Split" : "Credit",
  });
}
export function demo(multiplier = 1) {
  const now = Date.now(),
    db = newBusiness(
      multiplier === 1 ? "Iqbal Traders" : "City Mart",
      "Hassan Iqbal",
    );
  db.demo = true;
  const rupees = (n) => Math.round(n * multiplier * 100);
  const names = [
    "Ahmed Khan",
    "Fatima Noor",
    "Usman Ali",
    "Zainab Shah",
    "Hassan Raza",
    "Ali Ahmed",
    "Saad Javed",
    "Maryam Khan",
    "Arham Iqbal",
    "Bilal Ansari",
    "Sara Khan",
    "Omar Malik",
    "Malik Wholesale",
    "Khan Distributors",
    "Al Madina Foods",
    "Raza & Sons",
  ];
  const balances = [
    21000, 8400, 12500, 18750, 3200, 14600, 6500, 0, 7200, 9800, 5450, 0, 18700,
    9500, 5250, 2900,
  ];
  db.parties = names.map((name, i) => ({
    name,
    supplier: i >= 12,
    opening: rupees(balances[i]),
    due: [1, 4, 8].includes(i)
      ? dayKey(now - DAY * { 1: 4, 4: 3, 8: 2 }[i])
      : "",
  }));
  db.staff = [
    { name: "Asma Khan", role: "Manager" },
    { name: "Yusuf Ali", role: "Cashier" },
  ];
  db.stock = [
    ["Basmati rice · 5 kg", 12, 1500],
    ["Sunflower oil · 1 L", 4, 575],
    ["Tea · 450 g", 24, 950],
    ["Sugar · 1 kg", 32, 160],
    ["Wheat flour · 10 kg", 9, 1400],
  ].map(([name, qty, price]) => ({ name, qty, price: rupees(price) }));
  const closing = [
    48000, 57400, 70600, 65900, 93600, 105600, 88700, 70900, 74000, 89200,
    100900, 112000, 95600, 103500, 95000, 128000, 114900, 109000, 129500,
    125500, 133000, 127200, 141000, 134200, 152000, 156000, 174000, 151500,
    167850,
  ];
  db.opening = rupees(44000);
  closing.forEach((value, i) => {
    const change = rupees(value) - cash(db);
    addEntry(db, {
      name: change > 0 ? "Counter sales" : "Shop expenses",
      cash: change,
      note: change > 0 ? "Cash in" : "Cash out",
      time: now - DAY * (closing.length - i),
    });
  });
  const rows = [
    [0, "Payment received", 8500, 4],
    [12, "Supplier payment", -4200, 17],
    [1, "Bill #1042", 3750, 35],
    [2, "Payment received", 12500, 58],
    ["Shop rent", "Expense", -6000, 79],
    [3, "Bill #1041", 3850, 92],
    ["Packaging", "Expense", -2000, 113],
  ];
  const midnight = Date.parse(dayKey(now) + "T00:00:00+05:00");
  rows.reverse().forEach(([who, note, amount, mins]) => {
    const party = typeof who === "number" ? who : null,
      bill = note.startsWith("Bill") ? Number(note.slice(6)) : null;
    addEntry(db, {
      party,
      name: names[who] || who,
      note,
      cash: rupees(amount),
      bill,
      delta: party !== null && !bill ? -Math.abs(rupees(amount)) : 0,
      time: Math.max(midnight, now - mins * 60000),
    });
  });
  return db;
}
