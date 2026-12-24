import {
  customize,
  displaySettings,
  renderHome,
  visible,
} from "./customize.js";
import { changeLanguage, tr } from "./language.js";
import { suggestItems } from "./catalog.js";
import { billFilters, billRow, matchesBill, receipt } from "./bills.js";
import {
  directory,
  toolPage,
  toolPreview,
  installmentPage,
  planPreview,
  moreMenu,
  findTool,
} from "./extras.js";
import { stockIndex } from "./extract.js";
import { tools, scanButton } from "./scan-tools.js";
import { DAY, dayKey, history, summary, toPaisa } from "./ledger.js";
import {
  connected,
  guest,
  guestKey,
  load,
  loadPreferred,
  preference,
  request,
  saveGuest,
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
  sequence++;
  refreshAfterClose = false;
  modal.close();
  modal.innerHTML = "";
  state = guest();
  cart = {};
  billAccount = "";
  setSyncIssue(null);
  root.replaceChildren();
  location.hash = "login";
  if (reason) message(reason);
}
async function update(action, data, notice = "", destination = "") {
  if (busy) return;
  sequence++;
  lock(true);
  try {
    if (!state.user) {
      state = saveGuest(state, action, data);
    } else if (action === "hide") {
      state.hidden = !state.hidden;
      preference("hidden." + state.user.id, state.hidden);
    } else if (action === "seen") {
      db.seen = data.count;
      preference("seen." + db.id, data.count);
    } else {
      const result =
        action === "switch"
          ? await load(state.businesses[data.index].id)
          : await request("command", {
              user: state.user.id,
              shop: db.id,
              revision: db.revision,
              action,
              data,
            });
      if (!result.user || result.user.id !== state.user.id) {
        lock(false);
        return signOut("Sign in again to continue.");
      }
      state = connected(result);
      setSyncIssue(null);
      channel?.postMessage("refresh");
    }
    modal.close();
    if (destination) navigate(destination);
    else render();
    lock(false);
    if (notice)
      message(notice + (state.temporary ? " · Temporary session only" : ""));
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
  const box = $("#sync-status");
  if (!box) return;
  box.hidden = !syncIssue;
  if (!syncIssue) return;
  box.querySelector("span").textContent = syncIssue;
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
async function start() {
  root.replaceChildren();
  let result;
  try {
    result = await loadPreferred();
    if (result.owner) {
      location.replace("#owner");
      return;
    }
    state = result.user ? connected(result) : guest();
  } catch (e) {
    root.innerHTML =
      '<section class="card unavailable"><h2>Sprint Katha</h2><p class="notice">' +
      esc(e.message) +
      "</p>" +
      btn("retry", "Retry", "primary") +
      btn("guest", "Open browser records", "secondary") +
      "</section>";
    return;
  }
  refresh();
}
window.addEventListener("storage", (e) => {
  if (!state || busy) return;
  if (!state.user && e.key === guestKey) {
    modal.close();
    state = guest();
    render();
    message("Updated from another tab");
  }
});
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
        esc(unit()) +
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
  tr(p.balance ? (p.supplier ? "To pay" : "To receive") : "Settled");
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
  const split = t.bill && t.cash && t.delta;
  const val = split ? t.cash + t.delta : t.cash || t.delta;
  return row(
    "entry:" + stats.indices.get(t),
    t.name,
    t.note + (isReversed(t) ? " · " + tr("Reversed") : ""),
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
      .slice()
      .sort((a, b) => (b.created || 0) - (a.created || 0))
      .filter(
        (p) =>
          match(p.name + " " + (p.phone || ""), q) &&
          (filter === "All" ||
            (filter === "Settled" && !p.balance) ||
            (filter === "Open" && p.balance) ||
            (filter === "Overdue" && stats.overdue.includes(p))),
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
          match(t.name + " " + t.note + " " + (t.description || ""), q) &&
          (filter === "All" ||
            (filter === "Cash in" && t.cash > 0) ||
            (filter === "Cash out" && t.cash < 0) ||
            (filter === "Credit" && t.delta > 0)),
      )
      .map(transaction);
  } else if (page === "inventory") {
    rows = db.stock
      .map((p, i) =>
        match(p.name + " " + (p.barcode || ""), q) &&
        (filter === "All" || p.qty < 5)
          ? row(
              "product:" + i,
              p.name,
              p.qty + " " + tr("in stock"),
              amount(p.price, "Per unit", p.qty < 5 ? "bad" : ""),
              tile("package", p.qty < 5 ? "orange" : "violet"),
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
    control,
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
    tabs = clients
      ? ["All", "Open", "Overdue", "Settled"]
      : ["All", "Open", "Settled"];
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
    tabs = ["All", "Cash in", "Cash out", "Credit"];
  } else if (page === "bills") {
    label = "Bill history";
    tabs = billFilters;
    control = primary("bill", "New bill");
    const bills = db.entries.filter((t) => t.bill && !isReversed(t));
    metrics = [
      ["Active bills", bills.length],
      ["Cash sales", money(bills.reduce((n, t) => n + t.cash, 0)), "good"],
      ["Credit sales", money(bills.reduce((n, t) => n + t.delta, 0)), "accent"],
    ];
  } else {
    label = "Products";
    control = primary("stock", "Add stock");
    metrics = [
      ["Products", db.stock.length],
      ["Low stock", stats.low.length, "bad"],
      [
        "Retail value",
        money(db.stock.reduce((n, x) => n + x.price * x.qty, 0)),
      ],
    ];
    tabs = ["All", "Low stock"];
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
    heading(db, page, control) +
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
function otherPage() {
  if (page === "installments") return installmentPage(db);
  if (page === "tools") return toolPage(db);
  if (page === "staff")
    return (
      heading(db, page, primary("staff-add", "Add staff")) +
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
  if (root.hidden) return;
  page = menu.find(([id]) => location.hash === "#" + id)?.[0] || "home";
  current();
  renderedDay = dayKey(Date.now());
  const content =
    page === "home"
      ? dashboard()
      : ["customers", "suppliers", "cash", "bills", "inventory"].includes(page)
        ? listPage()
        : otherPage();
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
  showSyncStatus();
  document.title =
    (page === "home"
      ? db.name || tr("Home")
      : tr(menu.find(([id]) => id === page)[1])) + " · Sprint Katha";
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
    if (action === "email" || action.startsWith("approve/")) {
      window.history.replaceState(null, "", "#home");
      if (action === "email") {
        if (!state.user) accountForm("login");
      } else scanTools().approve(action.slice(8));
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
  if (modal.open) {
    $("#error").textContent = text;
    $("#error").scrollIntoView({ block: "nearest" });
  } else message(text);
}
function show(name, body) {
  modal.innerHTML =
    title(name, tool("close", "x", "Close")) +
    '<div class="inner">' +
    body +
    '<div id="error" role="alert"></div></div>';
  modal.querySelector("h2").id = "modalTitle";
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  const first = modal.querySelector("input") || modal.querySelector("button");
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
    tr(label).replace("(Rs)", "(" + unit() + ")"),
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
      dateField(p?.due),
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
  const p = stats.all[id];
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
      (p.email ? pair("Email", esc(p.email)) : "") +
      (p.address ? pair("Address", esc(p.address)) : "") +
      (p.cnic ? pair("CNIC", "•••••-•••••••-" + esc(p.cnic.slice(-1))) : "") +
      (p.due ? pair("Due date", esc(p.due)) : "") +
      pair("Opening balance", money(p.opening)) +
      '<div class="inline">' +
      btn(
        "credit:" + id,
        p.supplier ? "Add purchase" : "Give credit",
        "secondary",
      ) +
      (p.balance
        ? btn(
            "settle:" + id,
            p.supplier ? "Pay supplier" : "Receive cash",
            "primary",
          )
        : "") +
      "</div>" +
      go("party-edit:" + id, "Edit account") +
      go("statement:" + id, "View statement") +
      (p.balance && !p.supplier ? go("remind:" + id, "Payment reminder") : "") +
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
      (settle ? "" : dateField()),
    "Save entry",
    (d) => update(settle ? "settle" : "credit", { ...d, id }, "Entry saved"),
  );
}
function cashForm(incoming) {
  form(
    incoming ? "Cash in" : "Cash out",
    scanButton(incoming ? "in" : "out", "Scan a bill") +
      rupees() +
      textField("Description"),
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
function stockForm(id) {
  const item = db.stock[id];
  if (item && state.hidden) {
    modal.close();
    return message("Show balances to edit existing prices.");
  }
  form(
    item ? "Restock" : "Add stock",
    (item ? "" : scanButton("stock", "Scan label or invoice")) +
      (item
        ? pair(item.name, item.qty + " " + tr("in stock"), true)
        : textField("Product name") +
          '<div class="stock-catalog"><label>' +
          tr("Suggested items by category") +
          '<select></select></label><div class="suggestions" role="group" aria-label="Product suggestions"></div></div>') +
      field(
        "Barcode or SKU (optional)",
        "barcode",
        'maxlength="48"',
        item?.barcode,
      ) +
      field(
        "Quantity to add",
        "qty",
        'required type="number" inputmode="numeric" step="1" min="' +
          (item ? 0 : 1) +
          '" max="99999"',
        "1",
      ) +
      rupees("Unit price (Rs)", item ? item.price / 100 : ""),
    item ? "Update stock" : "Add product",
    (d) => update("stock", { ...d, id }, "Stock updated"),
  );
  if (!item)
    suggestItems(
      $("#modal .stock-catalog"),
      db.profile?.type,
      db.stock,
      $('#modal input[name="name"]'),
    );
}
function bill() {
  if (!db.stock.some((p) => p.qty > 0))
    return show(
      tr("New bill"),
      empty("Add stock before creating a bill.", "package") +
        primary("stock", "Add stock"),
    );
  const items = db.stock
    .map(
      (p, i) =>
        `<div class="row"><span class="who">${esc(p.name)}<small>${money(p.price)} · ${p.qty} ${tr("left")}</small></span><div class="quantity">${btn("minus:" + i, icon("minus", 15), "", "Remove one " + p.name)}<span id="qty${i}">${cart[i] || 0}</span>${btn("plus:" + i, icon("plus", 15), "", "Add one " + p.name)}</div></div>`,
    )
    .join("");
  show(
    tr("New bill"),
    "<p>" +
      esc(modeLabel()) +
      "</p>" +
      scanButton("bill", "Scan product") +
      items +
      "<label>" +
      tr("Payment") +
      '<select id="billAccount"><option value="">' +
      tr("Cash · Walk-in customer") +
      "</option>" +
      stats.customers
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
      tr("Cash paid now") +
      " (" +
      esc(unit()) +
      ')<input id="paid" inputmode="decimal" maxlength="12" value="0"></label><p>' +
      tr(
        "Enter 0 for full credit. Any remaining amount goes to the customer’s khata.",
      ) +
      "</p>" +
      dateField() +
      '</div><div id="total"></div>' +
      btn("record", "Save bill", "primary"),
  );
  $("#billAccount").value = billAccount;
  $("#billAccount").onchange = (e) => {
    billAccount = e.target.value;
    $("#split").hidden = billAccount === "";
    $("#paid").value = "0";
    $('[name="due"]').value = "";
    billTotal();
  };
  $("#paid").oninput = billTotal;
  billTotal();
}
function billTotal() {
  const total = Object.entries(cart).reduce(
    (n, [i, q]) => n + q * db.stock[i].price,
    0,
  );
  $("#total").innerHTML = pair("Bill total", money(total));
  let valid = total > 0;
  if (billAccount !== "") {
    try {
      const paid = toPaisa($("#paid").value);
      if (paid > total) throw Error("Cash paid exceeds the bill.");
      $("#total").innerHTML += pair("On credit", money(total - paid));
      $("#error").textContent = "";
    } catch (e) {
      valid = false;
      $("#error").textContent = e.message;
    }
  } else $("#error").textContent = "";
  $('[data-action="record"]').disabled = !valid;
  db.stock.forEach((p, i) => {
    $("#qty" + i).textContent = cart[i] || 0;
    $('[data-action="minus:' + i + '"]').disabled = !cart[i];
    $('[data-action="plus:' + i + '"]').disabled = (cart[i] || 0) >= p.qty;
  });
}
function details(i) {
  const t = db.entries[i];
  const reversed = isReversed(t);
  const number = db.entries.length - i;
  const content = t.bill
    ? receipt(t, db.name, number, reversed, money)
    : '<div class="big">' +
      money(
        t.reverses && t.method === "Split"
          ? t.cash + t.delta
          : t.cash || t.delta,
      ) +
      "</div>" +
      pair("Entry", "#" + number + (reversed ? " · " + tr("Reversed") : "")) +
      (db.name ? pair("Business", esc(db.name)) : "") +
      pair("Account", esc(t.name)) +
      pair("Payment", esc(tr(t.method))) +
      (t.reverses
        ? pair("Cash adjustment", money(t.cash, true)) +
          pair("Khata adjustment", money(t.delta, true))
        : "") +
      pair("Date", dayKey(t.time) + " · " + timeOf(t.time)) +
      (t.description ? pair("Note", esc(t.description)) : "") +
      (t.lines || [])
        .map((x) => pair(x.name + " × " + x.qty, money(x.price * x.qty)))
        .join("");
  show(
    t.bill ? "Bill #" + t.bill : t.note,
    content +
      (t.party != null ? go("party:" + t.party, "Open account") : "") +
      (t.bill
        ? primary("print", "Print / Save PDF", "receipt-text")
        : go("print", "Print / Save PDF")) +
      (t.reverses
        ? go("entry:" + (db.entries.length - t.reverses), "View original entry")
        : reversed
          ? ""
          : go("reverse:" + i, "Reverse entry")),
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
      .filter((p) => match(p.name + " " + (p.phone || ""), q))
      .map((x) => partyRow(x));
    const products = db.stock.map((p, i) =>
      match(p.name + " " + (p.barcode || ""), q)
        ? row(
            "product:" + i,
            p.name,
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
      [...people, ...products, ...links].join("") || empty("No matches");
  }
  $("#query").oninput = draw;
  draw();
}
const lowRows = () =>
  stats.low
    .map((x) =>
      row(
        "product:" + db.stock.indexOf(x),
        x.name,
        "Low stock · " + x.qty + " left",
        icon("chevron-right", 16),
        tile("package", "orange"),
      ),
    )
    .join("");
function statement(id) {
  const p = stats.all[id];
  let balance = p.opening;
  const lines = db.entries
    .filter((t) => t.party === id)
    .reverse()
    .map((t) => {
      balance += t.delta;
      return (
        '<div class="statement"><p>' +
        dayKey(t.time) +
        " · " +
        esc(t.note) +
        (t.description ? " · " + esc(t.description) : "") +
        "</p>" +
        pair("Change", money(t.delta, true)) +
        pair("Balance", money(balance)) +
        "</div>"
      );
    });
  show(
    "Account statement",
    (db.name ? pair("Business", esc(db.name)) : "") +
      pair("Account", esc(p.name)) +
      pair("Opening balance", money(p.opening)) +
      lines.join("") +
      pair(openBalance(p), money(p.balance)) +
      go("print", "Print / Save PDF"),
  );
}
function remind(id) {
  if (state.hidden) return error("Show balances before sharing a reminder.");
  const p = stats.all[id];
  const note =
    "Hello " +
    p.name +
    ", your balance" +
    (db.name ? " with " + db.name : "") +
    " is " +
    unit() +
    " " +
    currency.format(p.balance / 100) +
    (p.due ? ", due " + p.due : "") +
    ". Thank you.";
  const number = (p.phone || "")
    .replace(/\D/g, "")
    .replace(/^00/, "")
    .replace(/^0/, "92");
  show(
    "Payment reminder",
    '<p class="notice" id="reminder">' +
      esc(note) +
      "</p>" +
      (number ? pair("WhatsApp recipient", "+" + esc(number)) : "") +
      "<p>Review the recipient and send the message in WhatsApp.</p>" +
      '<a class="primary share" target="_blank" rel="noopener noreferrer" href="https://wa.me/' +
      number +
      "?text=" +
      encodeURIComponent(note) +
      '">Open WhatsApp</a>' +
      go("copy-reminder", "Copy message"),
  );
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
        "Cash report",
        (db.name ? pair("Business", esc(db.name)) : "") +
          pair("Period", d.from + " — " + d.to) +
          pair("Opening cash", money(opening)) +
          pair("Cash in", money(incoming)) +
          pair("Cash out", money(outgoing)) +
          pair("Closing cash", money(opening + incoming - outgoing)) +
          go("print", "Print / Save PDF") +
          btn("csv", "Download transactions (CSV)", "link") +
          "<h3>Transactions</h3>" +
          (rows.map(transaction).join("") ||
            empty("No entries in this period.")),
      );
      $('[data-action="csv"]').onclick = () => {
        if (state.hidden) return error("Show balances before exporting.");
        const cell = (x) =>
          '"' +
          String(x)
            .replace(/^[=+@-]/, "'$&")
            .replaceAll('"', '""') +
          '"';
        const records = rows.map((t) =>
          [
            dayKey(t.time),
            timeOf(t.time),
            cell(t.name),
            cell(t.note),
            cell(t.description || ""),
            cell(t.method),
            (t.cash / 100).toFixed(2),
            (t.delta / 100).toFixed(2),
          ].join(","),
        );
        download(
          "Date,Time,Account,Entry,Note,Method,Cash " +
            currencyCode() +
            ",Khata change " +
            currencyCode() +
            "\r\n" +
            records.join("\r\n"),
          "text/csv",
          "csv",
        );
      };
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
            "Save your recovery code",
            "<p>Store this code somewhere private. You’ll need it to reset your password. It’s shown only once.</p>" +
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
function importForm() {
  if (state.hidden) return message("Show balances before importing.");
  show(
    "Import records",
    '<p>Choose a Sprint Katha JSON export. This creates a separate business and leaves existing records intact.</p><label>Backup file<input id="backup" type="file" accept=".json,application/json"></label>',
  );
  $("#backup").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 1500000) return error("Choose a backup under 1.5 MB.");
    try {
      const data = JSON.parse(await file.text());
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
      error("Choose a valid Sprint Katha business backup.");
    }
  };
}

function staffForm(id) {
  const p = db.staff[id],
    title = p ? "Edit staff" : "Add staff";
  form(
    title,
    textField("Name", "name", p?.name) +
      textField("Role", "role", p?.role) +
      phone(p?.phone),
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
      '<div class="inline">' +
      btn("attendance:" + id, "Attendance", "secondary") +
      btn("wages:" + id, "Pay staff", "primary") +
      "</div>" +
      "<h3>" +
      tr("Attendance") +
      "</h3>" +
      (attendance.map(([day, status]) => pair(day, esc(status))).join("") ||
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
      '<label>Status<select name="status"><option>Present</option><option>Absent</option><option>Half day</option><option>Leave</option></select></label>',
    "Save attendance",
    (d) => update("attendance", { ...d, id }, "Attendance saved"),
    person.name + " · Choose a date to add or update attendance.",
  );
  const day = $('[name="day"]');
  day.onchange = () => {
    $('[name="status"]').value = person.attendance?.[day.value] || "Present";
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
    label: unit(),
    addToCart(data) {
      const i = stockIndex(db.stock, data);
      if (i < 0)
        return error(
          "No match. Add this product and its barcode in Inventory first.",
        );
      if ((cart[i] || 0) >= db.stock[i].qty)
        return error("No more stock available.");
      cart[i] = (cart[i] || 0) + 1;
      billTotal();
      $("#qty" + i).scrollIntoView({ block: "center" });
    },
  });
}
async function route(action) {
  const [a, b] = action.split(":"),
    i = +b;
  if (a === "skip") return $("#main").focus();
  if (menu.some((x) => x[0] === a)) {
    modal.close();
    return navigate(a);
  }
  switch (a) {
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
            ? go("logout", "Sign out")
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
    case "find-tool":
      return findTool(show);
    case "preview":
      return toolPreview(b, show);
    case "new-plan":
      return show(tr("New installment plan"), planPreview());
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
        stats.overdue.map((p) => partyRow(p, true)).join("") +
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
    case "product":
      return stockForm(i);
    case "bill":
      cart = {};
      billAccount = "";
      return bill();
    case "minus":
    case "plus":
      cart[i] = Math.max(
        0,
        Math.min(db.stock[i].qty, (cart[i] || 0) + (a === "plus" ? 1 : -1)),
      );
      if (!cart[i]) delete cart[i];
      return billTotal();
    case "record":
      return update(
        "sale",
        {
          cart,
          party: billAccount === "" ? null : +billAccount,
          paid: billAccount === "" ? null : $("#paid").value,
          due: billAccount === "" ? "" : $('[name="due"]').value,
        },
        "Bill saved",
      );
    case "reverse": {
      if (state.hidden)
        return error("Show balances before reversing an entry.");
      const t = db.entries[i],
        number = db.entries.length - i;
      return form(
        "Reverse entry #" + number,
        pair(t.note, esc(t.name)) +
          pair("Cash adjustment", money(-t.cash, true)) +
          (t.delta ? pair("Khata adjustment", money(-t.delta, true)) : "") +
          (t.lines ? "<p>Sold quantities will return to stock.</p>" : "") +
          field("Reason", "reason", 'required maxlength="80"'),
        "Confirm reversal",
        (d) => update("reverse", { ...d, number }, "Reversal recorded"),
        "The original entry stays in your records. An opposite entry will be recorded today.",
      );
    }
    case "statement":
      return statement(i);
    case "print":
      if (state.hidden) return error("Show balances before printing.");
      return window.print();
    case "report":
      return report();
    case "remind":
      return remind(i);
    case "copy-reminder":
      try {
        await navigator.clipboard.writeText($("#reminder").textContent);
        $('[data-action="copy-reminder"]').textContent = "Copied";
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
        $('[data-action="copy-code"]').textContent = "Copied";
      } catch {
        error("Select the code and copy it manually.");
      }
      return;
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
          rupees() +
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
function exportRecords(shop) {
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
  if (button?.dataset.action === "sync") return sync();
  if (button?.dataset.action === "retry") return start();
  if (button?.dataset.action === "guest") {
    state = guest();
    return render();
  }
  if (button && state) return route(button.dataset.action);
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
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search();
  }
});
modal.addEventListener("close", () => {
  if (!modal.open) {
    modal.innerHTML = "";
    if (refreshAfterClose || syncIssue) {
      refreshAfterClose = false;
      void sync();
    }
  }
});
modal.addEventListener("cancel", (e) => {
  if (busy) e.preventDefault();
});
start();
