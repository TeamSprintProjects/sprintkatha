// Shared calculations for business tools. Monetary inputs/outputs are minor
// units. Percentages are basis points. A final installment absorbs rounding.
import { decimal, percent, lineTotal } from "./pricing.js";
import { dayKey, DAY } from "./ledger.js";
import { activeEntries, invoiceTotal } from "./books.js";
import { extended } from "./units.js";

export function check(ok, msg = "Check the supplied details.") {
  if (!ok) throw Error(msg);
}
export function date(value) {
  check(
    typeof value === "string" &&
      /^(19|20|21)\d\d-\d\d-\d\d$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    "Enter a valid calendar date.",
  );
  return value;
}
export function plus(dateValue, n, interval = "Monthly") {
  const [y, m, d] = date(dateValue).split("-").map(Number);
  if (interval === "Daily" || interval === "Weekly")
    return new Date(
      Date.parse(dateValue) + n * DAY * (interval === "Weekly" ? 7 : 1),
    )
      .toISOString()
      .slice(0, 10);
  const month = m - 1 + n * (interval === "Yearly" ? 12 : 1);
  return new Date(
    Date.UTC(
      y,
      month,
      Math.min(d, new Date(Date.UTC(y, month + 1, 0)).getUTCDate()),
    ),
  )
    .toISOString()
    .slice(0, 10);
}
export function ratio(a, b, c) {
  check(
    Number.isSafeInteger(a) &&
      Number.isSafeInteger(b) &&
      Number.isSafeInteger(c) &&
      c > 0,
    "Check the amounts and divisor.",
  );
  const result = Number(
    (BigInt(a) * BigInt(b) + BigInt(Math.floor(c / 2))) / BigInt(c),
  );
  check(
    Number.isSafeInteger(result) && result <= 99999999999,
    "The result is too large.",
  );
  return result;
}
export function loanSchedule(d) {
  const principal = decimal(d.amount),
    count = Number(d.periods),
    rate = d.interest === "Interest-free" ? 0 : decimal(d.rate || 0);
  check(
    Number.isInteger(count) &&
      count >= 1 &&
      count <= 600 &&
      principal >= count &&
      rate <= 10000,
    "Use 1–600 installments and a per-period rate from 0 to 100%.",
  );
  const locked =
    d.interest === "Compound"
      ? Math.round(principal * Math.pow(1 + rate / 10000, count))
      : principal + ratio(principal, rate * count, 10000);
  check(
    Number.isSafeInteger(locked) && locked <= 99999999999,
    "Loan exceeds the supported amount.",
  );
  const emi =
    d.interest === "EMI" && rate
      ? Math.round(
          (principal * (rate / 10000)) / (1 - (1 + rate / 10000) ** -count),
        )
      : 0;
  let remaining = principal;
  const rows = [];
  for (let i = 1; i <= count; i++) {
    const split = (total) =>
      Math.floor((total * i) / count) - Math.floor((total * (i - 1)) / count);
    const interest = emi
      ? ratio(remaining, rate, 10000)
      : split(locked - principal);
    const capital = emi
      ? i === count
        ? remaining
        : Math.min(remaining, Math.max(0, emi - interest))
      : split(principal);
    remaining -= capital;
    rows.push({
      date: plus(d.start, i, d.frequency),
      principal: capital,
      interest,
      amount: capital + interest,
    });
  }
  return rows;
}
export const events = (db, kind) =>
  (db.office || []).filter((r) => r.kind === kind);
export const children = (db, record, type) =>
  events(db, type).filter((r) => +r.parent === record.id);
export function loanBalance(db, loan, today = dayKey(Date.now())) {
  const rows = loanSchedule(loan);
  for (const f of children(db, loan, "fee"))
    rows.push({
      date: f.date,
      principal: 0,
      interest: decimal(loan.fee),
      amount: decimal(loan.fee),
      lateFee: true,
    });
  const payments = children(db, loan, "repayment");
  let paid = payments.reduce((n, p) => n + decimal(p.amount), 0),
    principal = 0,
    interest = 0;
  for (const row of rows) {
    const received = Math.min(row.amount, paid);
    paid -= received;
    row.received = received;
    row.left = row.amount - received;
    row.state = !row.left ? "Paid" : row.date < today ? "Overdue" : "Pending";
    principal += Math.min(row.left, row.principal);
    interest += Math.max(0, row.left - row.principal);
  }
  return { rows, principal, interest, left: principal + interest };
}
export function splitExpense(d) {
  const amount = decimal(d.amount);
  const lines = d.members
    .split(/\n|,/)
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => v.split("=").map((x) => x.trim()));
  check(
    lines.length >= 2 &&
      lines.length <= 50 &&
      lines.every(
        (a) =>
          a.length === (d.split === "Equal" ? 1 : 2) &&
          a[0].length > 0 &&
          a[0].length <= 48,
      ) &&
      new Set(lines.map(([n]) => n.toLowerCase())).size === lines.length,
    "Enter 2–50 unique members, separated by commas or lines.",
  );
  check(
    lines.some(([n]) => n === d.payer),
    "Include the payer in the member list.",
  );
  const weights = lines.map((row) =>
    d.split === "Equal" ? 1 : decimal(row[1]),
  );
  const sum = weights.reduce((n, x) => n + x, 0);
  check(
    d.split === "Equal" || sum === (d.split === "Percentage" ? 10000 : amount),
    "Shares must total 100% or the exact expense.",
  );
  let pool = 0,
    used = 0;
  return lines.map(([member], i) => {
    pool += weights[i];
    const target = ratio(amount, pool, sum),
      share = target - used;
    used = target;
    return { member, share, net: (member === d.payer ? amount : 0) - share };
  });
}
export function groupBalance(db, group) {
  const balances = new Map();
  const add = (name, n) => balances.set(name, (balances.get(name) || 0) + n);
  for (const r of db.office || []) {
    if (r.group !== group) continue;
    if (r.kind === "expense")
      for (const x of splitExpense(r)) add(x.member, x.net);
    if (r.kind === "settlement") {
      add(r.from, decimal(r.amount));
      add(r.to, -decimal(r.amount));
    }
  }
  const owes = [],
    gets = [],
    suggestions = [];
  for (const [name, n] of balances)
    if (n) (n > 0 ? gets : owes).push({ name, amount: Math.abs(n) });
  for (const a of owes)
    for (const b of gets) {
      const amount = Math.min(a.amount, b.amount);
      if (!amount) continue;
      suggestions.push({ from: a.name, to: b.name, amount });
      a.amount -= amount;
      b.amount -= amount;
    }
  return { balances, suggestions };
}
export function journal(db, through = "9999-12-31") {
  const balances = new Map();
  for (const r of events(db, "journal")) {
    if (r.date > through) continue;
    const v = decimal(r.amount);
    balances.set(r.debit, (balances.get(r.debit) || 0) + v);
    balances.set(r.credit, (balances.get(r.credit) || 0) - v);
  }
  return balances;
}
export function analyze(db, from = "", through = "9999-12-31") {
  const out = {
    sales: 0,
    purchases: 0,
    tax: 0,
    discount: 0,
    expenses: 0,
    income: 0,
    cost: 0,
    missing: 0,
    payments: 0,
    received: 0,
    inflow: 0,
    outflow: 0,
    days: new Map(),
    categories: new Map(),
    products: new Map(),
    methods: new Map(),
    customers: new Map(),
    suppliers: new Map(),
  };
  const add = (map, k, n) => map.set(k, (map.get(k) || 0) + n);
  const rows = activeEntries(db),
    bills = new Map(rows.filter((t) => t.bill).map((t) => [t.bill, t]));
  for (const t of db.entries) {
    const date = dayKey(t.time);
    if (date < from || date > through) continue;
    out.inflow += Math.max(t.cash, 0);
    out.outflow += Math.max(-t.cash, 0);
    add(out.days, date, t.cash);
  }
  for (const t of rows) {
    const date = dayKey(t.time);
    if (date < from || date > through) continue;
    if (t.method === "Transfer") continue;
    const funds = t.cash + (t.funds || 0);
    if (t.cash) add(out.methods, "Cash", t.cash);
    if (t.wallet) add(out.methods, t.wallet, t.funds);
    if (t.bill || t.returnOf) {
      const b = t.bill ? t : bills.get(t.returnOf);
      if (!b) continue;
      const sign = t.bill ? 1 : -1,
        amount = t.bill ? invoiceTotal(t) : t.cash + t.delta;
      out.sales += amount;
      add(out.customers, b.name, amount);
      for (const [i, line] of (b.lines || []).entries()) {
        const qty = t.bill ? line.qty : t.quantities[i];
        if (!qty) continue;
        const share = (v) =>
          sign *
          ratio(v || 0, Math.round(qty * 1000), Math.round(line.qty * 1000));
        out.tax += share(line.tax);
        out.discount += share(line.discount);
        const p = out.products.get(line.key) || {
          qty: 0,
          sales: 0,
          cost: 0,
          unknown: false,
        };
        p.qty += sign * Math.round(qty * 1000);
        p.sales += share(lineTotal(line)) - share(line.tax);
        if (line.cost == null) {
          out.missing++;
          p.unknown = true;
        } else {
          const cost = sign * extended(qty, line.cost);
          out.cost += cost;
          p.cost += cost;
        }
        out.products.set(line.key, p);
      }
    } else if (t.purchase || t.supplierReturn) {
      const value = t.delta - t.cash;
      out.purchases += value;
      add(out.suppliers, t.name, value);
    } else if (t.party != null) {
      if (t.delta < 0) {
        out.payments += Math.abs(funds);
        if (funds > 0) out.received += funds;
      }
      if (["Discount", "Write-off"].includes(t.adjustment)) {
        if (db.parties[t.party].supplier) out.income -= t.delta;
        else {
          out.expenses -= t.delta;
          add(out.categories, t.adjustment, -t.delta);
        }
      }
    } else if (
      !["Loan", "Opening balance", "Internal", "Personal"].includes(t.category)
    ) {
      if (funds > 0) out.income += funds;
      if (funds < 0) {
        out.expenses -= funds;
        add(out.categories, t.category || "Misc", -funds);
      }
    }
  }
  out.profit = out.missing
    ? null
    : out.sales - out.tax - out.cost + out.income - out.expenses;
  return out;
}
export function alertsFor(db, stats, today = dayKey(Date.now())) {
  const result = [],
    near = plus(today, 3, "Daily");
  for (const p of stats.all) {
    if (p.archived || p.balance <= 0) continue;
    const due = p.promise || p.due;
    if (due && due <= near)
      result.push([
        p.name,
        due < today ? "Overdue" : "Due soon",
        due,
        "party:" + p.id,
      ]);
    if (p.limit && p.balance >= p.limit)
      result.push([p.name, "Credit limit reached", "", "party:" + p.id]);
  }
  for (const [i, p] of db.stock.entries()) {
    if (p.archived) continue;
    if (!p.qty || p.qty < (p.minimum ?? 5))
      result.push([
        p.name,
        !p.qty ? "Out of stock" : "Low stock",
        p.size || "",
        "product:" + i,
      ]);
    if (p.expiry && p.qty && p.expiry <= plus(today, 30, "Daily"))
      result.push([
        p.name,
        p.expiry < today ? "Expired" : "Expiring soon",
        p.expiry,
        "product:" + i,
      ]);
  }
  const month = today.slice(0, 7),
    spent = analyze(db, month + "-01", today).categories;
  for (const b of events(db, "budget"))
    if (
      b.month === month &&
      (spent.get(b.category) || 0) >=
        percent(decimal(b.amount), decimal(b.threshold))
    )
      result.push([b.category, "Budget limit", month, "desk:view:" + b.id]);
  for (const r of events(db, "follow"))
    if (
      r.date <= near &&
      r.status === "Scheduled" &&
      stats.all[r.party]?.balance > 0
    )
      result.push([
        stats.all[r.party].name,
        r.channel + " follow-up",
        r.date,
        "desk:view:" + r.id,
      ]);
  for (const r of events(db, "payment"))
    if (r.due && r.due <= near && !children(db, r, "confirm").length)
      result.push([
        r.reference,
        "Confirm clearance",
        r.due,
        "desk:view:" + r.id,
      ]);
  for (const r of events(db, "loan")) {
    const next = loanBalance(db, r, today).rows.find((x) => x.left);
    if (next && next.date <= near)
      result.push([r.name, "Loan installment", next.date, "desk:view:" + r.id]);
  }
  for (const t of events(db, "task"))
    if (t.date && t.date <= near && !children(db, t, "done").length)
      result.push([t.name, t.type, t.date, "desk:view:" + t.id]);
  return result;
}
