import {
  DAY,
  applyParty,
  dayKey,
  demo,
  history,
  newBusiness,
  sale,
  summary,
  addEntry,
  toPaisa,
} from "./ledger.js";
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
  key = "sprint-katha.v1";
const initial = () => ({
  businesses: [demo(), demo(0.6)],
  active: 0,
  hidden: false,
});
let state,
  canSave = true;
try {
  state = JSON.parse(localStorage.getItem(key)) || initial();
  if (!state.businesses?.[state.active]) throw Error();
  localStorage.setItem(key, JSON.stringify(state));
} catch {
  state = initial();
  canSave = false;
}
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
  $("#toast").textContent = text;
  timer = setTimeout(() => ($("#toast").textContent = ""), 3200);
}
function current() {
  db = state.businesses[state.active];
  stats = summary(db);
  series = history(db, period);
}
function update(change, notice = "", destination = "") {
  const next = structuredClone(state);
  try {
    change(next.businesses[next.active], next);
  } catch (e) {
    return error(e.message);
  }
  if (canSave) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      return error("Could not save. Check your browser storage and try again.");
    }
  }
  modal.close();
  state = next;
  if (destination) navigate(destination);
  else render();
  if (notice) message(notice + (canSave ? "" : " · Temporary session only"));
}
window.addEventListener("storage", (e) => {
  if (e.key === key && e.newValue) {
    state = JSON.parse(e.newValue);
    modal.close();
    render();
    message("Updated from another tab");
  }
});
const currency = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
function money(n, sign = false) {
  const prefix = n < 0 ? "− " : sign && n > 0 ? "+ " : "";
  return (
    '<span class="money">' +
    (state.hidden
      ? "••••••"
      : prefix + "<small>Rs</small> " + currency.format(Math.abs(n) / 100)) +
    "</span>"
  );
}
const amount = (n, sub = "", cls = "", sign = false) =>
  '<span class="amount ' +
  cls +
  '">' +
  money(n, sign) +
  (sub ? "<small>" + esc(sub) + "</small>" : "") +
  "</span>";
const primary = (a, t, s = "plus") => btn(a, icon(s, 18) + esc(t), "primary");
const card = (name, body, control = "") =>
  '<section class="card">' + title(name, control) + body + "</section>";
const modeLabel = () =>
  db.demo
    ? "Demo business · Changes stay on this browser"
    : "Local business · Saved on this browser only";
const dueLabel = (p) =>
  p.due && p.balance
    ? "Due " + shortDate(Date.parse(p.due + "T12:00:00+05:00"))
    : "";
const openBalance = (p) =>
  p.balance ? (p.supplier ? "To pay" : "To receive") : "Settled";
function partyRow(p, overdue = false) {
  const late = stats.overdue.includes(p);
  const sub = late
    ? Math.round((Date.parse(dayKey(Date.now())) - Date.parse(p.due)) / DAY) +
      "d overdue"
    : p.phone ||
      dueLabel(p) ||
      (p.last ? "Last entry · " + shortDate(p.last) : "Opening balance");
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
function transaction(t) {
  const stamp =
    dayKey(t.time) === dayKey(Date.now())
      ? timeOf(t.time).toLowerCase()
      : shortDate(t.time);
  const val = t.cash || t.delta;
  return row(
    "entry:" + db.entries.indexOf(t),
    t.name,
    t.note,
    '<span class="method">' +
      esc(t.method) +
      "</span>" +
      amount(
        val,
        stamp,
        t.cash ? (val > 0 ? "good" : "bad") : "accent",
        !!t.cash,
      ),
    face(t.name, t.party ?? 4),
  );
}
const recent = (limit = 4) =>
  db.entries.slice(0, limit).map(transaction).join("") ||
  empty("Your first entry will appear here.");
const trend = () =>
  `<section class="card trend"><div class="section"><span>Cash in hand</span>${btn("period", "Last " + period + " days" + icon("chevron-down", 15), "period")}</div><div class="fig">${money(stats.cash)}<span class="${stats.net < 0 ? "bad" : "good"}">${icon(stats.net < 0 ? "trending-down" : "trending-up", 17)}${money(stats.net, true)} today</span></div>${graph(series, state.hidden)}</section>`;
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
        name,
        count + " " + (count === 1 ? id.slice(0, -1) : id),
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
function dashboard() {
  return (
    '<div class="grid">' +
    trend() +
    '<section class="card summary">' +
    title("Khata summary", tool("reports", "arrow-up-right", "View reports")) +
    khata() +
    "</section>" +
    card("Recent transactions", recent(), go("cash", "View all")) +
    card(
      "Overdue",
      stats.overdue
        .slice(0, 3)
        .map((x) => partyRow(x, true))
        .join("") || empty("No overdue customers", "circle-check"),
      go("reminders", "View all"),
    ) +
    "</div>"
  );
}
function counts(items) {
  return (
    '<div class="counts">' +
    items
      .map(
        ([label, val, col]) =>
          '<div class="card"><p>' +
          esc(label) +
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
  } else if (page === "cash" || page === "bills") {
    rows = db.entries
      .filter(
        (t) =>
          match(t.name + " " + t.note + " " + (t.description || ""), q) &&
          (page !== "bills" || t.bill) &&
          (filter === "All" ||
            (filter === "Cash in" && t.cash > 0) ||
            (filter === "Cash out" && t.cash < 0) ||
            (filter === "Credit" && !t.cash)),
      )
      .map(transaction);
  } else if (page === "inventory") {
    rows = db.stock
      .map((p, i) =>
        match(p.name, q) && (filter === "All" || p.qty < 5)
          ? row(
              "product:" + i,
              p.name,
              p.qty + " in stock",
              amount(p.price, "Per unit", p.qty < 5 ? "bad" : ""),
              tile("package", p.qty < 5 ? "orange" : "violet"),
            )
          : "",
      )
      .filter(Boolean);
  }
  return rows.join("") || empty("No matching entries");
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
      btn("out", icon("arrow-up-right", 18) + "Cash out", "secondary") +
      "</div>";
    metrics = [
      ["Cash in hand", money(stats.cash)],
      ["In today", money(stats.incoming), "good"],
      ["Out today", money(stats.outgoing), "bad"],
    ];
    tabs = ["All", "Cash in", "Cash out", "Credit"];
  } else if (page === "bills") {
    label = "Sales history";
    control = primary("bill", "New bill");
    const bills = db.entries.filter((t) => t.bill);
    metrics = [
      ["Bills", bills.length],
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
    '<input type="search" aria-label="Search list" id="listSearch" placeholder="Search…" value="' +
    esc(query) +
    '"></label>';
  const chips = tabs
    .map((t) => btn("filter:" + t, t, t === filter ? "selected" : ""))
    .join("");
  return (
    heading(db, page, control) +
    counts(metrics) +
    card(
      label,
      '<div class="filters">' +
        chips +
        '</div><div id="rows">' +
        lists() +
        "</div>",
      search,
    )
  );
}
function otherPage() {
  if (page === "staff")
    return (
      heading(db, page, primary("staff-add", "Add staff")) +
      card(
        "Team",
        [{ name: db.owner, role: "Owner" }, ...db.staff]
          .map((p, i) =>
            row(
              "staff-view:" + i,
              p.name,
              p.role,
              icon("chevron-right", 18),
              face(p.name, i),
            ),
          )
          .join(""),
      )
    );
  if (page === "reports")
    return (
      heading(db, page) +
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
    card(
      "Business",
      pair("Name", esc(db.name)) +
        pair("Owner", esc(db.owner)) +
        pair("Currency", "PKR") +
        pair("Time zone", "Asia/Karachi") +
        row(
          "switch",
          "Switch business",
          "Choose or add a shop",
          icon("chevron-right", 18),
          tile("store", "violet"),
        ),
      go("edit", "Edit"),
    ) +
    card(
      "Privacy & data",
      row(
        "hide",
        state.hidden ? "Show balances" : "Hide balances",
        "Mask amounts across Sprint Katha",
        icon("chevron-right", 18),
        tile(state.hidden ? "eye-off" : "eye", "blue"),
      ) +
        '<p class="notice">' +
        (db.demo
          ? "This business contains sample records. Create a separate business to start with empty books. "
          : "") +
        "Records are kept only in this browser on this site. Clearing site data removes them. Guest access has no account protection, sync or cloud backup.</p>" +
        btn(
          "export",
          icon("download", 17) + "Download records (JSON)",
          "secondary",
        ),
    ) +
    '</div><div class="settings-links"><a href="#login">Welcome screen</a><a href="#setup">Business setup</a><a href="#guide">How it works</a><a href="#about">About Team Sprint</a><a href="#terms">Terms &amp; conditions</a><a href="#privacy">Privacy policy</a></div>'
  );
}
function clock() {
  if ($("#date")) {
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
  current();
  renderedDay = dayKey(Date.now());
  page = menu.find(([id]) => location.hash === "#" + id)?.[0] || "home";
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
    canSave,
  );
  document.title =
    (page === "home" ? db.name : menu.find(([id]) => id === page)[1]) +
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
  modal.close();
  filter = "All";
  query = "";
  render();
  window.scrollTo(0, 0);
}
function navigate(id) {
  if (location.hash === "#" + id) refresh();
  else location.hash = id;
}
window.addEventListener("hashchange", refresh);
setInterval(() => {
  if (renderedDay !== dayKey(Date.now()) && !modal.open) render();
  else clock();
}, 10000);

function error(text) {
  if (modal.open) $("#error").textContent = text;
  else message(text);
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
  esc(label) +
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
    label,
    "amount",
    'required type="text" inputmode="decimal" maxlength="12" placeholder="0.00"',
    value,
  );
const dateField = () => field("Due date (optional)", "due", 'type="date"');
const phone = () =>
  field(
    "Phone (optional)",
    "phone",
    'type="tel" maxlength="20" placeholder="+92 300 1234567"',
  );
function form(name, fields, save, submit) {
  show(
    name,
    '<form><p class="quiet">' +
      esc(modeLabel()) +
      "</p>" +
      fields +
      '<button class="primary" type="submit">' +
      esc(save) +
      "</button></form>",
  );
  modal.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    for (const k in data) data[k] = data[k].trim();
    try {
      submit(data);
    } catch (e) {
      error(e.message);
    }
  };
}
function partyForm(supplier) {
  const label = supplier ? "supplier" : "customer";
  form(
    "Add " + label,
    textField("Full name") +
      phone() +
      rupees(
        supplier ? "Opening payable (Rs)" : "Opening receivable (Rs)",
        "0",
      ) +
      dateField(),
    "Add " + label,
    (d) => {
      const opening = toPaisa(d.amount);
      update(
        (shop) =>
          shop.parties.push({
            name: d.name,
            phone: d.phone,
            created: Date.now(),
            opening,
            supplier,
            due: opening ? d.due : "",
          }),
        d.name + " added",
        supplier ? "suppliers" : "customers",
      );
    },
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
      "</div><h3>Entries</h3>" +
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
    pair(p.name, money(p.balance)) +
      rupees() +
      field("Note (optional)", "note", 'maxlength="80"') +
      (settle ? "" : dateField()),
    "Save entry",
    (d) => {
      update(
        (shop) =>
          applyParty(shop, id, toPaisa(d.amount), settle, d.note, d.due),
        "Entry saved",
      );
    },
  );
}
function cashForm(incoming) {
  form(
    incoming ? "Cash in" : "Cash out",
    rupees() + textField("Description"),
    "Save entry",
    (d) => {
      const amt = toPaisa(d.amount);
      if (!amt) throw Error("Enter an amount greater than zero.");
      update(
        (shop) =>
          addEntry(shop, {
            name: d.name,
            note: incoming ? "Cash in" : "Cash out",
            cash: incoming ? amt : -amt,
          }),
        "Cash entry saved",
      );
    },
  );
}
function businessForm(edit) {
  form(
    edit ? "Edit business" : "New business",
    textField("Business name", "name", edit ? db.name : "") +
      textField("Owner", "owner", edit ? db.owner : "") +
      (edit ? "" : rupees("Opening cash (Rs)", "0")),
    edit ? "Save changes" : "Create business",
    (d) => {
      if (
        state.businesses.some(
          (x) => x !== db && x.name.toLowerCase() === d.name.toLowerCase(),
        ) ||
        (!edit && db.name.toLowerCase() === d.name.toLowerCase())
      )
        throw Error("A business already uses this name.");
      update(
        (shop, next) => {
          if (edit) Object.assign(shop, { owner: d.owner, name: d.name });
          else
            next.active =
              next.businesses.push(
                newBusiness(d.name, d.owner, toPaisa(d.amount)),
              ) - 1;
        },
        edit ? "Business updated" : "Local business created",
        "home",
      );
    },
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
    (item
      ? pair(item.name, item.qty + " in stock")
      : textField("Product name")) +
      field(
        "Quantity to add",
        "qty",
        'required type="number" inputmode="numeric" step="1" min="1" max="99999"',
        "1",
      ) +
      rupees("Unit price (Rs)", item ? item.price / 100 : ""),
    item ? "Update stock" : "Add product",
    (d) => {
      const price = toPaisa(d.amount);
      if (!price) throw Error("Enter a unit price above zero.");
      if (
        !item &&
        db.stock.some((p) => p.name.toLowerCase() === d.name.toLowerCase())
      )
        throw Error("Open this product in Inventory to restock it.");
      update((shop) => {
        const qty = Number(d.qty);
        if (item) Object.assign(shop.stock[id], { qty: item.qty + qty, price });
        else shop.stock.push({ name: d.name, qty, price });
      }, "Stock updated");
    },
  );
}
function bill() {
  if (!db.stock.some((p) => p.qty > 0))
    return show(
      "New bill",
      empty("Add stock before creating a bill.", "package") +
        primary("stock", "Add stock"),
    );
  const items = db.stock
    .map(
      (p, i) =>
        `<div class="row"><span class="who">${esc(p.name)}<small>${money(p.price)} · ${p.qty} left</small></span><div class="quantity">${btn("minus:" + i, icon("minus", 15), "", "Remove one " + p.name)}<span id="qty${i}">${cart[i] || 0}</span>${btn("plus:" + i, icon("plus", 15), "", "Add one " + p.name)}</div></div>`,
    )
    .join("");
  show(
    "New bill",
    "<p>" +
      esc(modeLabel()) +
      "</p>" +
      items +
      '<label>Payment<select id="billAccount"><option value="">Cash · Walk-in customer</option>' +
      stats.customers
        .map(
          (p) =>
            '<option value="' +
            p.id +
            '">Credit · ' +
            esc(p.name) +
            "</option>",
        )
        .join("") +
      '</select></label><div id="total"></div>' +
      btn("record", "Save bill", "primary"),
  );
  $("#billAccount").value = billAccount;
  $("#billAccount").onchange = (e) => (billAccount = e.target.value);
  billTotal();
}
function billTotal() {
  const total = Object.entries(cart).reduce(
    (n, [i, q]) => n + q * db.stock[i].price,
    0,
  );
  $("#total").innerHTML = pair("Bill total", money(total));
  $('[data-action="record"]').disabled = total === 0;
  db.stock.forEach((p, i) => {
    $("#qty" + i).textContent = cart[i] || 0;
    $('[data-action="minus:' + i + '"]').disabled = !cart[i];
    $('[data-action="plus:' + i + '"]').disabled = (cart[i] || 0) >= p.qty;
  });
}
function details(i) {
  const t = db.entries[i];
  show(
    t.note,
    '<div class="big">' +
      money(t.cash || t.delta) +
      "</div>" +
      pair("Account", esc(t.name)) +
      pair("Payment", esc(t.method)) +
      pair("Date", shortDate(t.time) + " · " + timeOf(t.time)) +
      (t.description ? pair("Note", esc(t.description)) : "") +
      (t.lines || [])
        .map((x) => pair(x.name + " × " + x.qty, money(x.price * x.qty)))
        .join("") +
      (t.party != null ? go("party:" + t.party, "Open account") : ""),
  );
}
function search() {
  show(
    "Search",
    '<input type="search" placeholder="Name, phone, product or tool" aria-label="Search" id="query"><div id="results"></div>',
  );
  function draw() {
    const q = $("#query").value;
    const people = stats.all
      .filter((p) => match(p.name + " " + (p.phone || ""), q))
      .map((x) => partyRow(x));
    const products = db.stock.map((p, i) =>
      match(p.name, q)
        ? row(
            "product:" + i,
            p.name,
            p.qty + " in stock",
            money(p.price),
            tile("package", "orange"),
          )
        : "",
    );
    const links = [
      ...actions,
      ...menu,
      ["customer", "Add customer", "user-round-plus"],
      ["calc", "Calculator", "calculator"],
    ]
      .filter((a) => match(a[1], q))
      .map(([id, label, symbol, col]) =>
        row(
          id,
          label,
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
function route(action) {
  const [a, b] = action.split(":"),
    i = +b;
  if (a === "skip") return $("#main").focus();
  if (menu.some((x) => x[0] === a)) {
    modal.close();
    return navigate(a);
  }
  switch (a) {
    case "close":
      return modal.close();
    case "switch":
      return show(
        "Switch business",
        state.businesses
          .map((x, j) =>
            row(
              "shop:" + j,
              x.name,
              x.demo ? "Demo business" : "Local business",
              db === x ? icon("check") : icon("chevron-right", 16),
              tile("store", "violet"),
            ),
          )
          .join("") + primary("new", "New business"),
      );
    case "shop":
      return update(
        (shop, next) => (next.active = i),
        "Business switched",
        "home",
      );
    case "new":
    case "edit":
      return businessForm(a === "edit");
    case "hide":
      return update(
        (shop, next) => (next.hidden = !next.hidden),
        state.hidden ? "Balances visible" : "Balances hidden",
      );
    case "calc":
      return calculator(show);
    case "search":
      return search();
    case "more":
      return show(
        "All tools",
        [...actions, ...menu.slice(1)]
          .map(([id, label, symbol, col]) =>
            row(
              id,
              label,
              "",
              icon("chevron-right", 16),
              tile(symbol, col || "violet"),
            ),
          )
          .join(""),
      );
    case "khata":
      return show("Khata", khata());
    case "period":
      return show(
        "Date range",
        [7, 30]
          .map((n) =>
            row(
              "range:" + n,
              "Last " + n + " days",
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
        update((shop) => (shop.seen = stats.low.length + stats.overdue.length));
      return show(
        a === "alerts" ? "Notifications" : "Reminders",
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
        (shop) => sale(shop, cart, billAccount === "" ? null : +billAccount),
        "Bill saved",
      );
    case "staff-add":
      return form(
        "Add staff",
        textField("Name") + textField("Role", "role") + phone(),
        "Add staff",
        (d) => update((shop) => shop.staff.push(d), "Staff member added"),
      );
    case "staff-view": {
      const person = i ? db.staff[i - 1] : { name: db.owner, role: "Owner" };
      return show(
        person.name,
        pair("Role", esc(person.role)) +
          (person.phone ? pair("Phone", esc(person.phone)) : ""),
      );
    }
    case "filter":
      filter = b;
      render();
      return;
    case "export": {
      if (state.hidden) return message("Show balances before exporting.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify(
              { version: 1, currency: "PKR", unit: "paisa", business: db },
              null,
              2,
            ),
          ],
          { type: "application/json" },
        ),
      );
      a.download = "Sprint-Katha-" + dayKey(Date.now()) + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      return;
    }
  }
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("button[data-action]");
  if (button) return route(button.dataset.action);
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
  if (!root.hidden && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search();
  }
});
render();
