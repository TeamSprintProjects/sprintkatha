import { decimal, lineTotal, percent } from "./pricing.js";
import { extended, quantity, thousandths, moveQuantity } from "./units.js";

export const categories = [
  "Sales",
  "Purchase",
  "Rent",
  "Electricity",
  "Gas",
  "Internet",
  "Fuel",
  "Tea/Food",
  "Staff Wages",
  "Maintenance",
  "Delivery",
  "Loan",
  "Personal",
  "Misc",
];
export const wallets = [
  "Bank",
  "JazzCash",
  "EasyPaisa",
  "SadaPay",
  "NayaPay",
  "Cheque",
  "UPI",
  "Debit card",
  "Credit card",
  "QR payment",
];
export const payTypes = ["Monthly", "Weekly", "Daily", "Hourly"];
export const statuses = [
  "Present",
  "Absent",
  "Half day",
  "Leave",
  "Paid leave",
  "Unpaid leave",
  "Late",
  "Overtime",
];
export const invoiceTotal = (t) => t.cash + (t.funds || 0) + t.delta;
export function walletName(name) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 32 ||
    /[\x00-\x1f]/.test(name)
  )
    throw Error("Enter a wallet or bank name.");
  const v = name.trim().replace(/\s+/g, " ");
  return (
    ["Cash", ...wallets].find((w) => w.toLowerCase() === v.toLowerCase()) || v
  );
}
export function walletBalance(db) {
  const balances = new Map([["Cash", db.opening]]);
  for (const r of db.office || [])
    if (r.kind === "bank") balances.set(r.name, 0);
  for (const t of db.entries) {
    balances.set("Cash", balances.get("Cash") + t.cash);
    if (t.wallet)
      balances.set(t.wallet, (balances.get(t.wallet) || 0) + t.funds);
    if (t.toWallet)
      balances.set(t.toWallet, (balances.get(t.toWallet) || 0) - t.funds);
  }
  return balances;
}
export function splitPayment(paid, data) {
  const funds = decimal(data.digital || 0);
  if (funds > paid) throw Error("Digital payment exceeds the amount paid.");
  if (!funds) return { cash: paid };
  const wallet = walletName(data.wallet);
  if (wallet === "Cash") throw Error("Choose a digital account.");
  return { cash: paid - funds, wallet, funds };
}
export function transfer(db, from, to, amount) {
  const a = walletName(from),
    b = walletName(to);
  if (a.toLowerCase() === b.toLowerCase())
    throw Error("Choose two different accounts.");
  if ((walletBalance(db).get(a) || 0) < amount)
    throw Error("Insufficient funds for this transfer.");
  return {
    name: "Internal transfer",
    method: "Transfer",
    note: "Transfer",
    description: a + " → " + b,
    cash: a === "Cash" ? -amount : b === "Cash" ? amount : 0,
    wallet: a === "Cash" ? b : a,
    funds: a === "Cash" ? amount : -amount,
    ...(a !== "Cash" && b !== "Cash" ? { toWallet: b } : {}),
  };
}
export function activeEntries(db) {
  const reversed = new Set(db.entries.map((t) => t.reverses).filter(Boolean));
  return db.entries.filter(
    (t, i) => !t.reverses && !reversed.has(db.entries.length - i),
  );
}
export function installmentSchedule(amount, months, first, paid, today) {
  if (
    !Number.isInteger(months) ||
    months < 1 ||
    months > 120 ||
    amount < months
  )
    throw Error(
      "Choose 1 to 120 installments with at least one minor unit each.",
    );
  const [y, m, d] = first.split("-").map(Number);
  if (y < 1900 || y > 9988) throw Error("Enter a valid first due date.");
  const base = Math.floor(amount / months);
  return Array.from({ length: months }, (_, i) => {
    const last = new Date(Date.UTC(y, m + i, 0)).getUTCDate();
    const due = new Date(Date.UTC(y, m - 1 + i, Math.min(d, last)))
      .toISOString()
      .slice(0, 10);
    const value = base + (i < amount % months ? 1 : 0);
    const received = Math.min(value, paid);
    paid -= received;
    return {
      due,
      value,
      received,
      status: value === received ? "Paid" : due < today ? "Overdue" : "Pending",
    };
  });
}
// Customer payments retire the oldest outstanding debts first. A return
// directly reduces the original bill before that allocation.
export function creditBills(db, accounts, today) {
  const rows = activeEntries(db),
    balances = accounts.map((p) => Math.max(0, p.balance)),
    credits = new Map();
  const bills = [];
  for (const t of rows) {
    if (t.returnOf)
      credits.set(t.returnOf, (credits.get(t.returnOf) || 0) - t.delta);
    if (!t.bill || !t.delta) continue;
    const p = accounts[t.party],
      plan = p.plans?.find((x) => x.bill === t.bill);
    const rest = Math.min(
      balances[t.party],
      t.delta - (credits.get(t.bill) || 0),
    );
    balances[t.party] -= rest;
    const schedule = plan
      ? installmentSchedule(
          t.delta,
          plan.months,
          plan.first,
          t.delta - rest,
          today,
        )
      : [];
    bills.push({ t, plan, rest, schedule, account: p });
  }
  return bills;
}
export function returnable(db, bill) {
  const rows = activeEntries(db);
  const t = rows.find((t) => t.bill === bill);
  if (!t?.lines) throw Error("Choose an active itemized bill.");
  const previous = rows.filter((r) => r.returnOf === bill);
  return t.lines.map((line, i) => {
    let remaining = line.qty;
    for (const r of previous)
      if (r.quantities[i])
        remaining = moveQuantity(remaining, r.quantities[i], true);
    return { line, remaining };
  });
}
export function refund(db, bill, quantities) {
  let total = 0;
  const quantitiesOut = [];
  const items = returnable(db, bill);
  for (const [i, { line, remaining }] of items.entries()) {
    const count = quantity(quantities[i] || 0, line.unit, true);
    const left = moveQuantity(remaining, count, true);
    quantitiesOut.push(count);
    // Difference of cumulative rounded amounts keeps the last return exact.
    const value = (q) =>
      Number(
        (BigInt(lineTotal(line)) * BigInt(thousandths(q))) /
          BigInt(thousandths(line.qty)),
      );
    total += value(remaining) - value(left);
  }
  if (!total) throw Error("Enter quantities to return.");
  return { total, quantities: quantitiesOut };
}
export function payroll(
  db,
  id,
  month,
  { bonus = 0, deduction = 0, sales = 0 } = {},
  dateOf,
) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    throw Error("Choose a pay month.");
  const p = db.staff[id],
    days = new Date(
      Date.UTC(+month.slice(0, 4), +month.slice(5), 0),
    ).getUTCDate();
  let halves = 0,
    hours = 0,
    overtime = 0;
  for (const [date, status] of Object.entries(p.attendance || {})) {
    if (!date.startsWith(month + "-") || date < p.joined) continue;
    const shift = ["Absent", "Leave", "Unpaid leave"].includes(status)
      ? 0
      : status === "Half day"
        ? 1
        : 2;
    halves += shift;
    if (shift) {
      hours += thousandths(p.hours?.[date] ?? 4 * shift);
      overtime += thousandths(p.overtime?.[date] || 0);
    }
  }
  const ratio = (n, m) =>
    Number((BigInt(p.rate || 0) * BigInt(n) + BigInt(m / 2)) / BigInt(m));
  const base =
    p.payType === "Hourly"
      ? ratio(hours, 1000)
      : ratio(
          halves,
          p.payType === "Monthly" ? 2 * days : p.payType === "Weekly" ? 14 : 2,
        );
  const extra = extended(overtime / 1000, p.overtimeRate || 0);
  const commission = percent(sales, p.commission || 0);
  const paid = activeEntries(db)
    .filter(
      (t) =>
        t.staff === id &&
        (t.payMonth || dateOf?.(t.time).slice(0, 7)) === month,
    )
    .reduce((n, t) => n - t.cash, 0);
  return {
    days: halves / 2,
    hours: hours / 1000,
    overtime: overtime / 1000,
    base,
    extra,
    commission,
    bonus,
    deduction,
    paid,
    net: base + extra + commission + bonus - deduction - paid,
  };
}
export function analysis(db, accounts, today) {
  const rows = activeEntries(db);
  const age = [0, 0, 0, 0, 0],
    suppliers = [0, 0, 0, 0, 0],
    products = new Map(),
    expenses = new Map();
  let revenue = 0,
    cost = 0,
    tax = 0,
    missing = 0;
  for (const p of accounts) {
    if (p.balance <= 0 || !p.due || p.due > today) continue;
    const days = (Date.parse(today) - Date.parse(p.due)) / 86400000;
    (p.supplier ? suppliers : age)[
      days <= 7 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4
    ] += p.balance;
  }
  const returned = new Map();
  for (const t of rows) {
    if (t.returnOf) {
      const list = returned.get(t.returnOf) || [];
      t.quantities.forEach((q, i) => (list[i] = moveQuantity(list[i] || 0, q)));
      returned.set(t.returnOf, list);
    }
    if (t.bill) {
      for (const [i, line] of (t.lines || []).entries()) {
        const qty = moveQuantity(
          line.qty,
          returned.get(t.bill)?.[i] || 0,
          true,
        );
        if (!qty) continue;
        const share = (value) =>
          Number(
            (BigInt(value) * BigInt(thousandths(qty))) /
              BigInt(thousandths(line.qty)),
          );
        tax += share(line.tax || 0);
        const sales = share(lineTotal(line)) - share(line.tax || 0);
        revenue += sales;
        if (line.cost == null) missing++;
        else cost += extended(qty, line.cost);
        products.set(line.key, (products.get(line.key) || 0) + sales);
      }
    } else if (
      !t.returnOf &&
      t.party == null &&
      !t.purchase &&
      !t.toWallet &&
      t.method !== "Transfer" &&
      t.cash + (t.funds || 0) < 0
    ) {
      const k = t.category || "Unclassified";
      expenses.set(k, (expenses.get(k) || 0) - t.cash - (t.funds || 0));
    }
  }
  return { age, suppliers, products, expenses, revenue, cost, tax, missing };
}
// Reward issued per full 100 currency units on completed sale value. Returns
// reduce that value. A full return restores all points used on that bill.
export function points(db, id) {
  let balance = 0;
  const refunds = new Map();
  for (const t of activeEntries(db)) {
    if (t.party !== id) continue;
    if (t.returnOf)
      refunds.set(
        t.returnOf,
        (refunds.get(t.returnOf) || 0) - t.cash - t.delta,
      );
    if (!t.bill) continue;
    const value = invoiceTotal(t) - (refunds.get(t.bill) || 0);
    if (value > 0)
      balance +=
        Math.floor(value / 10000) * (t.earnRate || 0) - (t.redeemed || 0);
  }
  return balance;
}
