import {
  invoicePanel,
  bindInvoice,
  customInvoice,
  invoiceHistory,
  openInvoice,
} from "./invoices.js";
import { saleDocument } from "./invoice-render.js";
import { hasGuestBooks, linkGuest } from "./link-guest.js";
import { teamDesk } from "./team.js";
import { qr } from "./access.js";
import { desk, prefKey } from "./desk.js";
import { profileOf, latest } from "./office.js";
import { protect } from "./screen-lock.js";
import { openBackup } from "./encrypted.js";
import { workspace, workspaceLinks } from "./workspace.js";
import { outputDocument, printTools, permit } from "./documents.js";
import * as queue from "./pending.js";
import {
  customize,
  displaySettings,
  renderHome,
  visible,
} from "./customize.js";
import { changeLanguage, entryLabel, language, tr } from "./language.js";
import { voiceEntry, recurring, upcoming } from "./entry-tools.js";
import {
  bookScreens,
  plans,
  pick,
  freeChoice,
  walletField,
  overrideBox,
  billPayments,
} from "./book-forms.js";
import {
  points,
  categories,
  invoiceTotal,
  creditBills,
  payTypes,
  statuses,
  splitPayment,
} from "./books.js";
import {
  stockEditor,
  adjustment,
  stockMetrics,
  priceAttrs,
  expiring,
} from "./stock-fields.js";
import { productTitle, searchable, lowStock, moveQuantity } from "./units.js";
import { billPrice, lineTotal } from "./pricing.js";
import { billFilters, billRow, matchesBill, receipt } from "./bills.js";
import { directory, moreMenu, findTool } from "./extras.js";
import { stockIndex } from "./extract.js";
import { tools, scanButton } from "./scan-tools.js";
import { DAY, dayKey, history, summary, toPaisa } from "./ledger.js";
import {
  connected,
  switchShop,
  load,
  loadPreferred,
  preference,
  request,
} from "./session.js";
import { restore, reversedNumbers } from "./commands.js";
import {
  actions,
  bindGraph,
  btn,
  empty,
  esc,
  face,
  fmt,
  go,
  graph,
  heading,
  icon,
  renderLayout,
  match,
  menu,
  pair,
  row,
  shortDate,
  tile,
  timeOf,
  title,
  tool,
} from "./ui.js";
import {
  library,
  selectedTool,
  toolDetail,
  bindKit,
  kitMatches,
  metricTiles,
  relatedTools,
  appearanceSettings,
} from "./toolkit.js";
import { calculator } from "./calculator.js";

const $ = (s) => document.querySelector(s);
const root = $("#root"),
  modal = $("#modal"),
  channel =
    typeof BroadcastChannel === "function"
      ? new BroadcastChannel("sk-session")
      : null;
let state,
  busy = false,
  sequence = 0,
  polling = false,
  syncAgain = false,
  syncVersion = 0,
  refreshAfterClose = false,
  syncIssue = "";
let db,
  stats,
  series,
  period = 7,
  page,
  filter = "All",
  timer,
  cart = {},
  billAccount = "",
  query = "";
function fieldError(input, text) {
  input.closest("details")?.setAttribute("open", "");
  const form = input.form;
  if (!form) return;
  const label = input.closest("label") || input;
  const id = "problem-" + Array.from(form.elements).indexOf(input);
  let line = form.querySelector("#" + id);
  if (!line) {
    line = document.createElement("span");
    line.id = id;
    line.className = "field-error";
    line.setAttribute("role", "alert");
    label.after(line);
  }
  line.textContent = text;
  input.setAttribute("aria-invalid", "true");
  input.setAttribute("aria-describedby", id);
  input.addEventListener(
    "input",
    () => {
      line.remove();
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
    },
    { once: true },
  );
  input.focus();
}
modal.addEventListener(
  "invalid",
  (e) => {
    e.preventDefault();
    fieldError(
      e.target,
      tr(
        e.target.validity.valueMissing
          ? "This field is required."
          : "Check this value.",
      ),
    );
  },
  true,
);
function message(text) {
  clearTimeout(timer);
  $("#toast").textContent = tr(text);
  timer = setTimeout(() => ($("#toast").textContent = ""), 3200);
}
function current() {
  db = state.businesses[state.active];
  stats = summary(db);
  stats.reversed = reversedNumbers(db);
  stats.indices = new Map(db.entries.map((t, i) => [t, i]));
  series =
    page === "reports" || (page === "home" && visible("trend"))
      ? history(db, period)
      : [];
}
function lock(value) {
  busy = value;
  root.inert = modal.inert = value;
  if (value) message("Saving…");
  else message("");
}
function signOut(reason) {
  queue.forgetDrafts();
  sequence++;
  refreshAfterClose = false;
  modal.close();
  modal.innerHTML = "";
  state = db = stats = series = null;
  document.querySelector("#print-sheet")?.remove();
  cart = {};
  billAccount = "";
  setSyncIssue(null);
  root.replaceChildren();
  if (reason) message(reason);
  window.history.replaceState(null, "", "/#login");
  location.reload();
}
async function update(
  action,
  data,
  notice = "",
  destination = "",
  keepOpen = false,
) {
  if (busy) return;
  sequence++;
  lock(true);
  try {
    if (!state?.user) return signOut();
    if (action === "hide") {
      state.hidden = !state.hidden;
      preference("hidden." + state.user.id, state.hidden);
    } else if (action === "seen") {
      db.seen = data.count;
      preference("seen." + db.id, data.count);
    } else {
      const result =
        action === "switch"
          ? await switchShop(state.user, state.businesses[data.index].id)
          : await queue.submit(
              {
                user: state.user.id,
                shop: db.id,
                revision: db.revision,
                action,
                data,
              },
              db,
            );
      if (!result) {
        modal.close();
        lock(false);
        showSyncStatus();
        message(tr("Pending confirmation"));
        return;
      }
      if (!result.user || result.user.id !== state.user.id) {
        lock(false);
        return signOut("Sign in again to continue.");
      }
      state = connected(result);
      setSyncIssue(null);
      channel?.postMessage("refresh");
    }
    if (!keepOpen) modal.close();
    if (destination) navigate(destination);
    else render();
    lock(false);
    if (notice)
      message(
        tr(notice) +
          (state.temporary ? " " + tr("· Temporary session only") : ""),
      );
    return true;
  } catch (e) {
    if (state.user && e.uncertain) {
      message("Checking whether your change was saved…");
      const notice = await checkSave(e);
      lock(false);
      if (notice) error(notice);
      return;
    }
    lock(false);
    if (state.user && [401, 403, 404].includes(e.status))
      return signOut("Sign in again to continue.");
    if (e.status === 409) {
      modal.close();
      await sync();
    }
    error(e.message);
  } finally {
    if (busy) lock(false);
  }
}

function showSyncStatus() {
  const pending = $("#pending-status");
  if (pending) {
    pending.hidden = !queue.pendingCount();
    pending.querySelector("span").textContent =
      "1 · " + tr("Pending confirmation");
    pending.querySelector("button").textContent = tr("Review");
  }
  const box = $("#sync-status");
  if (!box) return;
  box.hidden = !syncIssue;
  if (!syncIssue) return;
  box.querySelector("span").textContent = tr(syncIssue);
  const button = box.querySelector("button");
  button.disabled = polling;
  button.textContent = tr(polling ? "Checking…" : "Retry now");
}
function setSyncIssue(error) {
  syncIssue = !error
    ? ""
    : error.offline
      ? "You’re offline. Your saved records will refresh when you reconnect."
      : error.temporary
        ? "Couldn’t refresh your records. We’ll try again automatically."
        : error.message;
  showSyncStatus();
}

// A command can reach D1 even if the connection breaks before its reply.
// Only read the latest revision. Never resend a financial entry automatically.
async function checkSave(error) {
  setSyncIssue(error);
  if (error.offline)
    return "You’re offline. Save not confirmed. Reconnect and check your records before trying again.";
  try {
    const fresh = await load(db.id, db.revision);
    if (!fresh.user || fresh.user.id !== state.user.id) {
      signOut();
      return "Sign in and check your records before retrying.";
    }
    setSyncIssue(null);
    if (fresh.shop || fresh.shops.length !== state.businesses.length) {
      state = connected(fresh, state);
      modal.close();
      render();
      return "Records changed. Check the latest entries before trying again.";
    }
    return "We couldn’t confirm the save. Check your records before trying again.";
  } catch (e) {
    setSyncIssue(e);
    return error.message;
  }
}

async function sync() {
  if (
    root.hidden ||
    !state?.user ||
    busy ||
    document.hidden ||
    $(".camera-panel")
  )
    return;
  if (polling) {
    // Coalesce simultaneous focus and visibility events. A command or
    // another tab can still require a newer read after this one finishes.
    if (syncVersion !== sequence || syncIssue) syncAgain = true;
    return;
  }
  const stamp = sequence;
  syncVersion = stamp;
  polling = true;
  showSyncStatus();
  try {
    let result;
    try {
      result = await load(db.id, db.revision);
    } catch (error) {
      if (stamp !== sequence) return;
      if (error.status === 401) return signOut("Your session ended.");
      if (error.status === 404) return signOut("Your account changed.");
      setSyncIssue(error);
      return;
    }
    if (stamp !== sequence) return;
    if (!result.user || result.user.id !== state.user.id)
      return signOut("Your session ended.");
    setSyncIssue(null);
    if (modal.open) {
      refreshAfterClose ||= !!result.shop;
      return;
    }
    const changed =
      !!result.shop ||
      state.hidden !== (preference("hidden." + state.user.id) === "true");
    state = connected(result, state);
    if (changed) {
      render();
      message("Updated from another device");
    }
  } finally {
    polling = false;
    showSyncStatus();
    if (syncAgain) {
      syncAgain = false;
      void sync();
    }
  }
}
let starting = false;
export async function start() {
  if (state || starting || root.hidden) return;
  starting = true;
  root.replaceChildren();
  let result;
  try {
    result = await loadPreferred();
    if (root.hidden) return;
    if (result.owner) {
      location.replace("#owner");
      return;
    }
    if (!result.user) {
      location.replace("#login");
      return;
    }
    state = connected(result);
  } catch (e) {
    root.innerHTML =
      '<section class="card unavailable"><h2>Sprint Katha</h2><p class="notice">' +
      esc(tr(e.message)) +
      "</p>" +
      btn("retry", "Retry", "primary") +
      '<a class="link" href="#login">' +
      tr("Back to sign in") +
      "</a>" +
      "</section>";
    return;
  } finally {
    starting = false;
  }
  refresh();
}
if (channel)
  channel.onmessage = (e) => {
    if (e.data === "session") location.reload();
    else if (polling) syncAgain = true;
    else sync();
  };
window.addEventListener("focus", sync);
window.addEventListener("online", () => {
  if (!root.hidden && !state && root.querySelector('[data-action="retry"]'))
    void start();
  else void sync();
});
window.addEventListener("offline", () => {
  if (state?.user && !navigator.onLine) setSyncIssue({ offline: true });
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void sync();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
setInterval(sync, 30000);
const currency = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const currencyCode = () => db?.profile?.currency || "PKR";
const unit = () => (currencyCode() === "PKR" ? "Rs" : currencyCode());
function money(n, sign = false) {
  const prefix = n < 0 ? "− " : sign && n > 0 ? "+ " : "";
  return (
    '<span class="money">' +
    (state.hidden
      ? "••••••"
      : prefix +
        "<small>" +
        esc(tr(unit())) +
        "</small> " +
        currency.format(Math.abs(n) / 100)) +
    "</span>"
  );
}
const amount = (n, sub = "", cls = "", sign = false) =>
  '<span class="amount ' +
  cls +
  '">' +
  money(n, sign) +
  (sub ? "<small>" + esc(tr(sub)) + "</small>" : "") +
  "</span>";
const primary = (a, t, s = "plus") =>
  btn(a, icon(s, 18) + esc(tr(t)), "primary");
const card = (name, body, control = "") =>
  '<section class="card">' + title(tr(name), control) + body + "</section>";
const modeLabel = () =>
  state.user
    ? (db.name ? tr("Saved to") + " " + db.name : tr("Saved to your account")) +
      " · " +
      state.user.email
    : state.temporary
      ? "Only available until you close this tab"
      : "Saved only in this browser";
const dueLabel = (p) =>
  p.due && p.balance
    ? tr("Due") + " " + shortDate(Date.parse(p.due + "T12:00:00+05:00"))
    : "";
const openBalance = (p) =>
  tr(
    p.balance < 0
      ? "Advance"
      : p.balance
        ? p.supplier
          ? "To pay"
          : "To receive"
        : "Settled",
  );
function partyRow(p, overdue = false) {
  const late = stats.overdue.includes(p);
  const sub = late
    ? Math.round((Date.parse(dayKey(Date.now())) - Date.parse(p.due)) / DAY) +
      tr("d overdue")
    : p.phone ||
      dueLabel(p) ||
      (p.last
        ? tr("Last entry") + " · " + shortDate(p.last)
        : tr("Opening balance"));
  return row(
    "party:" + p.id,
    p.name,
    sub,
    amount(
      p.balance,
      overdue ? "" : openBalance(p),
      late && !overdue ? "bad" : "",
    ) + (overdue ? icon("arrow-up-right", 16) : ""),
    overdue ? "" : face(p.name, p.id),
  );
}
function isReversed(t) {
  return stats.reversed.has(db.entries.length - stats.indices.get(t));
}
function transaction(t) {
  const stamp =
    dayKey(t.time) === dayKey(Date.now())
      ? timeOf(t.time).toLowerCase()
      : shortDate(t.time);
  const split = t.bill && (t.funds || t.delta);
  const val = t.bill
    ? invoiceTotal(t)
    : t.purchase || t.supplierReturn
      ? t.delta - t.cash
      : t.returnOf
        ? t.cash + t.delta
        : t.cash || t.funds || t.delta;
  return row(
    "entry:" + stats.indices.get(t),
    t.name,
    entryLabel(t) +
      (t.wallet ? " · " + t.wallet : "") +
      (t.category ? " · " + tr(t.category) : "") +
      (isReversed(t) ? " · " + tr("Reversed") : ""),
    '<span class="method">' +
      esc(tr(t.method)) +
      "</span>" +
      amount(
        val,
        stamp,
        t.cash && !split ? (val > 0 ? "good" : "bad") : "accent",
        !!t.cash && !split,
      ),
    face(t.name, t.party ?? 4),
  );
}
const recent = (limit = 4) =>
  db.entries.slice(0, limit).map(transaction).join("") ||
  empty("Your first entry will appear here.");
function trend() {
  const change = state.hidden
    ? ""
    : stats.net === 0
      ? '<span class="quiet">' + tr("No change today") + "</span>"
      : `<span class="${stats.net < 0 ? "bad" : "good"}">${icon(stats.net < 0 ? "trending-down" : "trending-up", 17)}${money(stats.net, true)} ${tr("today")}</span>`;
  const chart =
    !state.hidden && !db.entries.length
      ? '<div class="plot empty">' +
        icon("chart-no-axes-combined", 24) +
        tr("Your cash history will appear here.") +
        "</div>"
      : graph(series, state.hidden);
  return `<section class="card trend"><div class="section"><span>${tr("Cash in hand")}</span>${btn("period", tr("Last " + period + " days") + icon("chevron-down", 15), "period")}</div>
    <div class="fig">${money(stats.cash)}${change}</div>${chart}</section>`;
}
function khata() {
  const sections = [
    ["customers", "To receive", stats.customers, stats.receivable, "green"],
    ["suppliers", "To pay", stats.suppliers, stats.payable, "red"],
  ];
  const rows = sections
    .map(([id, name, list, n, color]) => {
      const count = list.filter((x) => x.balance > 0).length;
      return row(
        id,
        tr(name),
        count + " " + tr(count === 1 ? id.slice(0, -1) : id),
        money(n),
        tile(id === "customers" ? "arrow-down-left" : "arrow-up-right", color),
        "sumrow",
      );
    })
    .join("");
  const total = stats.receivable + stats.payable;
  return (
    rows +
    (state.hidden
      ? ""
      : '<div class="ratio ' +
        (total ? "" : "zero") +
        '"><i style="width:' +
        (total ? (stats.receivable * 100) / total : 0) +
        '%"></i></div>')
  );
}
function renderBill(t) {
  return billRow(t, stats.indices.get(t), isReversed(t), money);
}
function recentBills() {
  const recent = [];
  for (const t of db.entries) {
    if (t.bill) recent.push(renderBill(t));
    if (recent.length === 2) break;
  }
  return `<section class="card recent-bills">
    ${title(tr("Recent bills"), go("bills", "All bills"))}
    ${
      recent.length
        ? '<div class="bill-preview">' + recent.join("") + "</div>"
        : '<div class="first-bill"><p>' +
          tr("No sales recorded yet.") +
          "</p>" +
          primary("bill", "New bill") +
          "</div>"
    }
  </section>`;
}
const overview = () => [
  ["Cash in hand", money(stats.cash)],
  ["To receive", money(stats.receivable)],
  ["To pay", money(stats.payable)],
  ["Customers", stats.customers.length],
  ["Suppliers", stats.suppliers.length],
];
const upcomingRow = (r) =>
  row(
    "repeat:" + r.number,
    r.t.name,
    tr(r.status) + " · " + r.due,
    money(Math.abs(r.t.cash || r.t.funds)),
  );
function dashboard() {
  const panels = [
    ["trend", trend],
    [
      "summary",
      () =>
        '<section class="card summary">' +
        title(
          tr("Khata summary"),
          tool("reports", "arrow-up-right", "View reports"),
        ) +
        khata() +
        "</section>",
    ],
    ["bills", recentBills],
    [
      "entries",
      () => card("Recent transactions", recent(), go("cash", "View all")),
    ],
    [
      "overdue",
      () =>
        card(
          "Overdue",
          stats.overdue
            .slice(0, 3)
            .map((x) => partyRow(x, true))
            .join("") || empty("No overdue customers", "circle-check"),
          go("reminders", "View all"),
        ),
    ],
    [
      "overview",
      () =>
        card(
          "Business overview",
          metricTiles(overview()),
          tool("reports", "arrow-up-right", "View reports"),
        ),
    ],
    [
      "upcoming",
      () =>
        card(
          "Upcoming payments",
          upcoming(db).slice(0, 3).map(upcomingRow).join("") ||
            empty("You’re all caught up", "circle-check"),
          tool("recurring", "arrow-up-right", "Recurring payments"),
        ),
    ],
    [
      "low",
      () =>
        card(
          "Stock alerts",
          lowRows(3) || empty("No low-stock items"),
          go("inventory", "View all"),
        ),
    ],
  ];
  const content = panels
    .filter(([key]) => visible(key))
    .map(([, draw]) => draw())
    .join("");
  return content ? '<div class="grid home-grid">' + content + "</div>" : "";
}
function counts(items) {
  return (
    '<div class="counts">' +
    items
      .map(
        ([label, val, col]) =>
          '<div class="card"><p>' +
          esc(tr(label)) +
          '</p><strong class="' +
          (col || "") +
          '">' +
          val +
          "</strong></div>",
      )
      .join("") +
    "</div>"
  );
}
function lists() {
  const q = query.trim();
  let rows = [];
  if (page === "customers" || page === "suppliers") {
    rows = stats[page]
      .filter((p) => !p.archived)
      .sort((a, b) =>
        filter === "Highest"
          ? b.balance - a.balance
          : filter === "Lowest"
            ? a.balance - b.balance
            : filter === "Name"
              ? a.name.localeCompare(b.name)
              : (b.last || b.created || 0) - (a.last || a.created || 0),
      )
      .filter(
        (p) =>
          match(
            [
              p.name,
              p.phone,
              p.secondary,
              p.business,
              p.tag,
              p.city,
              profileOf(db, p.id).number,
            ].join(" "),
            q,
          ) &&
          (filter === "All" ||
            (filter === "Settled" && !p.balance) ||
            (filter === "Open" && p.balance) ||
            (filter === "VIP" && p.tag?.toLowerCase() === "vip") ||
            ["Highest", "Lowest", "Name"].includes(filter) ||
            (filter === "Overdue" &&
              p.due &&
              p.due < dayKey(Date.now()) &&
              p.balance)),
      )
      .sort(
        (a, b) =>
          Number(profileOf(db, b.id).favorite === "yes") -
          Number(profileOf(db, a.id).favorite === "yes"),
      )
      .map((p) => partyRow(p));
  } else if (page === "bills") {
    rows = db.entries
      .filter((t) => t.bill && matchesBill(t, q, filter, isReversed(t)))
      .map(renderBill);
    if (!rows.length)
      return empty(
        q || filter !== "All"
          ? "No matching bills"
          : "Your first sale will appear here.",
        "receipt-text",
      );
  } else if (page === "cash") {
    rows = db.entries
      .filter(
        (t) =>
          match(
            [
              t.name,
              t.note,
              t.description,
              t.category,
              t.wallet,
              t.method,
              t.reference,
              dayKey(t.time),
            ].join(" "),
            q,
          ) &&
          (filter === "All" ||
            (filter === "Cash in" && t.cash > 0) ||
            (filter === "Cash out" && t.cash < 0) ||
            (filter === "Credit" && t.delta > 0) ||
            (filter === "Digital" && t.wallet)),
      )
      .map(transaction);
  } else if (page === "inventory") {
    rows = db.stock
      .map((p, i) =>
        !p.archived &&
        match(searchable(p), q) &&
        (filter === "All" ||
          (filter === "Low stock" ? lowStock(p) : expiring(p)))
          ? row(
              "product:" + i,
              productTitle(p),
              p.qty +
                " " +
                tr("in stock") +
                (p.expiry ? " · " + tr("Expiry") + " " + p.expiry : ""),
              amount(p.price, "Per unit", lowStock(p) ? "bad" : ""),
              tile("package", lowStock(p) ? "orange" : "violet"),
            )
          : "",
      )
      .filter(Boolean);
  }
  if (q || filter !== "All")
    return rows.join("") || empty("No matching entries");
  const prompts = {
    customers: "Use the + button to add your first customer.",
    suppliers: "No suppliers added yet.",
    inventory: "Add stock to start your inventory.",
    cash: "Your first transaction will appear here.",
  };
  return rows.join("") || empty(prompts[page]);
}
function listPage() {
  let metrics,
    control = "",
    tabs = [],
    label;
  if (page === "customers" || page === "suppliers") {
    const clients = page === "customers",
      people = stats[page];
    label = clients ? "Customer khata" : "Supplier khata";
    if (!clients) control = primary("supplier", "Add supplier");
    metrics = [
      [
        clients ? "To receive" : "To pay",
        money(clients ? stats.receivable : stats.payable),
        clients ? "good" : "bad",
      ],
      ["Open accounts", people.filter((x) => x.balance).length],
      ["Settled", people.filter((x) => !x.balance).length],
    ];
    tabs = [
      "All",
      "Open",
      "Overdue",
      "Settled",
      "VIP",
      "Highest",
      "Lowest",
      "Name",
    ];
    control += go("voice:khata", "Voice or text entry");
  } else if (page === "cash") {
    label = "Transactions";
    control =
      '<div class="inline">' +
      primary("in", "Cash in", "arrow-down-left") +
      btn("out", icon("arrow-up-right", 18) + tr("Cash out"), "secondary") +
      "</div>";
    metrics = [
      ["Cash in hand", money(stats.cash)],
      ["In today", money(stats.incoming), "good"],
      ["Out today", money(stats.outgoing), "bad"],
    ];
    tabs = ["All", "Cash in", "Cash out", "Credit", "Digital"];
    control +=
      go("wallet", "Banks & wallets") +
      go("voice:cash", "Voice or text entry") +
      go("recurring", "Recurring payments");
  } else if (page === "bills") {
    label = "Bill history";
    tabs = billFilters;
    control =
      primary("bill", "New bill") +
      btn("custom-invoice", "Custom invoice", "secondary") +
      go("invoice-history", "Custom invoices");
    const bills = db.entries.filter((t) => t.bill && !isReversed(t));
    metrics = [
      ["Active bills", bills.length],
      ["Cash sales", money(bills.reduce((n, t) => n + t.cash, 0)), "good"],
      ["Credit sales", money(bills.reduce((n, t) => n + t.delta, 0)), "accent"],
    ];
  } else {
    label = "Products";
    control =
      primary("stock", "Add stock") +
      go("inventory-report", "Stock value & alerts") +
      go("labels", "QR labels");
    metrics = [
      ["Products", db.stock.filter((p) => !p.archived).length],
      ["Low stock", stats.low.length, "bad"],
      ["Retail value", money(stockMetrics(db.stock).retail)],
    ];
    tabs = ["All", "Low stock", "Expiry ≤ 30 days"];
  }
  const search =
    '<label class="find">' +
    icon("search", 18) +
    '<input type="search" id="listSearch" placeholder="' +
    tr("Search…") +
    '" ' +
    (page === "bills"
      ? 'aria-label="' + tr("Search by bill, customer or item") + '" '
      : 'aria-label="' + tr("Search list") + '" ') +
    'value="' +
    esc(query) +
    '"></label>';
  const chips = tabs
    .map((t) => btn("filter:" + t, tr(t), t === filter ? "selected" : ""))
    .join("");
  return (
    heading(db, page, '<div class="page-actions">' + control + "</div>") +
    counts(metrics) +
    card(
      label,
      '<div class="filters' +
        (page === "bills" ? " bill-filters" : "") +
        '">' +
        chips +
        '</div><div id="rows">' +
        lists() +
        "</div>",
      search,
    )
  );
}
function otherPage(view) {
  if (page === "installments") return plans(db, money);
  if (page === "tools")
    return view
      ? toolDetail(view, {
          db,
          stats,
          money,
          code: currencyCode(),
          hidden: state.hidden,
          metrics: overview(),
          alerts: [
            ["Overdue", stats.overdue.length],
            ["Low stock", stats.low.length],
          ],
        })
      : library(directory);
  if (page === "staff")
    return (
      heading(db, page, primary("staff-add", "Add staff")) +
      go("present-all", "Mark all present") +
      go("team", "Staff access") +
      card(
        "Team",
        [{ name: db.owner, role: tr("Owner") }, ...db.staff]
          .map((p, i) =>
            p.name
              ? row(
                  "staff-view:" + i,
                  p.name,
                  p.role,
                  icon("chevron-right", 18),
                  face(p.name, i),
                )
              : "",
          )
          .join("") || empty("No staff added yet.", "users"),
      )
    );
  if (page === "reports")
    return (
      heading(db, page, btn("report", "Cash report", "secondary")) +
      '<div class="page-actions report-actions">' +
      go("analysis", "Sales, gross profit, tax & aging") +
      go("inventory-report", "Stock report") +
      go("wallet", "Banks & wallets") +
      "</div>" +
      counts([
        ["Net cash today", money(stats.net, true)],
        ["To receive", money(stats.receivable), "good"],
        ["To pay", money(stats.payable), "bad"],
      ]) +
      '<div class="grid">' +
      trend() +
      card(
        "Today",
        pair("Opening cash", money(stats.cash - stats.net)) +
          pair("Cash in", money(stats.incoming)) +
          pair("Cash out", money(stats.outgoing)) +
          pair("Closing cash", money(stats.cash)),
      ) +
      card(
        "Overdue accounts",
        stats.overdue.map((p) => partyRow(p, true)).join("") ||
          empty("All clear"),
      ) +
      card("Stock alerts", lowRows() || empty("No low-stock items")) +
      "</div>"
    );
  return (
    heading(db, page) +
    '<div class="grid">' +
    displaySettings() +
    appearanceSettings() +
    card("Workspace", workspaceLinks()) +
    card(
      "Business",
      (db.name
        ? pair("Name", esc(db.name)) +
          pair("Owner", esc(db.owner)) +
          go("share-card", "Business QR")
        : '<p class="notice">' +
          tr("Add a business name and owner to complete your business card.") +
          "</p>") +
        pair("Currency", currencyCode()) +
        pair("Time zone", "Asia/Karachi") +
        row(
          "switch",
          tr("Switch business"),
          tr("Choose or add a shop"),
          icon("chevron-right", 18),
          tile("store", "violet"),
        ),
      db.name ? go("edit", "Edit") : go("setup", "Set up business"),
    ) +
    card(
      "Privacy & data",
      row(
        "hide",
        tr(state.hidden ? "Show balances" : "Hide balances"),
        tr("Mask amounts across Sprint Katha"),
        icon("chevron-right", 18),
        tile(state.hidden ? "eye-off" : "eye", "blue"),
      ) +
        '<p class="notice">' +
        (state.user
          ? tr(
              "Records are saved to your account. Download regular backups and store them privately.",
            )
          : tr(
              "These records stay in this browser. Anyone using this browser profile can open them. Export a backup before clearing site data.",
            )) +
        "</p>" +
        '<div class="inline">' +
        btn(
          "export",
          icon("download", 17) + tr("Download records (JSON)"),
          "secondary",
        ) +
        (state.user ? btn("import", "Import records", "secondary") : "") +
        "</div>",
    ) +
    card(
      "Account",
      state.user
        ? pair("Signed in as", esc(state.user.email)) +
            '<div class="inline">' +
            btn("devices", "Sign-in & devices", "secondary") +
            btn("link-guest", "Link guest records", "secondary") +
            btn("logout", "Sign out", "secondary") +
            "</div>"
        : '<p class="notice">' +
            tr(
              "Sign in to access your businesses across devices. You can import browser records from a JSON backup after signing in.",
            ) +
            '</p><div class="inline">' +
            btn("welcome", "Sign in", "primary") +
            btn("signup", "Create account", "secondary") +
            "</div>",
    ) +
    card(
      "Special settings",
      row(
        "special",
        tr("Camera & scanning"),
        tr("Language, automatic capture and CNIC privacy"),
        icon("chevron-right", 18),
        tile("scan", "violet"),
      ) +
        (state.user
          ? row(
              "scan:pair",
              tr("Connect a device"),
              tr("Scan a sign-in QR"),
              icon("chevron-right", 18),
              tile("smartphone", "blue"),
            )
          : "") +
        row(
          "contacts",
          tr("Import a customer"),
          tr("Phone contacts, vCard or CSV"),
          icon("chevron-right", 18),
          tile("users", "green"),
        ),
    ) +
    '</div><div class="settings-links"><a href="#login">' +
    tr("Welcome screen") +
    '</a><a href="#card">' +
    tr("Business setup") +
    '</a><a href="#guide">' +
    tr("How it works") +
    '</a><a href="#about">' +
    tr("About Team Sprint") +
    '</a><a href="#terms">' +
    tr("Terms & conditions") +
    '</a><a href="#privacy">' +
    tr("Privacy policy") +
    "</a></div>"
  );
}
function clock() {
  if (page === "home" && visible("date") && $("#date")) {
    $("#date").textContent = fmt(Date.now(), {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    $("time").textContent = timeOf(Date.now());
  }
}
let renderedDay;
function render() {
  if (root.hidden || !state?.user) return;
  protect(state);
  const view = selectedTool(location.hash);
  page = location.hash.startsWith("#tools/")
    ? "tools"
    : menu.find(([id]) => location.hash === "#" + id)?.[0] || "home";
  current();
  renderedDay = dayKey(Date.now());
  const content =
    page === "home"
      ? (hasGuestBooks(state.user.id)
          ? '<div class="guest-banner">' +
            icon("download", 20) +
            btn("link-guest", "Link guest records", "link") +
            "</div>"
          : "") + dashboard()
      : ["customers", "suppliers", "cash", "bills", "inventory"].includes(page)
        ? listPage() + relatedTools(page)
        : otherPage(view) + relatedTools(page);
  const alert = stats.low.length + stats.overdue.length;
  renderLayout(
    root,
    content,
    page,
    db,
    state.hidden,
    alert > 0 && db.seen !== alert,
    !state.temporary,
  );
  if (page === "home") renderHome($("#home-intro"));
  if (page === "tools") bindKit(directory, view, state.hidden);
  void queue.prepareDrafts(state.user, db, showSyncStatus);
  showSyncStatus();
  document.body.classList.toggle("hide-amounts", !!state.hidden);
  document.title =
    (page === "home"
      ? db.name || tr("Home")
      : tr(view?.area.name || menu.find(([id]) => id === page)[1])) +
    " · Sprint Katha";
  clock();
  bindGraph(series, money);
  if ($("#listSearch"))
    $("#listSearch").oninput = (e) => {
      query = e.target.value;
      $("#rows").innerHTML = lists();
    };
}
function refresh() {
  if (!state) return;
  modal.close();
  filter = "All";
  query = "";
  render();
  if (!root.hidden) {
    const action = location.hash.slice(1);
    if (action.startsWith("approve/")) {
      window.history.replaceState(null, "", "#home");
      scanTools().approve(action.slice(8));
    }
  }
  window.scrollTo(0, 0);
}
function navigate(id) {
  if (location.hash === "#" + id) refresh();
  else location.hash = id;
}
window.addEventListener("hashchange", refresh);
setInterval(() => {
  if (!state || root.hidden) return;
  if (renderedDay !== dayKey(Date.now()) && !modal.open) render();
  else clock();
}, 10000);

function error(text) {
  if (modal.open && $("#error")) {
    const match = [
      [/phone|mobile/i, "phone"],
      [/cnic|national id/i, "cnic"],
      [/quantity|stock|package/i, "qty"],
      [/cost/i, "cost"],
      [/barcode|product code/i, "barcode"],
      [/date/i, "due"],
      [/credit limit/i, "limit"],
      [/password/i, "password"],
      [/amount|price|balance|payment/i, "amount"],
    ].find(([pattern]) => pattern.test(text));
    const target = match && modal.querySelector('[name="' + match[1] + '"]');
    if (target) fieldError(target, tr(text));
    text = tr(text);
    $("#error").textContent = text;
    $("#error").scrollIntoView({ block: "nearest" });
  } else message(text);
}
let opener;
function show(name, body) {
  modal.onscroll = null;
  modal.innerHTML =
    title(name, tool("close", "x", "Close")) +
    '<div class="inner">' +
    body +
    '<div id="error" role="alert"></div></div>';
  modal.querySelector("h2").id = "modalTitle";
  printTools(modal, db);
  if (!modal.open) {
    opener = document.activeElement;
    modal.showModal();
  }
  modal.scrollTop = 0;
  const first =
    modal.querySelector("input:not([type=hidden]):not([disabled])") ||
    modal.querySelector("button");
  first.focus({ preventScroll: true });
}
const field = (label, name, attrs = "", value = "") =>
  "<label>" +
  esc(tr(label)) +
  '<input name="' +
  name +
  '" value="' +
  esc(value) +
  '" ' +
  attrs +
  "></label>";
const textField = (label, name = "name", value = "") =>
  field(label, name, 'required maxlength="48" pattern=".*\\S.*"', value);
const rupees = (label = "Amount (Rs)", value = "") =>
  field(
    tr(label).replace("(Rs)", "(" + tr(unit()) + ")"),
    "amount",
    'required type="text" inputmode="decimal" maxlength="12" placeholder="0.00"',
    value,
  );
const dateField = (value = "") =>
  field("Due date (optional)", "due", 'type="date"', value);
const phone = (value = "") =>
  field(
    "Phone (optional)",
    "phone",
    'type="tel" maxlength="20" placeholder="' + tr("Phone number") + '"',
    value,
  );
function form(name, fields, save, submit, hint = modeLabel(), extra = "") {
  show(
    tr(name),
    '<form><p class="quiet">' +
      esc(tr(hint)) +
      "</p>" +
      fields +
      '<button class="primary" type="submit">' +
      esc(tr(save)) +
      "</button></form>" +
      extra,
  );
  modal.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (busy) return;
    for (const k in data)
      if (!["password", "current"].includes(k)) data[k] = data[k].trim();
    try {
      await submit(data);
    } catch (e) {
      error(e.message);
    }
  };
}
function partyForm(supplier, id) {
  const label = supplier ? "supplier" : "customer",
    p = stats.all[id];
  form(
    (p ? "Edit " : "Add ") + label,
    (p
      ? ""
      : '<div class="inline import-actions">' +
        scanButton(label, "Scan card") +
        btn("contacts:" + label, "Contacts", "secondary") +
        btn("contacts-file:" + label, "VCF / CSV", "secondary") +
        "</div>") +
      textField("Full name", "name", p?.name) +
      phone(p?.phone) +
      field(
        "Email (optional)",
        "email",
        'type="email" maxlength="120"',
        p?.email,
      ) +
      field("Address (optional)", "address", 'maxlength="160"', p?.address) +
      field(
        "CNIC (optional, with consent)",
        "cnic",
        'maxlength="15" inputmode="numeric" autocomplete="off"',
        p?.cnic,
      ) +
      (p
        ? ""
        : rupees(
            supplier ? "Opening payable (Rs)" : "Opening receivable (Rs)",
            "0",
          )) +
      dateField(p?.due) +
      `<details><summary>${tr("Account details and credit terms")}</summary>` +
      field(
        "Secondary phone",
        "secondary",
        'type="tel" maxlength="20"',
        p?.secondary,
      ) +
      field("City", "city", 'maxlength="48"', p?.city) +
      field("Business name", "business", 'maxlength="48"', p?.business) +
      freeChoice(
        field,
        "Group / tag",
        "tag",
        ["VIP", "Regular", "Retail", "Wholesale"],
        p?.tag,
      ) +
      field(
        "Payment terms in days",
        "terms",
        'type="number" min="0" max="365"',
        p?.terms,
      ) +
      (supplier
        ? ""
        : field(
            "Credit limit",
            "limit",
            priceAttrs,
            p?.limit != null ? p.limit / 100 : "",
          ) +
          field(
            "Loyalty points per 100 billed (0 = off)",
            "earnRate",
            'type="number" min="0" max="100"',
            p?.earnRate || 0,
          )) +
      "</details>",
    p ? "Save changes" : "Add " + label,
    (d) =>
      update(
        "party",
        { ...d, id, supplier },
        p ? "Account updated" : d.name + " " + tr("added"),
        supplier ? "suppliers" : "customers",
      ),
  );
}
function party(id) {
  const p = stats.all[id],
    prefs = profileOf(db, id);
  if (p.archived)
    return show(p.name, go("desk:archive:parties:" + id, "Restore account"));
  const activity = db.entries
    .filter((t) => t.party === id)
    .map(transaction)
    .join("");
  show(
    p.name,
    "<p>" +
      openBalance(p) +
      '</p><div class="big">' +
      money(p.balance) +
      "</div>" +
      (p.phone ? pair("Phone", esc(p.phone)) : "") +
      (p.secondary ? pair("Other phone", esc(p.secondary)) : "") +
      (p.tag ? pair("Group", esc(p.tag)) : "") +
      (p.business ? pair("Business", esc(p.business)) : "") +
      (p.city ? pair("City", esc(p.city)) : "") +
      (p.limit != null ? pair("Credit limit", money(p.limit)) : "") +
      (p.email ? pair("Email", esc(p.email)) : "") +
      (p.address ? pair("Address", esc(p.address)) : "") +
      (p.cnic ? pair("CNIC", "•••••-•••••••-" + esc(p.cnic.slice(-1))) : "") +
      (p.due ? pair("Due date", esc(p.due)) : "") +
      (!p.supplier
        ? pair("Loyalty points", state.hidden ? "••••" : String(points(db, id)))
        : "") +
      pair("Opening balance", money(p.opening)) +
      '<div class="inline">' +
      btn(
        "credit:" + id,
        p.supplier ? "Add purchase" : "Give credit",
        "secondary",
      ) +
      (p.balance > 0
        ? btn(
            "settle:" + id,
            p.supplier ? "Pay supplier" : "Receive cash",
            "primary",
          )
        : "") +
      "</div>" +
      (prefs.number ? pair("Account number", esc(prefs.number)) : "") +
      (prefs.favorite ? pair("Favorite", "★") : "") +
      (prefs.blocked ? pair("New credit", "Blocked") : "") +
      (p.promise ? pair("Promise to pay", esc(p.promise)) : "") +
      (prefs.note ? pair("Notes", esc(prefs.note)) : "") +
      (!p.supplier && !state.hidden
        ? go("custom-invoice:" + id, "Custom invoice")
        : "") +
      go("party-edit:" + id, "Edit account") +
      go("desk:new:contact:" + id, "Account preferences") +
      go("desk:adjustment:" + id, "Advance or adjustment") +
      go("desk:photo:parties:" + id, "Photo or document") +
      (!p.supplier ? go("desk:shareLedger:" + id, "Share ledger") : "") +
      (!p.balance ? go("desk:archive:parties:" + id, "Archive account") : "") +
      go("statement:" + id, "View statement") +
      (p.balance > 0 && !p.supplier
        ? go("remind:" + id, "Payment reminder")
        : "") +
      (p.supplier ? go("order:" + id, "New purchase order") : "") +
      (p.orders || [])
        .map((o, i) =>
          row(
            "order-view:" + id + ":" + i,
            tr("Purchase order #") + (i + 1),
            dayKey(o.time),
            o.received
              ? stats.reversed.has(o.received)
                ? "Reversed"
                : "Received"
              : "Open",
          ),
        )
        .join("") +
      (p.quotes || [])
        .map((q, i) =>
          row(
            "quote-view:" + id + ":" + i,
            tr("Quote #") + (i + 1),
            q.converted ? tr("Bill #") + q.converted : dayKey(q.time),
            money(q.total),
          ),
        )
        .join("") +
      "<h3>" +
      tr("Entries") +
      "</h3>" +
      (activity || empty("No entries yet")),
  );
}
function partyEntry(id, settle) {
  const p = stats.all[id],
    name = settle
      ? p.supplier
        ? "Pay supplier"
        : "Receive cash"
      : p.supplier
        ? "Purchase on credit"
        : "Give credit";
  form(
    name,
    scanButton("party", "Read amount from bill") +
      pair(p.name, money(p.balance), true) +
      rupees() +
      field("Note (optional)", "note", 'maxlength="80"') +
      field("Transaction date (optional)", "date", 'type="date"') +
      field("Reference", "reference", 'maxlength="32"') +
      (settle
        ? walletField(
            db,
            field,
            preference(prefKey(state, db, "defaults")) || "Cash",
          )
        : dateField() +
          (!p.supplier && p.limit != null
            ? pair("Limit", money(p.limit)) + overrideBox()
            : "")),
    "Save entry",
    (d) =>
      update(
        settle ? "settle" : "credit",
        { ...d, override: !!d.override, id },
        "Entry saved",
      ),
  );
}
function cashForm(incoming) {
  form(
    incoming ? "Cash in" : "Cash out",
    scanButton(incoming ? "in" : "out", "Scan a bill") +
      rupees() +
      textField("Description") +
      freeChoice(
        field,
        "Category",
        "category",
        [...categories, ...db.entries.map((t) => t.category).filter(Boolean)],
        "Misc",
      ) +
      walletField(
        db,
        field,
        preference(prefKey(state, db, "defaults")) || "Cash",
      ) +
      field("Transaction date (optional)", "date", 'type="date"') +
      field("Invoice reference", "reference", 'maxlength="32"') +
      field("Document date", "documentDate", 'type="date"') +
      field("Repeat monthly from (optional)", "next", 'type="date"'),
    "Save entry",
    (d) => update(incoming ? "in" : "out", d, "Cash entry saved"),
  );
}
function businessForm(edit) {
  form(
    edit ? "Edit business" : state.user ? "New business" : "New local business",
    textField("Business name", "name", edit ? db.name : "") +
      textField("Owner", "owner", edit ? db.owner : "") +
      (edit ? "" : rupees("Opening cash (Rs)", "0")),
    edit
      ? "Save changes"
      : state.user
        ? "Create business"
        : "Create on this browser",
    (d) => {
      if (
        state.businesses.some(
          (x) => x !== db && x.name.toLowerCase() === d.name.toLowerCase(),
        ) ||
        (!edit && db.name.toLowerCase() === d.name.toLowerCase())
      )
        throw Error("A business already uses this name.");
      return update(
        edit ? "edit" : "create",
        d,
        edit ? "Business updated" : "Business created",
        "home",
      );
    },
    state.user || edit
      ? modeLabel()
      : "Local records are visible to anyone using this browser. Create an account for private, synced records.",
    !state.user && !edit ? go("signup", "Create account") : "",
  );
}
function stockForm(id, seed) {
  if (state.hidden && id != null)
    return error("Show balances to edit existing prices.");
  return stockEditor(
    { db, stats, form, field, rupees, textField, scanButton, update },
    id,
    seed,
  );
}
function inventoryReport() {
  const { cost, retail, margin, unknown } = stockMetrics(db.stock);
  show(
    tr("Inventory"),
    pair("Products", String(db.stock.length)) +
      pair("Stock at cost", money(cost)) +
      pair("Retail value", money(retail)) +
      pair("Potential gross profit", money(margin)) +
      (unknown
        ? pair("Missing costs excluded from profit", String(unknown))
        : "") +
      `<h3>${tr("Expiry within 30 days or expired")}</h3>` +
      (db.stock
        .map((p, i) =>
          expiring(p)
            ? row(
                "product:" + i,
                productTitle(p),
                p.expiry,
                p.qty + " " + tr("left"),
              )
            : "",
        )
        .join("") || empty("None")) +
      `<h3>${tr("Low stock")}</h3>` +
      (lowRows() || empty("None")) +
      go("print", "Print / Save PDF"),
  );
}
function reduction(id) {
  return (
    field("Discount", "discount" + id, priceAttrs) +
    `<label>${tr("Discount type")}<select id="discountType` +
    id +
    '"><option value="flat">' +
    esc(tr(unit())) +
    '</option><option value="percent">%</option></select></label>'
  );
}
function saleOptions() {
  const value = (k) => $('#modal [name="' + k + '"]').value;
  const lineOptions = {};
  for (const i of Object.keys(cart))
    lineOptions[i] = {
      rate: value("rate" + i),
      discount: value("discount" + i),
      type: $("#discountType" + i).value,
    };
  return {
    lineOptions,
    redeem: billAccount === "" ? 0 : value("redeem"),
    override: $("#modal [name=override]").checked,
    digital: value("digital"),
    wallet: value("wallet"),
    wholesale: $("#wholesale").checked,
    tax: $("#tax").checked,
    taxIncluded: $("#taxIncluded").checked,
    discount: value("discount"),
    discountType: $("#discountType").value,
  };
}
let resumedKey = "";
function heldKey() {
  return prefKey(state, db, "held");
}
function holdBill() {
  if (!Object.keys(cart).length) throw Error("Select a product first.");
  if (
    !resumedKey &&
    sessionStorage.getItem(heldKey()) &&
    !confirm("Replace the held bill in this tab?")
  )
    return;
  const options = saleOptions();
  billPrice(db.stock, cart, options);
  sessionStorage.setItem(
    heldKey(),
    JSON.stringify({
      cart,
      billAccount,
      options,
      paid: $("#paid").value,
      due: modal.querySelector('[name="due"]').value,
      tender: modal.querySelector('[name="tender"]').value,
    }),
  );
  modal.close();
  message("Bill held in this tab");
}
function resumeBill() {
  const held = JSON.parse(sessionStorage.getItem(heldKey()) || "null");
  if (!held)
    return show(
      "Held bill",
      empty("No bill held in this tab.") + go("bill", "New bill"),
    );
  if (
    held.billAccount !== "" &&
    (!db.parties[held.billAccount] || db.parties[held.billAccount].archived)
  )
    throw Error("Restore the account first.");
  billPrice(db.stock, held.cart, held.options);
  resumedKey = heldKey();
  cart = held.cart;
  billAccount = held.billAccount;
  bill();
  $("#billAccount").onchange({ target: $("#billAccount") });
  const o = held.options;
  for (const name of [
    "wallet",
    "digital",
    "discount",
    "redeem",
    "due",
    "tender",
  ])
    modal.querySelector('[name="' + name + '"]').value =
      o[name] ?? held[name] ?? "";
  for (const id of ["tax", "taxIncluded", "wholesale"])
    $("#" + id).checked = !!o[id];
  $("#discountType").value = o.discountType;
  $("#paid").value = held.paid;
  for (const [i, values] of Object.entries(o.lineOptions)) {
    for (const n of ["discount", "rate"])
      modal.querySelector('[name="' + n + i + '"]').value = values[n];
    $("#discountType" + i).value = values.type;
  }
  billTotal();
}
function invoiceContext() {
  return {
    db,
    modal,
    show,
    money,
    error,
    saveStyle: (style) => update("invoiceStyle", { style }, "", "", true),
    async save(document) {
      const saved = await update("invoice", { document }, "Invoice saved");
      if (saved)
        openInvoice(
          invoiceContext(),
          db.invoiceBook.documents.findIndex(
            (d) => d.number === document.number,
          ),
        );
    },
  };
}
let paintDraft;
function bill() {
  if (!db.stock.some((p) => p.qty > 0 && !p.archived))
    return show(
      tr("New bill"),
      empty("Add stock before creating a bill.", "package") +
        primary("stock", "Add stock") +
        btn("custom-invoice", "Custom invoice", "secondary"),
    );
  const items = db.stock
    .map(
      (p, i) =>
        '<div data-product="' +
        i +
        '"><div class="row"><span class="who">' +
        esc(productTitle(p)) +
        "<small>" +
        money(p.price) +
        " · " +
        p.qty +
        " " +
        tr("left") +
        '</small></span><div class="quantity">' +
        btn(
          "minus:" + i,
          icon("minus", 15),
          "",
          tr("Remove one") + " " + productTitle(p),
        ) +
        '<span id="qty' +
        i +
        '">' +
        (cart[i] || 0) +
        "</span>" +
        btn(
          "plus:" + i,
          icon("plus", 15),
          "",
          tr("Add one") + " " + productTitle(p),
        ) +
        "</div></div>" +
        `<details><summary>${tr("Set quantity, price or discount")}</summary>` +
        field(
          "Quantity",
          "count" + i,
          'inputmode="decimal" maxlength="13" data-count="' + i + '"',
          cart[i] || 0,
        ) +
        field("Override price per unit", "rate" + i, priceAttrs) +
        reduction(i) +
        '<output id="line' +
        i +
        '"></output></details></div>',
    )
    .join("");
  show(
    tr("New bill"),
    '<div class="invoice-layout"><div class="invoice-summary"><p>' +
      esc(modeLabel()) +
      "</p>" +
      scanButton("bill", "Scan product") +
      `<input type="search" id="posSearch" placeholder="${tr("Find product, size or SKU")}" aria-label="${tr("Find product")}">` +
      items +
      `<details><summary>${tr("Prices, discount & tax")}</summary><label><input id="wholesale" type="checkbox">${tr("Use wholesale prices where available")}</label>` +
      reduction("") +
      `<label><input id="tax" type="checkbox">${tr("Apply product tax after discounts")}</label><label><input id="taxIncluded" type="checkbox">Prices already include tax</label></details>` +
      "<label>" +
      tr("Payment") +
      '<select id="billAccount"><option value="">' +
      tr("Cash · Walk-in customer") +
      "</option>" +
      stats.customers
        .filter((p) => !p.archived)
        .map(
          (p) =>
            '<option value="' +
            p.id +
            '">' +
            tr("Customer") +
            " · " +
            esc(p.name) +
            "</option>",
        )
        .join("") +
      '</select></label><div id="split" hidden><label>' +
      tr("Total paid now") +
      " (" +
      esc(tr(unit())) +
      ')<input id="paid" inputmode="decimal" maxlength="12" value="0"></label><p>' +
      tr(
        "Enter 0 for full credit. Any remaining amount goes to the customer’s khata.",
      ) +
      "</p>" +
      dateField() +
      overrideBox() +
      '<div id="availablePoints"></div>' +
      field(
        "Redeem points (1 per currency unit)",
        "redeem",
        'type="number" min="0" step="1"',
        "0",
      ) +
      "</div>" +
      billPayments(db, field) +
      field("Cash tendered (optional)", "tender", priceAttrs) +
      '<div id="total"></div>' +
      btn("quote", "Save customer quote", "secondary") +
      btn("hold", "Hold bill", "secondary") +
      btn("record", "Save bill", "primary") +
      "</div>" +
      invoicePanel(db) +
      "</div>",
  );
  for (const el of modal.querySelectorAll("[data-product]"))
    el.hidden = !!db.stock[el.dataset.product].archived;
  $("#billAccount").value = billAccount;
  $("#billAccount").onchange = (e) => {
    billAccount = e.target.value;
    $("#split").hidden = billAccount === "";
    $("#modal [name=redeem]").value = "0";
    const available = points(db, +billAccount);
    $("#availablePoints").innerHTML = pair(
      "Available points",
      state.hidden ? "••••" : String(available),
    );
    $("#paid").value = "0";
    $('[name="due"]').value = "";
    billTotal();
  };
  $("#posSearch").oninput = (e) => {
    for (const el of modal.querySelectorAll("[data-product]"))
      el.hidden =
        !!db.stock[el.dataset.product].archived ||
        !match(searchable(db.stock[el.dataset.product]), e.target.value);
  };
  for (const el of modal.querySelectorAll(
    'input:not([type="search"]),select:not(#billAccount)',
  ))
    el.oninput = () => {
      const i = el.dataset.count;
      if (i != null) {
        if (el.value === "" || /^0+(\.0+)?$/.test(el.value)) delete cart[i];
        else cart[i] = el.value;
      }
      billTotal();
    };
  $("#taxIncluded").onchange = () => {
    if ($("#taxIncluded").checked) $("#tax").checked = true;
    billTotal();
  };
  $("#tax").onchange = () => {
    if (!$("#tax").checked) $("#taxIncluded").checked = false;
    billTotal();
  };
  paintDraft = bindInvoice(invoiceContext());
  billTotal();
}
function billTotal() {
  let valid = false;
  $("#error").textContent = "";
  $("#total").innerHTML = "";
  for (const el of modal.querySelectorAll("output")) el.textContent = "";
  try {
    const { lines, total } = Object.keys(cart).length
      ? billPrice(db.stock, cart, saleOptions())
      : { lines: [], total: 0 };
    for (const line of lines)
      $("#line" + line.key).innerHTML = pair(
        "Line total",
        money(lineTotal(line)),
      );
    const tax = lines.reduce((n, l) => n + (l.tax || 0), 0);
    const discount = lines.reduce((n, l) => n + (l.discount || 0), 0);
    $("#total").innerHTML =
      (discount ? pair("Discount", money(discount)) : "") +
      (tax
        ? pair("Before tax", money(total - tax)) + pair("Tax", money(tax))
        : "") +
      pair("Bill total", money(total));
    if (billAccount !== "") {
      const paid = toPaisa($("#paid").value);
      const redeem = Number($("#modal [name=redeem]").value);
      if (redeem && redeem > points(db, +billAccount))
        throw Error("Insufficient loyalty points.");
      if (paid > total) throw Error("Cash paid exceeds the bill.");
      $("#total").innerHTML += pair("On credit", money(total - paid));
    }
    const payment = splitPayment(
      billAccount !== "" ? toPaisa($("#paid").value) : total,
      saleOptions(),
    );
    if (payment.funds)
      $("#total").innerHTML +=
        pair("Cash portion", money(payment.cash)) +
        pair(payment.wallet, money(payment.funds), true);
    const tender = modal.querySelector('[name="tender"]').value;
    if (tender) {
      const change = toPaisa(tender) - payment.cash;
      if (change < 0) throw Error("Cash tendered is too low.");
      $("#total").innerHTML += pair("Cash change", money(change));
    }
    valid = total > 0;
    const remaining = total - payment.cash - (payment.funds || 0);
    paintDraft?.(
      valid
        ? saleDocument(
            db,
            {
              lines,
              time: Date.now(),
              ...payment,
              delta: remaining,
              party: billAccount === "" ? null : +billAccount,
              name:
                billAccount === ""
                  ? "Walk-in customer"
                  : db.parties[+billAccount].name,
              due: billAccount === "" ? "" : $('[name="due"]').value,
              method: payment.funds
                ? payment.cash || remaining
                  ? "Split"
                  : "Digital"
                : remaining
                  ? payment.cash
                    ? "Split"
                    : "Credit"
                  : "Cash",
            },
            remaining,
            true,
          )
        : null,
    );
  } catch (e) {
    paintDraft?.(null);
    $("#error").textContent = tr(e.message);
  }
  $('[data-action="record"]').disabled = !valid;
  $('[data-action="quote"]').disabled =
    !valid || billAccount === "" || Number($("#modal [name=redeem]").value) > 0;
  modal.querySelectorAll("[data-product]").forEach((el, i) => {
    const input = el.querySelector("[data-count]"),
      p = db.stock[i];
    if (input !== document.activeElement) input.value = cart[i] || 0;
    el.querySelector(".quantity span").textContent = cart[i] || 0;
    el.querySelector('[data-action="minus:' + i + '"]').disabled = !cart[i];
    el.querySelector('[data-action="plus:' + i + '"]').disabled =
      (cart[i] || 0) >= p.qty;
  });
}
function billDue(t) {
  return t.delta
    ? creditBills(db, stats.all, dayKey(Date.now())).find(
        (x) => x.t.bill === t.bill,
      )?.rest || 0
    : 0;
}
function invoiceActions(t) {
  const biz = latest(db, "business") || {};
  const due = billDue(t);
  const no = (biz.prefix || "#") + t.bill;
  const text = [
    db.name,
    "Invoice " + no + " · " + dayKey(t.time),
    t.name,
    ...(t.lines || []).map(
      (l) =>
        productTitle(l) +
        " × " +
        l.qty +
        " · " +
        (lineTotal(l) / 100).toFixed(2),
    ),
    currencyCode() + " " + (invoiceTotal(t) / 100).toFixed(2),
    "Due " + (due / 100).toFixed(2),
    biz.terms || "",
    due && biz.payment ? biz.payment : "",
  ].join("\n");
  return (
    pair("Invoice", esc(no)) +
    pair("Remaining on this bill", money(due)) +
    (biz.payment && due > 0
      ? '<canvas class="scan-qr" id="paymentQR" aria-label="Payment QR"></canvas>' +
        pair("Payment link", esc(biz.payment))
      : "") +
    (biz.terms ? pair("Terms", esc(biz.terms)) : "") +
    (biz.registration ? pair("Registration", esc(biz.registration)) : "") +
    '<div class="inline"><a class="share" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=' +
    encodeURIComponent(text) +
    '">WhatsApp</a><a class="share" href="mailto:?subject=' +
    encodeURIComponent("Invoice " + no) +
    "&amp;body=" +
    encodeURIComponent(text) +
    '">Email</a></div>'
  );
}
function details(i) {
  const t = db.entries[i];
  const reversed = isReversed(t);
  const number = db.entries.length - i;
  const content = t.bill
    ? receipt(t, db.name, number, reversed, money)
    : '<div class="big">' +
      money(
        t.purchase || t.supplierReturn
          ? t.delta - t.cash
          : t.returnOf || (t.reverses && t.method === "Split")
            ? invoiceTotal(t)
            : t.cash || t.funds || t.delta,
      ) +
      "</div>" +
      (t.purchase
        ? pair("Supplier credit", money(t.delta)) +
          pair("Cash paid", money(-t.cash))
        : "") +
      pair("Entry", "#" + number + (reversed ? " · " + tr("Reversed") : "")) +
      (db.name ? pair("Business", esc(db.name)) : "") +
      pair("Account", esc(t.name)) +
      pair("Payment", esc(tr(t.method))) +
      (t.category ? pair("Category", esc(tr(t.category))) : "") +
      (t.wallet ? pair(t.wallet, money(t.funds, true), true) : "") +
      (t.toWallet ? pair(t.toWallet, money(-t.funds, true), true) : "") +
      (t.commission != null ? pair("Commission", money(t.commission)) : "") +
      (t.reference ? pair("Reference", esc(t.reference)) : "") +
      (t.documentDate ? pair("Document date", esc(t.documentDate)) : "") +
      (t.returnOf
        ? pair("Cash refund", money(-t.cash)) +
          pair("Credit note", money(-t.delta))
        : "") +
      (t.purchase || [])
        .map((l) =>
          pair(productTitle(db.stock[l.key]) + " × " + l.qty, money(l.cost)),
        )
        .join("") +
      (t.reverses
        ? pair("Cash adjustment", money(t.cash, true)) +
          pair("Khata adjustment", money(t.delta, true))
        : "") +
      pair("Date", dayKey(t.time) + " · " + timeOf(t.time)) +
      (t.description ? pair("Note", esc(t.description)) : "") +
      (t.lines || [])
        .map((x) => pair(productTitle(x) + " × " + x.qty, money(lineTotal(x))))
        .join("");
  const styled = t.bill && !reversed && !state.hidden;
  show(
    t.bill ? tr("Bill #") + t.bill : entryLabel(t),
    (styled
      ? '<div class="invoice-layout"><div class="invoice-summary">'
      : "") +
      content +
      go(
        "desk:photo:entries:" + number,
        db.receipts?.[number] ? "View receipt image" : "Attach receipt image",
      ) +
      (t.tender != null
        ? pair("Cash tendered", money(t.tender)) +
          pair("Cash change", money(t.tender - t.cash))
        : "") +
      (t.bill && !reversed && !state.hidden ? invoiceActions(t) : "") +
      (!reversed &&
      !t.reverses &&
      !t.next &&
      !t.repeats &&
      t.office == null &&
      ["Cash in", "Cash out"].includes(t.note)
        ? go("desk:correct:" + number, "Correct entry")
        : "") +
      (t.bill && t.lines && !state.hidden
        ? go("duplicate:" + i, "Copy items to new bill at current prices")
        : "") +
      (t.bill && t.lines && !reversed
        ? go("return:" + t.bill, "Return items")
        : "") +
      (t.party != null ? go("party:" + t.party, "Open account") : "") +
      (t.bill
        ? primary("print", "Print / Save PDF", "receipt-text")
        : go("print", "Print / Save PDF")) +
      (t.reverses
        ? go("entry:" + (db.entries.length - t.reverses), "View original entry")
        : reversed
          ? ""
          : t.office != null
            ? go("desk:view:" + t.office, "View linked record")
            : t.supplierReturn
              ? ""
              : go("reverse:" + i, "Reverse entry")) +
      (styled ? "</div>" + invoicePanel(db) + "</div>" : ""),
  );
  if (styled) bindInvoice(invoiceContext())(saleDocument(db, t, billDue(t)));
  const canvas = modal.querySelector("#paymentQR");
  if (canvas)
    void qr(canvas, latest(db, "business").payment).catch(() =>
      canvas.remove(),
    );
}
function search() {
  show(
    tr("Search"),
    '<input type="search" placeholder="' +
      tr("Name, phone, product or tool") +
      '" aria-label="' +
      tr("Search") +
      '" id="query"><div id="results"></div>',
  );
  function draw() {
    const q = $("#query").value;
    const people = stats.all
      .filter((p) =>
        match(
          [p.name, p.phone, p.secondary, p.business, p.tag, p.city].join(" "),
          q,
        ),
      )
      .map((x) => partyRow(x));
    const products = db.stock.map((p, i) =>
      match(searchable(p), q)
        ? row(
            "product:" + i,
            productTitle(p),
            p.qty + " " + tr("in stock"),
            money(p.price),
            tile("package", "orange"),
          )
        : "",
    );
    const links = [
      ...actions,
      ...menu,
      ...directory.map(([key, label, symbol]) => [
        "preview:" + key,
        label,
        symbol,
      ]),
      ["customer", "Add customer", "user-round-plus"],
      ["calc", "Calculator", "calculator"],
    ]
      .filter((a) => match(a[1], q) || match(tr(a[1]), q))
      .map(([id, label, symbol, col]) =>
        row(
          id,
          tr(label),
          "",
          icon("chevron-right", 15),
          tile(symbol, col || "violet"),
        ),
      );
    $("#results").innerHTML =
      [
        ...people,
        ...products,
        ...(q
          ? db.entries
              .filter((t) => t.bill && matchesBill(t, q, "All", isReversed(t)))
              .map(renderBill)
          : []),
        kitMatches(q),
        ...links,
      ].join("") || empty("No matches");
  }
  $("#query").oninput = draw;
  draw();
}
const lowRows = (limit) =>
  stats.low
    .slice(0, limit)
    .map((x) =>
      row(
        "product:" + db.stock.indexOf(x),
        productTitle(x),
        tr("Low stock ·") + " " + x.qty + " " + tr("left"),
        icon("chevron-right", 16),
        tile("package", "orange"),
      ),
    )
    .join("");
function statementRange(id) {
  const today = dayKey(Date.now());
  form(
    "Statement period",
    field(
      "From",
      "from",
      'type="date" required',
      dayKey(Date.now() - 29 * DAY),
    ) + field("Through", "to", 'type="date" required', today),
    "Show statement",
    (d) => {
      if (d.from > d.to) throw Error("Check the date range.");
      statement(id, d.from, d.to);
    },
    undefined,
    go("week:" + id, "Last 7 days") + go("statement:" + id, "Full history"),
  );
}
function statement(id, from = "", to = "9999-12-31") {
  const p = stats.all[id];
  const opening = db.entries.reduce(
    (n, t) => n + (t.party === id && dayKey(t.time) < from ? t.delta : 0),
    p.opening,
  );
  let balance = opening,
    increased = 0,
    received = 0;
  const lines = db.entries
    .filter(
      (t) => t.party === id && dayKey(t.time) >= from && dayKey(t.time) <= to,
    )
    .reverse()
    .sort((a, b) => a.time - b.time)
    .map((t) => {
      balance += t.delta;
      increased += Math.max(0, t.delta);
      received += Math.max(0, -t.delta);
      return (
        '<div class="statement"><p>' +
        dayKey(t.time) +
        " · " +
        esc(entryLabel(t)) +
        (t.description ? " · " + esc(t.description) : "") +
        "</p>" +
        pair("Change", money(t.delta, true)) +
        pair("Balance", money(balance)) +
        "</div>"
      );
    });
  show(
    tr("Account statement"),
    (db.name ? pair("Business", esc(db.name)) : "") +
      pair("Account", esc(p.name)) +
      (from ? pair("Period", esc(from + " — " + to)) : "") +
      go("statement-range:" + id, "Choose period") +
      pair("Opening balance", money(opening)) +
      lines.join("") +
      pair("Increases", money(increased)) +
      pair("Reductions", money(received)) +
      pair("Closing balance", money(balance)) +
      go("print", "Print / Save PDF"),
  );
}
function remind(id) {
  if (state.hidden) return error("Show balances before sharing a reminder.");
  const p = stats.all[id];
  const total = tr(unit()) + " " + currency.format(p.balance / 100);
  const number = (profileOf(db, id).whatsapp || p.phone || "")
    .replace(/\D/g, "")
    .replace(/^00/, "")
    .replace(/^0/, "92");
  const notes = {
    English:
      "Hello " +
      p.name +
      ", your balance" +
      (db.name ? " with " + db.name : "") +
      " is " +
      total +
      (p.due ? ", due " + p.due : "") +
      ". Thank you.",
    اردو:
      "السلام علیکم " +
      p.name +
      "، آپ کے ذمے " +
      total +
      " باقی ہیں۔ " +
      (p.due ? "ادائیگی کی تاریخ " + p.due + "۔ " : "") +
      "شکریہ۔ " +
      db.name,
    پښتو:
      "سلام " +
      p.name +
      "، ستاسو پاتې پیسې " +
      total +
      " دي. " +
      (p.due ? "د ورکړې نېټه " + p.due + ". " : "") +
      "مننه. " +
      db.name,
  };
  show(
    tr("Payment reminder"),
    pick(
      "Language",
      "language",
      Object.keys(notes),
      { en: "English", ur: "اردو", ps: "پښتو" }[language],
    ) +
      `<label>${tr("Message")}<textarea dir="auto" id="reminder" maxlength="1000" rows="5"></textarea></label>` +
      (number ? pair("Recipient", "+" + esc(number)) : "") +
      `<a id="waReminder" class="primary share" target="_blank" rel="noopener noreferrer">${tr("Open WhatsApp")}</a>` +
      (p.email ? '<a id="emailReminder" class="link">Open email</a>' : "") +
      (number ? `<a id="smsReminder" class="link">${tr("Open SMS")}</a>` : "") +
      go("copy-reminder", "Copy message"),
  );
  const select = $("#modal [name=language]"),
    message = $("#reminder");
  message.oninput = () => {
    const body = encodeURIComponent(message.value);
    $("#waReminder").href = "https://wa.me/" + number + "?text=" + body;
    if (p.email)
      $("#emailReminder").href =
        "mailto:" +
        encodeURIComponent(p.email) +
        "?subject=Statement&body=" +
        body;
    if (number) $("#smsReminder").href = "sms:+" + number + "?body=" + body;
  };

  select.onchange = () => {
    const link = latest(db, "business")?.payment;
    message.value = p.supplier
      ? "Hello " +
        p.name +
        ", our payable balance is " +
        total +
        ". Please confirm the balance."
      : notes[select.value] + (link ? "\n" + link : "");
    message.oninput();
  };
  select.onchange();
  for (const el of modal.querySelectorAll(
    "#waReminder,#smsReminder,#emailReminder",
  ))
    el.addEventListener("click", (e) => {
      if (
        state.hidden ||
        !confirm(tr("Share the message and recipient with the selected app?"))
      )
        e.preventDefault();
    });
}
function report() {
  const today = dayKey(Date.now());
  form(
    "Cash report",
    field(
      "From",
      "from",
      'type="date" required max="' + today + '"',
      today.slice(0, 8) + "01",
    ) +
      field("Through", "to", 'type="date" required max="' + today + '"', today),
    "View report",
    (d) => {
      if (d.to < d.from) throw Error("Check the date range.");
      let opening = db.opening,
        incoming = 0,
        outgoing = 0;
      const rows = [];
      for (const t of db.entries.slice().reverse()) {
        const date = dayKey(t.time);
        if (date < d.from) opening += t.cash;
        else if (date <= d.to) {
          incoming += Math.max(0, t.cash);
          outgoing += Math.max(0, -t.cash);
          rows.push(t);
        }
      }
      show(
        tr("Cash report"),
        (db.name ? pair("Business", esc(db.name)) : "") +
          pair("Period", d.from + " — " + d.to) +
          pair("Opening cash", money(opening)) +
          pair("Cash in", money(incoming)) +
          pair("Cash out", money(outgoing)) +
          pair("Closing cash", money(opening + incoming - outgoing)) +
          go("print", "Print / Save PDF") +
          btn("csv", "Download transactions (CSV)", "link") +
          btn("xlsx", "Download transactions (XLSX)", "link") +
          `<h3>${tr("Transactions")}</h3>` +
          (rows.map(transaction).join("") ||
            empty("No entries in this period.")),
      );
      const reportShop = db,
        reportUser = state.user?.id;
      for (const format of ["csv", "xlsx"]) {
        const target = $('[data-action="' + format + '"]');
        target.onclick = async () => {
          try {
            await permit(state, reportShop, format);
            const excel =
              format === "xlsx" ? await import("../vendor/xlsx.js") : null;
            if (
              !target.isConnected ||
              state.user?.id !== reportUser ||
              db !== reportShop
            )
              return;
            if (state.hidden) return error("Show balances before exporting.");
            const columns = [
              "Date",
              "Time",
              "Account",
              "Entry",
              "Note",
              "Method",
              "Cash",
              "Khata change",
              "Digital",
            ].map((k, i) => tr(k) + (i >= 6 ? " " + currencyCode() : ""));
            const records = rows.map((t) => [
              dayKey(t.time),
              timeOf(t.time),
              t.name,
              entryLabel(t),
              t.description || "",
              tr(t.method || ""),
              t.cash,
              t.delta,
              t.funds || 0,
            ]);
            if (excel)
              return download(
                excel.workbook(columns, records, document.dir === "rtl"),
                excel.mime,
                "xlsx",
              );
            const cell = (x) =>
              typeof x === "number"
                ? (x / 100).toFixed(2)
                : '"' +
                  String(x ?? "")
                    .replace(/^\s*[=+@-]/, "'$&")
                    .replaceAll('"', '""') +
                  '"';
            download(
              "\uFEFF" +
                [columns, ...records]
                  .map((row) => row.map(cell).join(","))
                  .join("\r\n"),
              "text/csv",
              "csv",
            );
          } catch (e) {
            error(e.message);
          }
        };
      }
    },
    "Pakistan time · Includes all transactions in the selected period.",
  );
}
function download(text, type, extension) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = "Sprint-Katha-" + dayKey(Date.now()) + "." + extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
async function accountForm(action) {
  try {
    const options = await request("providers", {});
    if (options.firebase) {
      modal.close();
      return navigate(
        action === "signup"
          ? "firebase-create"
          : action === "login"
            ? "firebase-email"
            : "firebase-reset",
      );
    }
  } catch (e) {
    return error(e.message);
  }
  const signup = action === "signup",
    login = action === "login",
    reset = action === "reset",
    change = action === "password";
  const title = signup
    ? "Create account"
    : login
      ? "Sign in"
      : reset
        ? "Reset password"
        : "Change password";
  const passwordAttrs =
    'required type="password" minlength="12" maxlength="128" autocomplete="';
  form(
    title,
    (change
      ? field(
          "Current password",
          "current",
          passwordAttrs + 'current-password"',
        )
      : field(
          "Email",
          "email",
          'required type="email" maxlength="254" autocomplete="username"',
        )) +
      (reset
        ? field(
            "Recovery code",
            "code",
            'required autocomplete="off" maxlength="64"',
          )
        : "") +
      field(
        login
          ? "Password"
          : signup
            ? "Password (12+ characters)"
            : "New password (12+ characters)",
        "password",
        passwordAttrs + (login ? 'current-password"' : 'new-password"'),
      ) +
      (signup
        ? textField("Your name", "owner") +
          textField("Business name") +
          rupees("Opening cash (Rs)", "0")
        : ""),
    title,
    async (d) => {
      lock(true);
      try {
        const result = await request(
          action,
          change ? { ...d, email: state.user.email } : d,
        );
        state = connected(result);
        setSyncIssue(null);
        channel?.postMessage("session");
        modal.close();
        modal.innerHTML = "";
        historyHome();
        if (result.recovery)
          show(
            tr("Save your recovery code"),
            `<p>${tr("Store this code somewhere private. You’ll need it to reset your password. It’s shown only once.")}</p>` +
              '<code class="recovery">' +
              esc(result.recovery) +
              "</code>" +
              btn("copy-code", "Copy code", "secondary") +
              btn("close", "I’ve saved my code", "primary"),
          );
      } finally {
        lock(false);
      }
    },
    signup
      ? "Start with a new business. Browser records stay separate until you import a backup."
      : login
        ? "Open your businesses on this device."
        : reset
          ? "Use the private code you saved when you set your password."
          : "Changing your password signs out other devices and replaces your recovery code.",
    login
      ? go("signup", "Create account") + go("reset", "Forgot password?")
      : change
        ? ""
        : go("login", "Back to sign in"),
  );
}
function historyHome() {
  window.history.replaceState(null, "", "#home");
  refresh();
}
function importForm(encrypted = false) {
  if (state.hidden) return message("Show balances before importing.");
  show(
    tr("Import records"),
    encrypted
      ? field("Passphrase", "password", 'type="password" autocomplete="off"') +
          '<label>Choose encrypted backup<input id="backup" type="file" accept=".sk"></label>'
      : `<p>${tr("Choose a Sprint Katha JSON export. This creates a separate business and leaves existing records intact.")}</p><label>${tr("Backup file")}<input id="backup" type="file" accept=".json,application/json"></label>`,
  );
  $("#backup").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > (encrypted ? 2100000 : 1500000))
      return error("Backup exceeds the size limit.");
    try {
      const secret = encrypted
        ? modal.querySelector('[name="password"]').value
        : "";
      const raw = JSON.parse(await file.text());
      const data = encrypted ? await openBackup(raw, secret) : raw;
      const shop = restore(data),
        totals = summary(shop);
      if (!modal.open || !e.target.isConnected) return;
      form(
        "Review import",
        pair("Accounts", totals.all.length) +
          pair("Entries", shop.entries.length) +
          pair("Products", shop.stock.length) +
          pair("Cash", money(totals.cash)) +
          textField("New business name", "name", shop.name),
        "Import as new business",
        (d) =>
          update(
            "import",
            { file: data, name: d.name },
            "Records imported",
            "home",
          ),
      );
    } catch {
      e.target.value = "";
      error(
        encrypted
          ? "Incorrect passphrase or invalid backup."
          : "Choose a valid Sprint Katha business backup.",
      );
    }
  };
}

function staffForm(id) {
  if (state.hidden && id != null)
    return error("Show balances before editing pay rates.");
  const p = db.staff[id],
    title = p ? "Edit staff" : "Add staff";
  form(
    title,
    textField("Name", "name", p?.name) +
      textField("Role", "role", p?.role) +
      phone(p?.phone) +
      field("CNIC (with consent)", "cnic", 'maxlength="15"', p?.cnic) +
      field(
        "Emergency phone",
        "emergency",
        'type="tel" maxlength="20"',
        p?.emergency,
      ) +
      field("Joining date", "joined", 'type="date"', p?.joined) +
      pick("Salary basis", "payType", payTypes, p?.payType) +
      field("Base rate", "rate", priceAttrs, (p?.rate || 0) / 100) +
      field(
        "Overtime per hour",
        "overtimeRate",
        priceAttrs,
        (p?.overtimeRate || 0) / 100,
      ) +
      field(
        "Commission %",
        "commission",
        priceAttrs,
        (p?.commission || 0) / 100,
      ),
    p ? "Save changes" : "Add staff",
    (d) => update("staff", { ...d, id }, "Staff saved"),
    "Staff records do not grant account access.",
  );
}
function staffDetails(index) {
  if (!index)
    return show(
      db.owner,
      pair("Role", tr("Owner")) + go("edit", "Edit business"),
    );
  const id = index - 1,
    person = db.staff[id];
  const attendance = Object.entries(person.attendance || {}).sort(([a], [b]) =>
    b.localeCompare(a),
  );
  const payments = db.entries.filter((t) => t.staff === id);
  show(
    person.name,
    pair("Role", esc(person.role)) +
      (person.phone ? pair("Phone", esc(person.phone)) : "") +
      pair("Total paid", money(payments.reduce((n, t) => n - t.cash, 0))) +
      go("staff-edit:" + id, "Edit staff") +
      go("desk:photo:staff:" + id, "Photo or document") +
      go("payroll:" + id, "Calculate payslip") +
      '<div class="inline">' +
      btn("attendance:" + id, "Attendance", "secondary") +
      btn("wages:" + id, "Pay staff", "primary") +
      "</div>" +
      "<h3>" +
      tr("Attendance") +
      "</h3>" +
      (attendance.map(([day, status]) => pair(day, esc(tr(status)))).join("") ||
        empty("No attendance recorded")) +
      "<h3>" +
      tr("Payments") +
      "</h3>" +
      (payments.map(transaction).join("") || empty("No payments yet")),
  );
}
function attendanceForm(id) {
  const person = db.staff[id],
    today = dayKey(Date.now());
  form(
    "Attendance",
    field("Date", "day", 'required type="date" max="' + today + '"', today) +
      pick("Status", "status", statuses) +
      field(
        "Hours worked",
        "hours",
        'type="number" step="0.001" min="0" max="24"',
      ) +
      field(
        "Overtime hours",
        "overtime",
        'type="number" step="0.001" min="0" max="24"',
      ),
    "Save attendance",
    (d) => update("attendance", { ...d, id }, "Attendance saved"),
    person.name + " · " + tr("Choose a date to add or update attendance."),
  );
  const day = $('[name="day"]');
  day.onchange = () => {
    $('[name="status"]').value = person.attendance?.[day.value] || "Present";
    $('[name="hours"]').value = person.hours?.[day.value] ?? 8;
    $('[name="overtime"]').value = person.overtime?.[day.value] ?? 0;
  };
  $('[name="status"]').onchange = (e) => {
    $('[name="hours"]').value = ["Leave", "Unpaid leave", "Absent"].includes(
      e.target.value,
    )
      ? 0
      : e.target.value === "Half day"
        ? 4
        : 8;
    $('[name="overtime"]').value = 0;
  };
  day.onchange();
}
function scanTools() {
  return tools({
    db,
    user: state.user,
    hidden: state.hidden,
    show,
    error,
    form,
    field,
    partyForm,
    stockForm,
    cashForm,
    update,
    label: tr(unit()),
    addToCart(data) {
      const i = stockIndex(db.stock, data);
      if (i < 0)
        return error(
          "No match. Add this product and its barcode in Inventory first.",
        );
      if ((cart[i] || 0) >= db.stock[i].qty)
        return error("No more stock available.");
      try {
        const qty = moveQuantity(cart[i] || 0, data.qty || 1);
        if (qty > db.stock[i].qty)
          return error("Insufficient stock for this quantity.");
        cart[i] = qty;
      } catch (e) {
        return error(e.message);
      }
      $("#posSearch").value = "";
      $("#posSearch").oninput({ target: $("#posSearch") });
      billTotal();
      $("#qty" + i).scrollIntoView({ block: "center" });
    },
  });
}
function screens() {
  return bookScreens({
    db,
    stats,
    form,
    show,
    field,
    rupees,
    money,
    update,
    transaction,
    hidden: state.hidden,
  });
}
async function route(action) {
  const [a, b, c, dueAmount] = action.split(":"),
    i = +b;
  if (a === "skip") return $("#main").focus();
  if (menu.some((x) => x[0] === a)) {
    modal.close();
    return navigate(a);
  }
  if (
    state.hidden &&
    [
      "custom-invoice",
      "invoice-view",
      "invoice-copy",
      "invoice-history",
      "new-plan",
      "party-edit",
      "staff-edit",
      "product",
      "variant",
      "bill",
      "payroll",
      "order",
      "quote",
      "return",
      "scan",
      "share-card",
      "copy-reminder",
      "save-print",
      "print",
      "remind",
      "import",
      "export",
    ].includes(a)
  )
    return error(tr("Show balances to continue."));
  switch (a) {
    case "team":
    case "history":
      return teamDesk(
        {
          state,
          db,
          modal,
          show,
          error,
          field,
          download,
          changed() {
            refreshAfterClose = true;
            channel?.postMessage("refresh");
          },
        },
        a,
      );
    case "privacy-policy":
    case "activity":
    case "recovery":
    case "consolidated":
      return workspace(a, i || 0, { state, db, modal, show });
    case "pending": {
      if (!state.user)
        return show(
          tr("Sync & recovery"),
          empty("Sign in to sync your records.") + go("welcome", "Sign in"),
        );
      const draft = queue.pendingInfo();
      const status = queue.status();
      return show(
        tr("Sync & recovery"),
        draft
          ? pair("Business", esc(db.name)) +
              pair("Action", esc(tr(draft.action))) +
              pair("Revision", draft.revision + " / " + db.revision) +
              (draft.data.amount
                ? pair(
                    "Amount",
                    state.hidden
                      ? "••••"
                      : esc(draft.data.amount) + " " + currencyCode(),
                  )
                : "") +
              "<p>" +
              tr(
                "Retry sends this change with its original key. Discarding only removes the draft from this device.",
              ) +
              "</p>" +
              btn("replay", "Retry now", "primary") +
              btn("discard", "Discard draft", "secondary")
          : "<p>" +
              tr(
                status === "ready"
                  ? "No pending changes."
                  : status === "opening"
                    ? "Checking…"
                    : "Offline drafts unavailable. Reconnect and allow browser storage.",
              ) +
              "</p>" +
              btn("sync", "Retry now", "secondary"),
      );
    }
    case "replay":
    case "discard": {
      if (
        a === "discard" &&
        !confirm(
          tr("Remove this local draft? This cannot undo a confirmed entry."),
        )
      )
        return;
      sequence++;
      lock(true);
      try {
        const result = await queue.resolveDraft(a === "discard");
        if (result) {
          state = connected(result);
          setSyncIssue(null);
          channel?.postMessage("refresh");
        }
        modal.close();
        render();
        lock(false);
        message(tr(result ? "Change confirmed" : "Local draft removed"));
        if (!result) void sync();
      } catch (e) {
        lock(false);
        error(
          e.status === 409
            ? tr(
                "Conflict. Check the latest records and discard this draft before entering a corrected change.",
              )
            : e.message,
        );
      }
      return;
    }
    case "language":
      changeLanguage(b);
      root.replaceChildren();
      render();
      root
        .querySelector('[aria-pressed="true"][lang]')
        ?.focus({ preventScroll: true });
      return;
    case "customize":
      return customize(show, (saved) => {
        modal.close();
        render();
        if (!saved)
          message(
            "Your layout is temporary because browser storage is unavailable.",
          );
      });
    case "special":
      return scanTools().settings();
    case "share-card":
      return scanTools().share();
    case "devices":
      return scanTools().devices();
    case "welcome":
      return navigate("login");
    case "setup":
      return navigate("card");
    case "link-google":
      try {
        await scanTools().startGoogle(true);
      } catch (e) {
        error(e.message);
      }
      return;
    case "link-firebase":
      return navigate("firebase-link");
    case "link-phone":
      return navigate("link-phone");
    case "revoke":
      try {
        await request("revoke-others", {});
        modal.close();
        message("Other devices signed out");
      } catch (e) {
        error(e.message);
      }
      return;
    case "contacts":
      return scanTools().importContact(b === "supplier", !!b);
    case "contacts-file":
      return scanTools().file(b === "supplier", !!b);
    case "scan":
      if (b === "bill" && !$("#posSearch")) {
        await route("bill");
        if (!$("#posSearch")) return;
      }
      return scanTools().scan(b);
    case "close":
      return modal.close();
    case "switch":
      return show(
        tr("Switch business"),
        state.businesses
          .map((x, j) =>
            x.name || x !== db
              ? row(
                  "shop:" + j,
                  x.name || tr("Finish setup"),
                  state.user ? tr("Account business") : tr("Local business"),
                  db === x ? icon("check") : icon("chevron-right", 16),
                  tile("store", "violet"),
                )
              : "",
          )
          .join("") +
          (db.name
            ? primary("new", "New business")
            : primary("setup", "Set up business")) +
          (state.user
            ? go("team", "Shared shops") + go("logout", "Sign out")
            : go("welcome", "Sign in or create account")),
      );
    case "shop":
      return update("switch", { index: i }, "Business switched", "home");
    case "new":
    case "edit":
      return businessForm(a === "edit");
    case "hide":
      return update(
        "hide",
        {},
        state.hidden ? "Balances visible" : "Balances hidden",
      );
    case "calc":
      return calculator(show);
    case "search":
      return search();
    case "more":
      return show(tr("All tools"), moreMenu());
    case "cash-entry":
      return show(
        tr("New cash entry"),
        actions
          .filter(([id]) => id === "in" || id === "out")
          .map(([id, label, symbol, color]) =>
            row(
              id,
              tr(label),
              "",
              icon("chevron-right", 16),
              tile(symbol, color),
            ),
          )
          .join(""),
      );
    case "kit":
      modal.close();
      return navigate("tools/" + b);
    case "find-tool":
      if ($("#kit-search")) return $("#kit-search").focus();
      return findTool(show);
    case "preview":
      return route(
        {
          vault: "desk:privateExport",
          check: "scan:stock",
          translate: "desk:lang",
          brand: "setup",
          shop: "desk:catalog",
          helper: "desk:insight",
        }[b] || "tools",
      );
    case "desk":
      if (state.hidden && b !== "lang")
        return error("Show balances to continue.");
      return desk(action.split(":").slice(1), {
        db,
        stats,
        state,
        show,
        form,
        field,
        rupees,
        money,
        download,
        error,
        update,
        route,
        transaction,
        modal,
        importForm,
        resume: resumeBill,
      });
    case "hold":
      return holdBill();
    case "duplicate": {
      if (state.hidden) return error("Show balances to continue.");
      const t = db.entries[i];
      const selection = Object.fromEntries(t.lines.map((l) => [l.key, l.qty]));
      billPrice(db.stock, selection);
      resumedKey = "";
      cart = selection;
      billAccount =
        t.party != null && !db.parties[t.party].archived ? String(t.party) : "";
      bill();
      $("#billAccount").onchange({ target: $("#billAccount") });
      $("#tax").checked = t.lines.some((l) => l.taxRate);
      $("#taxIncluded").checked = t.lines.some((l) => l.taxIncluded);
      billTotal();
      message(
        "Check current prices, discounts, tax and payments before saving.",
      );
      return;
    }
    case "new-plan":
      return screens().newPlan();
    case "schedule":
      return screens().schedule(i);
    case "voice":
      return voiceEntry({
        form,
        field,
        cashForm,
        partyEntry,
        stats,
        error,
        khata: b === "khata",
      });
    case "recurring":
      return recurring({ db, show, money, form, field, update });
    case "repeat":
      return recurring({ db, show, money, form, field, update }, i);
    case "wallet":
      return screens().wallet();
    case "transfer":
      return screens().transfer();
    case "labels":
      return screens().labels();
    case "analysis":
      return screens().reports();
    case "payroll":
      return screens().payrollForm(i);
    case "present-all":
      return form(
        "Mark all present",
        field("Date", "day", 'required type="date"', dayKey(Date.now())),
        "Mark unrecorded days present",
        (d) => update("present-all", d, "Attendance saved"),
        "Preserves attendance already recorded.",
      );
    case "order":
      return screens().order(i);
    case "order-view":
      return screens().orderView(i, +c);
    case "utility":
      return screens().utility();
    case "quote-view":
      return screens().quote(i, +c);
    case "quote": {
      const ok = await update(
        "quote",
        { cart, ...saleOptions(), party: +billAccount },
        "Quote saved to customer",
      );
      if ((ok || queue.pendingInfo()?.action === "quote") && resumedKey)
        sessionStorage.removeItem(resumedKey);
      return ok;
    }
    case "return":
      return screens().returnForm(i);
    case "khata":
      return show(tr("Khata"), khata());
    case "period":
      return show(
        tr("Date range"),
        [7, 30]
          .map((n) =>
            row(
              "range:" + n,
              tr("Last " + n + " days"),
              "",
              period === n ? icon("check") : "",
            ),
          )
          .join(""),
      );
    case "range":
      period = i;
      modal.close();
      return render();
    case "alerts":
    case "reminders": {
      if (a === "alerts")
        update("seen", { count: stats.low.length + stats.overdue.length });
      return show(
        tr(a === "alerts" ? "Notifications" : "Reminders"),
        go("desk:watch", "Notification center") +
          stats.overdue.map((p) => partyRow(p, true)).join("") +
          upcoming(db)
            .filter((r) => r.due <= dayKey(Date.now() + 3 * DAY))
            .map(upcomingRow)
            .join("") +
          (a === "alerts" ? lowRows() : "") ||
          empty("You’re all caught up", "circle-check"),
      );
    }
    case "customer":
    case "supplier":
      return partyForm(a === "supplier");
    case "party":
      return party(i);
    case "credit":
    case "settle":
      return partyEntry(i, a === "settle");
    case "in":
    case "out":
      return cashForm(a === "in");
    case "entry":
      return details(i);
    case "stock":
      return stockForm();
    case "inventory-report":
      return inventoryReport();
    case "adjust":
      return adjustment(db.stock[i], i, { form, field, update });
    case "variant": {
      const { name, brand, supplier, category, unit } = db.stock[i];
      return stockForm(undefined, { name, brand, supplier, category, unit });
    }
    case "product":
      return stockForm(i);
    case "custom-invoice":
      return customInvoice(invoiceContext(), {}, b == null ? null : i);
    case "invoice-view":
      return openInvoice(invoiceContext(), i);
    case "invoice-copy":
      return customInvoice(invoiceContext(), db.invoiceBook?.documents[i]);
    case "invoice-history":
      return invoiceHistory(invoiceContext());
    case "bill":
      resumedKey = "";
      cart = {};
      billAccount = "";
      return bill();
    case "minus":
    case "plus":
      cart[i] = Math.max(
        0,
        Math.min(
          db.stock[i].qty,
          (Math.round((Number(cart[i]) || 0) * 1000) +
            (a === "plus" ? 1000 : -1000)) /
            1000,
        ),
      );
      if (!cart[i]) delete cart[i];
      return billTotal();
    case "record": {
      const ok = await update(
        "sale",
        {
          cart,
          ...saleOptions(),
          tender: modal.querySelector('[name="tender"]').value,
          party: billAccount === "" ? null : +billAccount,
          paid: billAccount === "" ? null : $("#paid").value,
          due: billAccount === "" ? "" : $('[name="due"]').value,
        },
        "Bill saved",
      );
      if ((ok || queue.pendingInfo()?.action === "sale") && resumedKey)
        sessionStorage.removeItem(resumedKey);
      return ok;
    }
    case "reverse": {
      if (state.hidden)
        return error("Show balances before reversing an entry.");
      const t = db.entries[i],
        number = db.entries.length - i;
      return form(
        tr("Reverse entry #") + number,
        pair(entryLabel(t), esc(t.name)) +
          pair("Cash adjustment", money(-t.cash, true)) +
          (t.delta ? pair("Khata adjustment", money(-t.delta, true)) : "") +
          (t.lines
            ? `<p>${tr("Sold quantities will return to stock.")}</p>`
            : "") +
          field("Reason", "reason", 'required maxlength="80"'),
        "Confirm reversal",
        (d) => update("reverse", { ...d, number }, "Reversal recorded"),
        "The original entry stays in your records. An opposite entry will be recorded today.",
      );
    }
    case "statement-range":
      return statementRange(i);
    case "week":
      return statement(i, dayKey(Date.now() - 6 * DAY), dayKey(Date.now()));
    case "statement":
      return statement(i);
    case "print":
    case "save-print":
      try {
        await outputDocument(state, db, modal, a === "save-print");
      } catch (e) {
        error(e.message);
      }
      return;
    case "report":
      return report();
    case "remind":
      return remind(i);
    case "copy-reminder":
      try {
        await navigator.clipboard.writeText($("#reminder").value);
        $('[data-action="copy-reminder"]').textContent = tr("Copied");
      } catch {
        error("Select the message and copy it manually.");
      }
      return;
    case "login":
    case "signup":
    case "password":
    case "reset":
      return accountForm(a);
    case "copy-code":
      try {
        await navigator.clipboard.writeText($(".recovery").textContent);
        $('[data-action="copy-code"]').textContent = tr("Copied");
      } catch {
        error("Select the code and copy it manually.");
      }
      return;
    case "link-guest":
      if (state.hidden) return error(tr("Show balances to continue."));
      if (queue.pendingCount())
        return error(tr("Review your pending change first."));
      return linkGuest({ state, db, modal, show, field, error, channel });
    case "logout":
      lock(true);
      try {
        await request("logout", {});
        channel?.postMessage("session");
        signOut();
        lock(false);
        message("Signed out");
      } catch (e) {
        lock(false);
        error(e.message);
      }
      return;
    case "import":
      return importForm();
    case "party-edit":
      return partyForm(stats.all[i].supplier, i);
    case "staff-add":
      return staffForm();
    case "staff-edit":
      return staffForm(i);
    case "staff-view":
      return staffDetails(i);
    case "attendance":
      return attendanceForm(i);
    case "wages":
      return form(
        "Pay staff",
        pair("Staff member", esc(db.staff[i].name)) +
          rupees(undefined, dueAmount ? Number(dueAmount) / 100 : "") +
          field(
            "Pay month",
            "payMonth",
            'type="month" required',
            c || dayKey(Date.now()).slice(0, 7),
          ) +
          `<label><input type="checkbox" name="advance">${tr("Salary advance")}</label>` +
          field("Note (optional)", "note", 'maxlength="80"'),
        "Record cash out",
        (d) =>
          update("wages", { ...d, id: i }, "Payment recorded in the cash book"),
      );
    case "filter":
      filter = b;
      render();
      return;
    case "export": {
      if (state.hidden) return message("Show balances before exporting.");
      if (!db.name)
        return form(
          "Name this backup",
          textField("Business name") + textField("Owner", "owner"),
          "Download records",
          (details) => {
            exportRecords({ ...db, ...details });
            modal.close();
          },
          "These details are used only in the file so you can restore it later.",
        );
      return exportRecords(db);
    }
  }
}
async function exportRecords(shop) {
  if (state.user) {
    try {
      const backup = await permit(state, shop, "json");
      return download(JSON.stringify(backup), "application/json", "json");
    } catch (e) {
      return error(e.message);
    }
  }
  const { id, revision, ...business } = shop;
  download(
    JSON.stringify({
      version: 1,
      currency: currencyCode(),
      unit: currencyCode() === "PKR" ? "paisa" : "minor",
      business,
    }),
    "application/json",
    "json",
  );
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("button[data-action]");
  if (busy || root.hidden) return;
  if (button?.dataset.action === "sync" && state) {
    if (modal.open) modal.close();
    void queue.prepareDrafts(state.user, db, showSyncStatus);
    return sync();
  }
  if (button?.dataset.action === "retry") return start();

  if (button && state)
    return route(button.dataset.action).catch((e) => error(e.message));
  if (e.target === modal) {
    const r = modal.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      modal.close();
  }
});
document.addEventListener("keydown", (e) => {
  if (!state || root.hidden || busy || modal.open || $(".camera-panel")) return;
  if (!e.target.closest("input,textarea,select,[contenteditable]")) {
    const id = e.altKey
      ? { c: "cash-entry", b: "bill", p: "customer" }[e.key.toLowerCase()]
      : e.key === "/"
        ? "search"
        : null;
    if (id) {
      e.preventDefault();
      return route(id);
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search();
  }
});
modal.addEventListener("close", () => {
  if (!modal.open) {
    paintDraft = null;
    modal.innerHTML = "";
    if (opener?.isConnected && !opener.closest("[hidden]"))
      opener.focus({ preventScroll: true });
    else root.querySelector("#main")?.focus({ preventScroll: true });
    opener = null;
    if (refreshAfterClose || syncIssue) {
      refreshAfterClose = false;
      void sync();
    }
  }
});
modal.addEventListener("cancel", (e) => {
  if (busy) e.preventDefault();
});
