// Each form has one allowlisted contract shared by the device, import and
// command handler. Store immutable, shop-local records with stable references.
import {
  date,
  check,
  splitExpense,
  groupBalance,
  loanBalance,
  loanSchedule,
  children,
  events,
} from "./finance.js";
import { decimal } from "./pricing.js";
import { dayKey, addEntry, applyParty, cash } from "./ledger.js";
import { walletName, walletBalance } from "./books.js";
import { quantity, key } from "./units.js";

const name = ["Name"],
  amount = ["Amount", "money"],
  day = ["Date", "date"],
  category = ["Category"],
  note = ["Notes", "memo", true],
  account = ["Payment account", "wallet"],
  party = ["Account", "party"],
  reference = ["Reference", "text", true],
  from = ["From", "date"],
  through = ["Through", "date"];
export const forms = {
  loan: [
    "Record loan",
    {
      name,
      direction: ["Loan", ["Lent", "Borrowed"]],
      amount: ["Principal", "money"],
      start: ["Start date", "date"],
      frequency: ["Frequency", ["Monthly", "Daily", "Weekly", "Yearly"]],
      periods: ["Installments", "count"],
      interest: ["Interest", ["Interest-free", "Simple", "Compound", "EMI"]],
      rate: ["Rate per period (%)", "percent", true],
      fee: ["Late fee per overdue payment", "money", true],
      note,
    },
  ],
  repayment: [
    "Record repayment",
    { parent: ["Loan", "@loan"], amount, date: day, reference },
  ],
  fee: [
    "Record late fee",
    { parent: ["Loan", "@loan"], date: day, reference: ["Reason"] },
  ],
  expense: [
    "Split expense",
    {
      group: ["Group name"],
      name: ["Shared expense"],
      payer: ["Paid by"],
      amount,
      split: ["Split by", ["Equal", "Amounts", "Percentage"]],
      members: ["Members · Ali, Sara or Ali=60, Sara=40", "memo"],
      date: day,
    },
  ],
  settlement: [
    "Settle group balance",
    {
      group: ["Group name"],
      from: ["From member"],
      to: ["To member"],
      amount,
      date: day,
      note,
    },
  ],
  task: [
    "New task or event",
    {
      type: ["Type", ["Task", "Note", "Event", "Subscription", "Reminder"]],
      name: ["Title"],
      note,
      date: ["Due date", "date", true],
      clock: ["Time", "time", true],
      amount: ["Amount", "money", true],
    },
  ],
  done: ["Mark complete", { parent: ["Task", "@task"] }],
  budget: [
    "Set budget",
    {
      category,
      month: ["Month", "month"],
      amount: ["Monthly budget", "money"],
      threshold: ["Alert at (%)", "percent"],
    },
  ],
  target: [
    "New goal",
    {
      name,
      type: ["Measure", ["Savings", "Sales", "Collections", "Spending limit"]],
      amount: ["Target", "money"],
      from,
      through,
    },
  ],
  saving: [
    "Record savings progress",
    { parent: ["Goal", "@target"], amount, date: day, note },
  ],
  claim: [
    "Submit expense claim",
    { employee: ["Employee", "staff"], category, amount, date: day, note },
  ],
  approve: [
    "Review claim",
    {
      parent: ["Claim", "@claim"],
      decision: ["Decision", ["Approve and reimburse", "Reject"]],
      note,
    },
  ],
  bank: [
    "Add bank or wallet",
    {
      name: ["Account name", "wallet"],
      bank: ["Bank / provider"],
      branch: ["Branch", "text", true],
      last: ["Last four digits", "digits", true],
      amount: ["Opening deposit", "nonnegative"],
    },
  ],
  payment: [
    "Pending payment",
    {
      party,
      amount,
      wallet: account,
      reference: ["Cheque or payment reference"],
      date: day,
      due: ["Clearance date", "date", true],
    },
  ],
  confirm: [
    "Review payment",
    {
      parent: ["Payment", "@payment"],
      status: [
        "Verified outcome",
        ["Confirmed", "Bounced", "Failed", "Cancelled"],
      ],
      note,
    },
  ],
  reconcile: [
    "Reconcile account",
    {
      wallet: account,
      amount: ["Actual balance", "nonnegative"],
      date: day,
      reference,
      note,
    },
  ],
  shift: [
    "Open shift",
    {
      name: ["Cashier"],
      amount: ["Counted opening cash", "nonnegative"],
      note,
    },
  ],
  close: [
    "Close shift",
    {
      parent: ["Shift", "@shift"],
      amount: ["Physical cash counted", "nonnegative"],
      note,
    },
  ],
  chart: [
    "Add ledger account",
    {
      name,
      code: ["Account number"],
      type: [
        "Account type",
        ["Asset", "Liability", "Equity", "Revenue", "Expense"],
      ],
    },
  ],
  journal: [
    "Post journal entry",
    {
      date: day,
      debit: ["Debit account", "@chart"],
      credit: ["Credit account", "@chart"],
      amount,
      reference,
      note,
    },
  ],
  period: ["Lock financial period", { through, note: ["Reason", "memo"] }],
  follow: [
    "Log reminder or follow-up",
    {
      party,
      channel: ["Channel", ["WhatsApp", "SMS", "Email", "Phone", "In person"]],
      status: [
        "Outcome",
        [
          "Scheduled",
          "Sent manually",
          "Delivered",
          "No reply",
          "Promised payment",
        ],
      ],
      date: ["Follow-up date", "date"],
      note,
    },
  ],
  contact: [
    "Account preferences",
    {
      party,
      number: ["Account number", "text", true],
      whatsapp: ["WhatsApp", "phone", true],
      favorite: ["Favorite", "flag"],
      blocked: ["Block new credit", "flag"],
      promise: ["Promise to pay", "date", true],
      note,
    },
  ],
  branch: [
    "Add branch or warehouse",
    {
      name,
      address: ["Address", "text", true],
      manager: ["Manager", "text", true],
    },
  ],
  dispatch: [
    "Send stock",
    {
      product: ["Product", "stock"],
      from: ["From warehouse", "location"],
      to: ["To warehouse", "location"],
      qty: ["Quantity", "quantity"],
      note,
    },
  ],
  arrival: [
    "Confirm stock transfer",
    {
      parent: ["Shipment", "@dispatch"],
      status: ["Status", ["Received", "Returned to sender"]],
    },
  ],
  relocate: [
    "Transfer stock",
    {
      product: ["Product", "stock"],
      from: ["From warehouse", "location"],
      to: ["To warehouse", "location"],
      qty: ["Quantity", "quantity"],
      note,
    },
  ],
  count: [
    "Stock verification",
    {
      product: ["Product", "stock"],
      qty: ["Observed total", "quantity"],
      note: ["Reason for any adjustment", "memo"],
    },
  ],
  product: [
    "Edit product",
    {
      product: ["Product", "stock"],
      name: ["Product name"],
      mrp: ["Maximum retail price", "money", true],
      serial: ["Serial number", "text", true],
      made: ["Manufactured", "date", true],
      note: ["Description", "memo", true],
    },
  ],
  business: [
    "Business details",
    {
      description: ["Description", "memo", true],
      email: ["Email", "email", true],
      location: ["Location", "text", true],
      registration: ["Tax registration", "text", true],
      bank: ["Bank / IBAN", "text", true],
      payment: ["Payment link", "url", true],
      year: ["Financial year starts", "date", true],
      terms: ["Invoice terms", "memo", true],
      prefix: ["Invoice prefix", "text", true],
    },
  ],
  delivery: [
    "Record delivery",
    {
      party: ["Customer", "customer"],
      reference: ["Order number"],
      name: ["Delivery address", "memo"],
      date: ["Delivery date", "date"],
      tracking: ["Tracking number", "text", true],
      status: [
        "Status",
        ["Pending", "Packed", "Dispatched", "Delivered", "Cancelled"],
      ],
      note,
    },
  ],
  agent: [
    "Collection agent",
    {
      name,
      area: ["Area"],
      branch: ["Branch"],
      amount: ["Collection target", "money"],
      date: day,
    },
  ],
  collection: [
    "Record field collection",
    {
      parent: ["Agent", "@agent"],
      party: ["Customer", "customer"],
      amount,
      wallet: account,
      reference: ["Receipt reference"],
    },
  ],
  filter: [
    "Save search",
    {
      name,
      query: ["Search", "text", true],
      from: ["From", "date", true],
      through: ["Through", "date", true],
      minimum: ["Minimum", "nonnegative", true],
      maximum: ["Maximum", "nonnegative", true],
      method: ["Method", "text", true],
      category: ["Category", "text", true],
      type: [
        "Entry",
        [
          "All",
          "Cash in",
          "Cash out",
          "Credit",
          "Settlement",
          "Bill",
          "Purchase",
        ],
      ],
    },
  ],
  punch: [
    "Record time",
    {
      employee: ["Employee", "staff"],
      date: day,
      start: ["Check-in", "time"],
      end: ["Check-out", "time"],
      break: ["Break in minutes", "count", true],
      note,
    },
  ],
  request: [
    "Leave request",
    {
      employee: ["Employee", "staff"],
      from,
      through,
      note: ["Reason", "memo"],
    },
  ],
  leave: [
    "Decide leave",
    {
      parent: ["Request", "@request"],
      status: ["Decision", ["Paid leave", "Unpaid leave", "Rejected"]],
      note,
    },
  ],
};
export const latest = (db, type) => events(db, type).at(-1);
export const closedThrough = (db) => latest(db, "period")?.through || "";
export const profileOf = (db, id) =>
  events(db, "contact").findLast((x) => +x.party === id) || {};
// Legacy transfers were received immediately. A dispatch removes units
// from the source until one matching receipt or return is confirmed.
const moved = (r) => r.kind === "dispatch" || r.kind === "relocate";
export const where = (db, id) =>
  (db.office || []).filter((r) => moved(r) && +r.product === +id);
export function shipments(db) {
  const confirmations = new Map(
    events(db, "arrival").map((r) => [+r.parent, r]),
  );
  return (db.office || []).filter(moved).map((r) => {
    const result = confirmations.get(r.id);
    return {
      ...r,
      status:
        r.kind === "relocate" ? "Received" : result?.status || "In transit",
      confirmed: r.kind === "relocate" ? r.time : result?.time,
    };
  });
}
export function warehouses(db, id, moves = shipments(db)) {
  const totals = new Map([["Main", Math.round(db.stock[id].qty * 1000)]]);
  for (const b of events(db, "branch")) totals.set(b.name, 0);
  for (const t of moves) {
    if (+t.product !== +id || t.status === "Returned to sender") continue;
    const q = Math.round(Number(t.qty) * 1000);
    totals.set(t.from, totals.get(t.from) - q);
    if (t.status === "Received") totals.set(t.to, totals.get(t.to) + q);
  }
  return new Map([...totals].map(([k, v]) => [k, v / 1000]));
}
export function checkStock(db) {
  const moves = shipments(db);
  for (const id of new Set(moves.map((x) => +x.product)))
    check(
      [...warehouses(db, id, moves).values()].every((x) => x >= 0),
      "Insufficient stock here. Transfer stock back to Main before selling.",
    );
}
export function ledgerGuard(db, id) {
  check(!db.parties[id]?.archived, "Restore this account first.");
  check(
    profileOf(db, id).blocked !== "yes",
    "New credit is blocked for this account.",
  );
}
function value(db, v, type = "text", optional = false) {
  if (v == null || v === "") {
    check(optional || type === "flag", "Complete all required fields.");
    return "";
  }
  check(typeof v === "string" || typeof v === "number");
  v = String(v).replaceAll("\r\n", "\n").trim();
  check(
    v &&
      v.length <=
        (type === "memo"
          ? 500
          : type === "url"
            ? 300
            : type === "email"
              ? 120
              : 48) &&
      !/[\x00-\x09\x0b-\x1f]/.test(v) &&
      (!v.includes("\n") || type === "memo"),
  );
  if (Array.isArray(type)) check(type.includes(v));
  else if (type === "flag") check(v === "yes");
  else if (type === "money" || type === "percent" || type === "nonnegative") {
    const n = decimal(v);
    check(type !== "money" || n > 0, "Enter a positive amount.");
    check(type !== "percent" || n <= 10000, "Percentage cannot exceed 100.");
  } else if (type === "count")
    check(/^[1-9]\d{0,3}$/.test(v), "Enter a whole number.");
  else if (type === "quantity") quantity(v, "kg", true);
  else if (type === "wallet") return walletName(v);
  else if (type === "location")
    check(v === "Main" || events(db, "branch").some((b) => b.name === v));
  else if (type === "digits") check(/^\d{4}$/.test(v));
  else if (type === "phone") check(/^\+?[\d ()-]{7,20}$/.test(v));
  else if (type === "email") check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v));
  else if (type === "url")
    check(
      /^https:\/\/[^\s]+$/i.test(v) && new URL(v).protocol === "https:",
      "Enter an HTTPS link.",
    );
  else if (type === "date") date(v);
  else if (type === "month") date(v + "-01");
  else if (type === "time") check(/^([01]\d|2[0-3]):[0-5]\d$/.test(v));
  else if (
    type.startsWith("@") ||
    ["stock", "party", "customer", "staff"].includes(type)
  ) {
    check(/^(0|[1-9]\d*)$/.test(v));
    if (type.startsWith("@"))
      check(db.office?.[+v]?.kind === type.slice(1), "Choose a valid record.");
    else if (type === "party" || type === "customer")
      check(
        db.parties[v] && !(type === "customer" && db.parties[v].supplier),
        "Choose an account.",
      );
    else check(db[type][v], "Choose a valid record.");
  }
  return v;
}
function normalize(db, kind, values, id, time) {
  check(
    typeof kind === "string" &&
      Object.hasOwn(forms, kind) &&
      values &&
      typeof values === "object" &&
      !Array.isArray(values),
  );
  const fields = forms[kind][1],
    r = { kind, id, time };
  check(
    Object.keys(values).every((k) => Object.hasOwn(fields, k)),
    "Unexpected input.",
  );
  for (const [k, [, type, opt]] of Object.entries(fields))
    r[k] = value(db, values[k], type, opt);
  if (fields.from?.[1] === "date" && r.from && r.through)
    check(r.from <= r.through, "Check the date range.");
  return r;
}
function verify(db, r) {
  const parent = db.office?.[+r.parent],
    same = events(db, r.kind);
  const onlyOnce = () =>
    check(!children(db, parent, r.kind).length, "Already processed.");
  const amount = r.amount ? decimal(r.amount) : 0;
  switch (r.kind) {
    case "filter":
      if (r.maximum && r.minimum)
        check(
          decimal(r.maximum) >= decimal(r.minimum),
          "Check the amount range.",
        );
      break;
    case "journal":
      check(r.date <= dayKey(r.time), "Choose a posting date up to today.");
      check(r.debit !== r.credit, "Choose two different accounts.");
      break;
    case "loan":
      loanSchedule(r);
      break;
    case "repayment":
      check(
        amount <= loanBalance(db, parent).left && r.date >= parent.start,
        "Check the outstanding loan and payment date.",
      );
      break;
    case "fee":
      check(
        r.date <= dayKey(r.time) &&
          parent.fee &&
          loanBalance(db, parent, r.date).rows.filter(
            (s) => !s.lateFee && s.state === "Overdue",
          ).length > children(db, parent, "fee").length,
        "No eligible unpaid late fee.",
      );
      break;
    case "expense":
      splitExpense(r);
      break;
    case "settlement": {
      const { balances: b } = groupBalance(db, r.group);
      check(
        b.get(r.from) <= -amount && b.get(r.to) >= amount,
        "Payment exceeds a member’s balance.",
      );
      break;
    }
    case "budget":
      check(
        !same.some(
          (x) => key(r.category) === key(x.category) && x.month === r.month,
        ),
        "This category already has a budget.",
      );
      break;
    case "saving":
      check(
        parent.type === "Savings" &&
          r.date >= parent.from &&
          r.date <= parent.through,
        "Check the savings goal and date.",
      );
      break;
    case "period":
      check(
        r.through <= dayKey(r.time) && r.through > closedThrough(db),
        "Choose a later closing date up to today.",
      );
      break;
    case "chart":
    case "branch":
    case "bank":
      check(
        (r.kind !== "branch" || key(r.name) !== "main") &&
          (r.kind !== "bank" || key(r.name) !== "cash") &&
          !same.some(
            (x) => key(x.name) === key(r.name) || (r.code && x.code === r.code),
          ),
        "Choose a unique name and code.",
      );
      break;
    case "contact":
      if (r.number)
        check(
          !db.parties.some(
            (_, id) =>
              id !== +r.party &&
              key(profileOf(db, id).number) === key(r.number),
          ),
          "Account number in use.",
        );
      break;
    case "shift":
      check(
        !same.some((s) => !children(db, s, "close").length),
        "Close the current shift first.",
      );
      break;
    case "arrival":
      onlyOnce();
      break;
    case "dispatch":
    case "relocate":
      check(
        r.from !== r.to && quantity(r.qty, db.stock[r.product].unit) > 0,
        "Check location and available stock.",
      );
      break;
    case "payment":
    case "collection":
      check(r.reference.length <= 32, "Use a reference up to 32 characters.");
      check(
        !same.some((s) => key(s.reference) === key(r.reference)),
        "Payment reference already used.",
      );
      break;
    case "done":
    case "approve":
    case "confirm":
    case "close":
    case "leave":
      onlyOnce();
      break;
    case "punch":
      check(
        r.end > r.start && r.date <= dayKey(r.time),
        "Check working hours and date.",
      );
      break;
  }
}
export function officeCommand(db, { kind, values }) {
  const records = (db.office ??= []);
  const r = normalize(db, kind, values, records.length, Date.now());
  verify(db, r);
  const parent = records[+r.parent],
    amount = r.amount ? decimal(r.amount) : 0;
  const cashEntry = (name, category, delta, note, day) => {
    check(
      !day || day <= dayKey(r.time),
      "Future payments must be scheduled first.",
    );
    addEntry(db, {
      name,
      category,
      note,
      cash: delta,
      office: r.id,
      ...(day ? { time: Date.parse(day + "T00:00:00+05:00") } : {}),
    });
  };
  if (r.party !== undefined)
    check(!db.parties[r.party].archived, "Restore the account first.");
  if (r.product !== undefined)
    check(!db.stock[r.product].archived, "Restore the product first.");
  if (kind === "contact") {
    if (r.promise) db.parties[r.party].promise = r.promise;
    else delete db.parties[r.party].promise;
  }
  if (kind === "punch")
    check(
      !db.staff[r.employee].attendance?.[r.date],
      "Edit the existing attendance record instead.",
    );
  if (moved(r))
    check(
      quantity(r.qty, db.stock[r.product].unit) <=
        warehouses(db, r.product).get(r.from),
      "Insufficient stock at source.",
    );
  if (r.kind === "loan")
    cashEntry(
      r.name,
      "Loan",
      r.direction === "Lent" ? -amount : amount,
      "Loan principal",
      r.start,
    );
  if (r.kind === "repayment")
    cashEntry(
      parent.name,
      "Loan",
      parent.direction === "Lent" ? amount : -amount,
      "Loan repayment",
      r.date,
    );
  if (r.kind === "approve" && r.decision === "Approve and reimburse")
    cashEntry(
      db.staff[parent.employee].name,
      parent.category,
      -decimal(parent.amount),
      "Claim reimbursement",
    );
  if (r.kind === "bank") {
    check(
      ![...walletBalance(db).keys()].some((w) => key(w) === key(r.name)),
      "This bank account already has transactions.",
    );
    if (amount)
      addEntry(db, {
        name: r.name,
        method: "Digital",
        note: "Opening deposit",
        category: "Opening balance",
        wallet: r.name,
        funds: amount,
        office: r.id,
      });
  }
  if (["close", "shift", "reconcile"].includes(kind)) {
    r.expected =
      kind === "reconcile" ? (walletBalance(db).get(r.wallet) ?? 0) : cash(db);
  }
  if (
    (kind === "confirm" && r.status === "Confirmed") ||
    kind === "collection"
  ) {
    const item = kind === "confirm" ? parent : r;
    check(
      !db.parties[item.party].archived,
      "Restore the account before posting.",
    );
    check(
      !db.entries.some(
        (t) => t.reference === item.reference && t.party === +item.party,
      ),
      "Payment reference already used.",
    );
    applyParty(db, +item.party, decimal(item.amount), true, item.reference);
    const t = db.entries[0];
    t.reference = item.reference;
    t.office = r.id;
    if (item.wallet !== "Cash") {
      t.wallet = item.wallet;
      t.funds = t.cash;
      t.cash = 0;
      t.method = "Digital";
    }
  }
  if (kind === "reconcile")
    check(
      r.date === dayKey(r.time),
      "Reconcile the current balance using today's date.",
    );
  if (kind === "product") {
    const p = db.stock[r.product];
    check(
      !r.serial ||
        !db.stock.some((x) => x !== p && key(x.serial) === key(r.serial)),
      "Serial number already exists.",
    );
    check(
      !r.made || !p.expiry || r.made <= p.expiry,
      "Manufacture date is after expiry.",
    );
    Object.assign(p, {
      name: r.name,
      made: r.made,
      serial: r.serial,
      description: r.note,
      mrp: r.mrp ? decimal(r.mrp) : 0,
    });
  }
  if (kind === "count") {
    const p = db.stock[r.product],
      q = quantity(r.qty, p.unit, true);
    r.expected = p.qty;
    if (q !== p.qty)
      (p.moves ??= []).push({
        time: r.time,
        reason: "Physical count",
        note: r.note.slice(0, 80),
        qty: Math.round((q - p.qty) * 1000) / 1000,
      });
    p.qty = q;
  }
  if (kind === "punch") {
    const minutes = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
    const n = minutes(r.end) - minutes(r.start) - Number(r.break || 0);
    check(n > 0, "Check break minutes.");
    const person = db.staff[r.employee];
    (person.attendance ??= {})[r.date] = "Present";
    (person.hours ??= {})[r.date] = Math.round((n * 1000) / 60) / 1000;
    (person.overtime ??= {})[r.date] = 0;
  }
  if (kind === "leave" && r.status !== "Rejected") {
    const person = db.staff[parent.employee];
    check(
      Date.parse(parent.through) - Date.parse(parent.from) < 366 * 86400000,
      "Leave is limited to one year at a time.",
    );
    for (
      let n = Date.parse(parent.from);
      n <= Date.parse(parent.through);
      n += 86400000
    ) {
      const day = new Date(n).toISOString().slice(0, 10);
      check(!person.attendance?.[day], "Attendance already exists for " + day);
      (person.attendance ??= {})[day] = r.status;
    }
  }
  if (kind === "follow" && r.status === "Promised payment")
    db.parties[r.party].promise = r.date;
  records.push(r);
  // Keep enough space for one immutable resolution per open shipment.
  const pending = events(db, "dispatch").length - events(db, "arrival").length;
  check(
    records.length + pending <= 10000 &&
      new TextEncoder().encode(JSON.stringify(records)).length + pending * 128 <
        750000,
    "Export your books before adding more records.",
  );
}
export function restoreOffice(db, rows) {
  check(Array.isArray(rows) && rows.length <= 10000);
  db.office = [];
  for (const row of rows) {
    const { id, time, kind, expected, ...values } = row;
    check(
      id === db.office.length &&
        Number.isSafeInteger(time) &&
        time > 0 &&
        time <= 8640000000000000,
    );
    const r = normalize(db, kind, values, id, time);
    verify(db, r);
    if (["reconcile", "shift", "close", "count"].includes(kind)) {
      check(Number.isFinite(expected));
      r.expected = expected;
    } else check(expected === undefined);
    db.office.push(r);
  }
  checkStock(db);
  const pending = events(db, "dispatch").length - events(db, "arrival").length;
  check(
    db.office.length + pending <= 10000 &&
      new TextEncoder().encode(JSON.stringify(db.office)).length +
        pending * 128 <
        750000,
  );
}
