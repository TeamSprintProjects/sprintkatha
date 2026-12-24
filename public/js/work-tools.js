import { forms, warehouses } from "./office.js";
import {
  events,
  children,
  loanBalance,
  splitExpense,
  analyze,
} from "./finance.js";
import { tr } from "./language.js";
import { dayKey } from "./ledger.js";
import { walletBalance, wallets } from "./books.js";
import { decimal } from "./pricing.js";
import { productTitle } from "./units.js";
import { esc, row, go, pair, empty, btn } from "./ui.js";

const routes = {
  pos: ["bill scan:bill", "bill wallet", "held bill", "shift close tally"],
  sales: [
    "bill customers",
    "documents bills",
    "delivery returns",
    "periodReport analysis",
  ],
  purchases: [
    "suppliers stock intake",
    "suppliers intake",
    "supplierReturns",
    "periodReport",
  ],
  invoices: [
    "business documents",
    "bill",
    "documents business",
    "documents returns",
  ],
  inventory: [
    "stock product archived",
    "product inventory-report",
    "branch dispatch count",
    "watch inventory",
    "inventory-report stockCSV stockImport labels",
  ],
  storefront: ["catalog shareCatalog stock", "delivery", "customers loyalty"],
  ledger: [
    "choose cash-entry",
    "recurring task",
    "adjustment",
    "choose periodReport",
    "history activity",
  ],
  payments: [
    "payment confirm choose",
    "choose bills",
    "payment confirm",
    "reconcile wallet",
  ],
  reminders: ["message", "follow task", "follow"],
  cashbook: [
    "cash-entry transfer report",
    "tally shift close",
    "report periodReport",
  ],
  expenses: [
    "in out recurring",
    "budget",
    "claim approve",
    "periodReport analysis",
  ],
  banks: ["bank wallet", "transfer in out", "reconcile statementCSV"],
  loans: ["loan", "repayment fee", "loanBook"],
  personal: ["new in out wallet", "target saving budget", "task recurring"],
  groups: ["expense", "settlement", "groupBook"],
  customers: [
    "customer contact archived",
    "choose contact adjustment",
    "behavior",
    "customerImport contacts",
  ],
  suppliers: [
    "supplier contact archived",
    "chooseSupplier adjustment message",
    "periodReport suppliers",
  ],
  staff: [
    "staff-add staff team",
    "punch request leave present-all",
    "staff claim approve",
    "staffReport activity",
  ],
  portal: ["shareLedger", "message", "sharedLinks"],
  collections: ["agent", "collection"],
  dashboard: ["overview periodReport", "watch", "customize hide"],
  reports: [
    "periodReport analysis report",
    "behavior watch",
    "periodReport inventory-report consolidated",
    "filter ledgerCSV",
  ],
  assistant: ["insight", "voice:cash scan", "forecast"],
  calculators: ["math calc", "convertUnits", "tally", "dueDate"],
  planner: [
    "task calendar",
    "task calendar",
    "makeQR barcode labels share-card",
  ],
  search: ["findEntries search", "filter"],
  accounting: [
    "journal trial",
    "chart trial",
    "period periodReport",
    "activity consolidated",
  ],
  targets: ["target saving", "task watch"],
  account: ["welcome", "settings", "devices privacy"],
  business: ["setup business share-card", "business", "branch switch new"],
  alerts: ["watch", "alertsPref"],
  offline: ["pending sync", "pending"],
  backup: [
    "privateExport export",
    "customerImport supplierImport stockImport cashImport ledgerCSV",
    "privateImport import archived",
  ],
  security: ["privacy hide", "period activity devices", "switch recovery"],
  region: ["lang", "business setup"],
  preferences: [
    "customize settings",
    "defaults business",
    "business documents",
    "settings",
  ],
  plans: ["membership", "membership"],
  help: ["guide terms privacy-policy", "support"],
  integrations: ["connections", "activity"],
  admin: ["operator", "operator", "operator", "operator", "operator"],
};
const actions = {
  bill: "New bill",
  "scan:bill": "Scan product",
  cash: "Cash book",
  "cash-entry": "New cash entry",
  new: "New personal or business book",
  customer: "Add customer",
  supplier: "Add supplier",
  inventory: "Inventory",
  stock: "Add stock",
  "inventory-report": "Stock report",
  wallet: "Banks & wallets",
  transfer: "Transfer funds",
  report: "Cash report",
  in: "Cash in",
  out: "Cash out",
  customers: "Customers",
  suppliers: "Suppliers",
  bills: "Bills",
  staff: "Staff",
  team: "Staff access",
  "staff-add": "Add staff",
  "present-all": "Mark all present",
  labels: "QR labels",
  recurring: "Recurring payments",
  analysis: "Sales, gross profit, tax & aging",
  activity: "Activity",
  consolidated: "All businesses",
  contacts: "Contacts",
  scan: "Sprint Camera",
  "voice:cash": "Voice or text entry",
  hide: "Hide / show balances",
  customize: "Customize Home",
  calc: "Calculator",
  "share-card": "Business QR",
  search: "Search",
  settings: "Settings",
  welcome: "Sign in",
  devices: "Devices",
  switch: "Switch business",
  setup: "Business setup",
  pending: "Sync & recovery",
  sync: "Retry now",
  export: "Download records (JSON)",
  import: "Import records",
  recovery: "Backup & recovery",
  guide: "Help center",
  terms: "Terms",
  "privacy-policy": "Privacy policy",
};
export const commands = {
  barcode: "Generate EAN-13 barcode",
  shareCatalog: "Share catalog & take requests",
  held: "Resume held bill",
  tally: "Count cash",
  documents: "Invoice history & sharing",
  returns: "Return or correct a bill",
  periodReport: "Date range & comparison",
  intake: "Receive stock",
  supplierReturns: "Return to supplier",
  archived: "Archived records",
  watch: "Notification center",
  stockCSV: "Export inventory",
  stockImport: "Import products",
  catalog: "Product catalog",
  loyalty: "Member balances",
  choose: "Choose customer",
  chooseSupplier: "Choose supplier",
  adjustment: "Advance, credit note or write-off",
  history: "Transaction history",
  message: "Send a reminder",
  statementCSV: "Check bank statement",
  loanBook: "Loan statements",
  groupBook: "Group balances",
  behavior: "Payment behavior",
  customerImport: "Import customers",
  supplierImport: "Import suppliers",
  staffReport: "Attendance & payments",
  shareLedger: "Create shared ledger",
  sharedLinks: "Manage ledger links",
  overview: "Business summary",
  ledgerCSV: "Export transactions",
  insight: "Ask about my books",
  forecast: "Forecasts & stock suggestions",
  math: "Business calculators",
  convertUnits: "Currency & units",
  dueDate: "Calculate due date",
  calendar: "Tasks & calendar",
  makeQR: "Generate QR code",
  findEntries: "Filter entries",
  trial: "Trial balance",
  privacy: "Device lock",
  alertsPref: "Notification preferences",
  privateExport: "Encrypted backup",
  privateImport: "Restore encrypted backup",
  cashImport: "Import transactions",
  lang: "Language",
  defaults: "Entry defaults",
  membership: "Plan availability",
  support: "Prepare support request",
  connections: "Connection status",
  operator: "Administrator access",
};
export function linksFor(view) {
  return routes[view.area.id][view.index].split(" ").map((k) => {
    if (Object.hasOwn(forms, k)) return ["desk:new:" + k, forms[k][0]];
    if (Object.hasOwn(commands, k)) return ["desk:" + k, commands[k]];
    return [k, actions[k]];
  });
}
export function recordLabel(db, r) {
  if (["dispatch", "relocate"].includes(r.kind))
    return (
      productTitle(db.stock[r.product]) +
      " × " +
      r.qty +
      " · " +
      r.from +
      " → " +
      r.to +
      " · #" +
      (r.id + 1)
    );
  const person =
    r.party !== undefined
      ? db.parties[r.party]
      : r.employee !== undefined
        ? db.staff[r.employee]
        : null;
  const p = r.parent !== undefined ? db.office[+r.parent] : null;
  return [
    r.name ||
      person?.name ||
      db.stock[r.product]?.name ||
      r.category ||
      r.group ||
      p?.name ||
      r.reference ||
      r.date ||
      tr(forms[r.kind][0]),
    r.id + 1,
  ].join(" · #");
}
const relations = {
  dispatch: ["arrival"],
  loan: ["repayment", "fee"],
  expense: ["settlement"],
  target: ["saving"],
  claim: ["approve"],
  task: ["done"],
  payment: ["confirm"],
  shift: ["close"],
  request: ["leave"],
  agent: ["collection"],
};
function recordState(db, r) {
  for (const child of relations[r.kind] || []) {
    const x = children(db, r, child).at(-1);
    if (x)
      return (
        x.status ||
        x.decision ||
        { done: "Complete", close: "Closed" }[child] ||
        ""
      );
  }
  if (r.kind === "dispatch") return tr("In transit");
  return ["claim", "request", "payment"].includes(r.kind)
    ? "Pending"
    : r.status || r.type || "";
}
export function livePanel(view, { db, stats, money, hidden }) {
  const list = linksFor(view);
  const actions = list
    .map(([id, title], i) =>
      ["guide", "terms"].includes(id)
        ? '<a class="primary share" href="#' +
          id +
          '">' +
          esc(tr(title)) +
          "</a>"
        : btn(id, esc(tr(title)), i ? "secondary" : "primary"),
    )
    .join("");
  const kinds = list.flatMap(([id]) =>
    id.startsWith("desk:new:") ? [id.slice(9)] : [],
  );
  if (kinds.includes("dispatch")) kinds.push("relocate");
  const records = (db.office || [])
    .filter((x) => kinds.includes(x.kind))
    .reverse();
  const history = records
    .map((r) =>
      row(
        "desk:view:" + r.id,
        recordLabel(db, r),
        esc(
          [dayKey(r.time), tr(recordState(db, r))].filter(Boolean).join(" · "),
        ),
        r.amount ? money(decimal(r.amount)) : "",
      ),
    )
    .join("");
  const banner = hidden
    ? '<p class="quiet">' + esc(tr("Show balances to continue.")) + "</p>"
    : "";
  const info = {
    admin: "Administrative records require a verified platform owner session.",
    plans:
      "Paid subscriptions are not enabled. Existing business tools remain available.",
    integrations:
      "Connections reflect provider configuration. No credentials are entered here.",
    groups: "Group balances are separate from the shop’s cash.",
    accounting:
      "The manual journal is separate from automatically posted sales, purchases and payments.",
    assistant:
      "Calculations use your current business records and stay on this device.",
    payments: "Recording a payment does not move money at your bank.",
    loans:
      "Loan disbursements and repayments post to cash. Rates apply per installment period.",
    targets:
      "Savings progress tracks money set aside. It does not transfer funds.",
  }[view.area.id];
  const tail = hidden
    ? ""
    : kinds.length
      ? history || empty("No records found.")
      : summaryPanel(view, db, stats, money);
  return (
    '<div class="grid"><section class="card"><h2>' +
    esc(tr(view.panel.title)) +
    "</h2>" +
    banner +
    (info ? '<p class="quiet">' + esc(info) + "</p>" : "") +
    '<div class="page-actions">' +
    actions +
    '</div></section><section class="card"><h2>' +
    esc(tr(kinds.length ? "History" : "Overview")) +
    "</h2>" +
    tail +
    "</section></div>"
  );
}
function summaryPanel(view, db, stats, money) {
  const k = view.area.id;
  if (["inventory", "storefront"].includes(k))
    return (
      pair("Products", db.stock.length) +
      pair("Low stock", stats.low.length) +
      db.stock
        .filter((p) => !p.archived)
        .slice(0, 8)
        .map((p) => pair(productTitle(p), String(p.qty), true))
        .join("")
    );
  if (["banks", "payments", "cashbook", "pos"].includes(k))
    return [...walletBalance(db)]
      .map(([w, v]) => pair(w, money(v), true))
      .join("");
  if (["loans", "groups", "planner"].includes(k))
    return (
      events(db, k === "groups" ? "expense" : k === "planner" ? "task" : "loan")
        .slice(-10)
        .map((r) =>
          row("desk:view:" + r.id, recordLabel(db, r), dayKey(r.time)),
        )
        .join("") || empty("No records found.")
    );
  if (
    [
      "offline",
      "admin",
      "integrations",
      "account",
      "security",
      "help",
      "plans",
      "region",
      "preferences",
      "backup",
    ].includes(k)
  )
    return (
      pair("Business", esc(db.name || tr("Local business"))) +
      pair("Currency", esc(db.profile?.currency || "PKR")) +
      pair("Transactions", db.entries.length)
    );
  return (
    pair("Cash in hand", money(stats.cash)) +
    pair("To receive", money(stats.receivable)) +
    pair("To pay", money(stats.payable)) +
    pair("Customers", stats.customers.length) +
    pair("Suppliers", stats.suppliers.length)
  );
}
export function choices(db, type) {
  if (type === "location")
    return ["Main", ...events(db, "branch").map((r) => r.name)].map((s) => [
      s,
      s,
    ]);
  if (Array.isArray(type)) return type.map((v) => [v, tr(v)]);
  if (type.startsWith("@"))
    return events(db, type.slice(1)).map((r) => [r.id, recordLabel(db, r)]);
  const data =
    type === "staff" ? db.staff : type === "stock" ? db.stock : db.parties;
  return data.flatMap((p, i) =>
    p.archived || (type === "customer" && p.supplier)
      ? []
      : [[i, type === "stock" ? productTitle(p) : p.name + " · #" + (i + 1)]],
  );
}
export function choose(label, name, options, selected, optional = false) {
  return (
    "<label>" +
    esc(tr(label)) +
    '<select name="' +
    name +
    '" ' +
    (optional ? "" : "required") +
    ">" +
    (!options.length || optional ? '<option value="">—</option>' : "") +
    options
      .map(
        ([v, t]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (String(v) === String(selected) ? "selected" : "") +
          ">" +
          esc(t) +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
export function workForm(ctx, kind, seed = {}) {
  const { form, field, db, update } = ctx;
  const [title, fields] = forms[kind],
    today = dayKey(Date.now());
  let missing = "";
  const html = Object.entries(fields)
    .map(([k, [label, type = "text", opt]]) => {
      const value =
        seed[k] ??
        {
          threshold: "80",
          month: today.slice(0, 7),
          date: today,
          start: type === "date" ? today : "",
          from: type === "date" ? today.slice(0, 8) + "01" : "",
          through: today,
          rate: "0",
          wallet: "Cash",
          periods: "12",
        }[k] ??
        "";
      const attrs = opt ? "" : "required ";
      if (type === "flag")
        return (
          '<label><input type="checkbox" name="' +
          k +
          '" value="yes" ' +
          (value === "yes" ? "checked" : "") +
          ">" +
          esc(tr(label)) +
          "</label>"
        );
      if (type === "memo")
        return (
          "<label>" +
          esc(tr(label)) +
          '<textarea rows="3" maxlength="500" name="' +
          k +
          '" ' +
          attrs +
          ">" +
          esc(value) +
          "</textarea></label>"
        );
      if (type === "wallet")
        return (
          field(label, k, attrs + 'list="walletList" maxlength="32"', value) +
          '<datalist id="walletList">' +
          [...new Set([...walletBalance(db).keys(), ...wallets])]
            .map((s) => '<option value="' + esc(s) + '"></option>')
            .join("") +
          "</datalist>"
        );
      if (
        Array.isArray(type) ||
        type.startsWith("@") ||
        ["party", "customer", "stock", "staff", "location"].includes(type)
      ) {
        let items = choices(db, type);
        if (type === "@dispatch")
          items = items.filter(
            ([n]) =>
              String(n) === String(seed.parent) &&
              !children(db, db.office[n], "arrival").length,
          );
        if (!items.length) missing = label;
        return choose(label, k, items, value, opt);
      }
      const inputType = ["date", "time", "month", "url", "email"].includes(type)
        ? type
        : "text";
      const limit =
        type === "url"
          ? 300
          : type === "email"
            ? 120
            : k === "reference" && ["payment", "collection"].includes(kind)
              ? 32
              : 48;
      return field(
        label,
        k,
        attrs +
          'maxlength="' +
          limit +
          '" type="' +
          inputType +
          '" ' +
          (["money", "nonnegative", "quantity", "percent", "count"].includes(
            type,
          )
            ? 'inputmode="decimal"'
            : ""),
        value,
      );
    })
    .join("");
  if (missing)
    return ctx.show(
      tr(title),
      empty(tr(missing) + " · " + tr("No records found.")) +
        go("tools", "All tools"),
    );
  const info = {
    business:
      "Invoice terms and links appear on bills you share. Only use a payment link issued by your provider.",
    dispatch:
      "Stock leaves the source now. Open the shipment to confirm receipt or return.",
    arrival:
      "Confirm the physical receipt or return of this shipment. This can only be done once.",
    repayment:
      "This posts cash to the selected loan. The agreed schedule stays fixed on early repayment.",
    loan: "This posts the full principal to cash. Use a rate per period. EMI uses a reducing balance. Simple and compound loans use fixed scheduled interest.",
    expense:
      "Enter each member once, including the payer. Use a comma or new line between members.",
    confirm:
      "Only confirm money you have independently verified. Confirmation posts to the account once.",
    approve: "Approving the claim records a cash reimbursement immediately.",
    period:
      "This permanently blocks new and backdated entries through this date. Save a backup before closing.",
    reconcile:
      "The difference compares the statement amount with the current book balance. No automatic adjustments.",
    collection:
      "Record only funds collected and verified. This reduces the customer’s balance.",
    count:
      "This changes the total recorded quantity. Differences will be logged.",
    contact:
      "These settings apply to the selected party. Opening an account’s preferences from its detail page loads the current values.",
  }[kind];
  form(
    title,
    html,
    "Save",
    async (values) => {
      if (
        ["period", "dispatch", "arrival"].includes(kind) &&
        !confirm(tr(info))
      )
        return;
      if (
        kind === "approve" &&
        values.decision === "Approve and reimburse" &&
        !confirm(info)
      )
        return;
      return update("office", { kind, values }, "Saved");
    },
    info,
  );
}
export function detailRecord(ctx, id) {
  const { db, money, show } = ctx,
    r = db.office[id];
  const [title, fields] = forms[r.kind];
  let html = "";
  for (const [k, [label, type = "text"]] of Object.entries(fields)) {
    const v = r[k];
    if (v === "") continue;
    const lookup =
      typeof type === "string" &&
      (type.startsWith("@") ||
        ["party", "customer", "staff", "stock"].includes(type));
    const text = lookup
      ? choices(db, type).find(([id]) => String(id) === v)?.[1] ||
        "#" + (+v + 1)
      : v;
    html += pair(
      label,
      ["money", "nonnegative"].includes(type) ? money(decimal(v)) : esc(text),
    );
  }
  if (["reconcile", "shift", "close"].includes(r.kind))
    html +=
      pair("Expected", money(r.expected)) +
      pair("Shortage / excess", money(decimal(r.amount) - r.expected, true));
  if (r.kind === "loan") {
    const b = loanBalance(db, r);
    html +=
      pair("Outstanding principal", money(b.principal)) +
      pair("Interest and fees", money(b.interest)) +
      pair("Outstanding", money(b.left)) +
      b.rows
        .map((s) =>
          pair(
            s.date + " · " + s.state,
            money(s.received) + " / " + money(s.amount),
          ),
        )
        .join("");
  }
  if (r.kind === "expense") {
    html +=
      splitExpense(r)
        .map((x) => pair(x.member, money(x.share), true))
        .join("") + go("desk:groupBook", "Group balances");
  }
  if (r.kind === "target") {
    const a = analyze(db, r.from, r.through);
    const n =
      r.type === "Sales"
        ? a.sales
        : r.type === "Collections"
          ? a.received
          : r.type === "Spending limit"
            ? a.expenses
            : children(db, r, "saving").reduce(
                (n, v) => n + decimal(v.amount),
                0,
              );
    html += pair(
      "Progress",
      money(n) + " · " + ((100 * n) / decimal(r.amount)).toFixed(1) + "%",
    );
  }
  if (r.kind === "budget") {
    const spent =
      analyze(db, r.month + "-01", r.month + "-31").categories.get(
        r.category,
      ) || 0;
    html +=
      pair("Spent", money(spent)) +
      pair("Remaining", money(decimal(r.amount) - spent, true));
  }
  if (r.product !== undefined)
    html += [...warehouses(db, +r.product)]
      .map(([name, q]) => pair(name, q, true))
      .join("");
  if (r.kind === "dispatch")
    html += pair("Status", esc(tr(recordState(db, r))));
  if (r.kind === "count")
    html +=
      pair("Previous quantity", String(r.expected)) +
      pair(
        "Difference",
        String(Math.round((+r.qty - r.expected) * 1000) / 1000),
      );
  if (r.kind === "agent")
    html += pair(
      "Collected",
      money(
        children(db, r, "collection").reduce(
          (n, p) => n + decimal(p.amount),
          0,
        ),
      ),
    );
  if (r.kind === "filter") html += go("desk:apply:" + id, "Show results");
  for (const child of relations[r.kind] || []) {
    const completed = children(db, r, child);
    if (
      !completed.length ||
      ["repayment", "fee", "saving", "collection", "settlement"].includes(child)
    )
      html += go("desk:new:" + child + ":" + id, forms[child][0]);
    html += completed
      .map((x) =>
        row(
          "desk:view:" + x.id,
          recordLabel(db, x),
          x.status || x.decision || dayKey(x.time),
          x.amount ? money(decimal(x.amount)) : "",
        ),
      )
      .join("");
  }
  show(tr(title) + " #" + (id + 1), html + go("print", "Print / Save PDF"));
}
