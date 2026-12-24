import { invoiceTotal } from "./books.js";
import { lineTotal } from "./pricing.js";
import { productTitle } from "./units.js";
import { entryLabel, tr } from "./language.js";
import { request } from "./session.js";
import { esc, icon, themeButton, fmt } from "./ui.js";

const tabs = {
  customers: "Customers",
  suppliers: "Suppliers",
  inventory: "Inventory",
  bills: "Bills",
  entries: "Transactions",
  staff: "Staff",
};
const count = (n) => Number(n).toLocaleString("en-US");
const when = (time) =>
  fmt(time, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const amounts = new Set(["cash", "opening", "delta", "price", "balance"]);
const titles = {
  opening: "Opening balance",
  delta: "Credit change",
  cash: "Cash movement",
  cnic: "CNIC",
  qty: "Quantity",
  created: "Added",
  priorDue: "Previous due date",
  nextDue: "Next due date",
  time: "Recorded",
  reverses: "Reverses entry",
  party: "Contact no.",
  staff: "Staff no.",
  bill: "Bill no.",
  balance: "Balance",
  due: "Due date",
};
const field = (name, value) =>
  `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`;
const metric = (label, value, symbol) =>
  `<article><span>${icon(symbol, 18)}${esc(tr(label))}</span><strong>${esc(value)}</strong></article>`;
const button = (action, title, extra = "") =>
  `<button type="button" data-op="${action}" ${extra}>${tr(title)}</button>`;
const listRow = (i, symbol, title, small, info) =>
  button(
    "open",
    `<span class="ow-symbol">${icon(symbol, 20)}</span><span class="ow-name">${esc(title)}<small>${esc(small)}</small></span><span class="ow-info">${esc(info)}</span>${icon("chevron-right", 16)}`,
    `class="ow-row" data-index="${i}"`,
  );
function record({ item, position }, money) {
  const heading = item.bill
    ? tr("Bill #") + item.bill + " · " + item.name
    : item.name;
  const meta = item.time
    ? when(item.time) + " · " + entryLabel(item)
    : item.role ||
      item.phone ||
      item.barcode ||
      tr("No.") + " " + (position + 1);
  const value = item.bill
    ? money(invoiceTotal(item))
    : item.qty != null
      ? count(item.qty) + " × " + money(item.price)
      : item.balance != null
        ? money(item.balance)
        : item.time
          ? money(item.cash || item.funds || item.delta)
          : "";
  const fields = Object.entries(item)
    .map(([key, v]) => {
      if (
        v == null ||
        v === "" ||
        key === "lines" ||
        key === "attendance" ||
        key === "supplier"
      )
        return "";
      const label = titles[key] || key[0].toUpperCase() + key.slice(1);
      if (key === "cnic")
        return `<div><dt>${tr("CNIC")}</dt><dd>${esc(v)} ${button("reveal", "Show ID", `data-position="${position}"`)}</dd></div>`;
      if (amounts.has(key)) v = money(v);
      else if (key === "created" || key === "time") v = when(v);
      else if (key === "staff" || key === "party") v += 1;
      return field(tr(label), v);
    })
    .join("");
  const lines = (item.lines || [])
    .map((l) =>
      field(
        productTitle(l),
        count(l.qty) + " × " + money(l.price) + " = " + money(lineTotal(l)),
      ),
    )
    .join("");
  const attendance = Object.entries(item.attendance || {})
    .sort()
    .reverse()
    .map(([d, v]) => field(d, v))
    .join("");
  return `<details class="ow-record"><summary class="ow-row"><span class="ow-number">#${position + 1}</span><span class="ow-name">${esc(heading)}<small>${esc(meta)}</small></span><span class="ow-info">${esc(value)}</span>${icon("chevron-down", 16)}</summary>
  <dl>${fields}</dl>${lines ? `<h3>${tr("Bill items")}</h3><dl>` + lines + "</dl>" : ""}${attendance ? `<h3>${tr("Attendance")}</h3><dl>` + attendance + "</dl>" : ""}</details>`;
}
function content(state, data) {
  const { view, category, query = "", offset = 0 } = state;
  const { rows, stats, shop } = data;
  let title = tr("Owner dashboard"),
    detail = "",
    list = "",
    label = "Accounts";
  if (view === "accounts") {
    detail = `<div class="ow-metrics">${metric("Accounts", count(stats.users), "users")}${metric("Businesses", count(stats.businesses), "store")}${metric("Transactions", count(stats.entries), "receipt-text")}${metric("Products", count(stats.products), "package")}</div>`;
    list = rows
      .map((a, i) =>
        listRow(
          i,
          "user",
          a.email,
          count(a.devices) +
            (a.devices === 1
              ? " " + tr("active session")
              : " " + tr("active sessions")),
          count(a.shops) +
            (a.shops === 1 ? " " + tr("business") : " " + tr("businesses")),
        ),
      )
      .join("");
  } else if (view === "account") {
    title = data.email;
    label = "Businesses";
    detail = `<div class="ow-about"><dl>${field(tr("Account ID"), state.account)}${data.methods.map((m) => field(m.provider, m.label)).join("")}</dl></div>`;
    list = rows
      .map((s, i) =>
        listRow(
          i,
          "store",
          s.name || tr("Setup incomplete"),
          s.owner || "—",
          count(s.entries) + " " + tr("transactions"),
        ),
      )
      .join("");
  } else {
    title = shop.name || tr("Setup incomplete");
    label = tabs[category];
    const profile = shop.profile;
    const currency = profile.currency || "PKR";
    const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
    const money = (n) => currency + " " + format.format(n / 100);
    const logo = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(
      profile.logo || "",
    )
      ? `<img src="${esc(profile.logo)}" alt="${tr("Shop logo")}"/>`
      : "";
    detail = `<div class="ow-about">${logo}<dl>${field(tr("Owner"), shop.owner || "—")}${field(tr("Business type"), tr(profile.type) || "—")}${field(tr("Phone"), profile.phone || "—")}${field(tr("Address"), profile.address || "—")}${field(tr("Business ID"), shop.id)}${field(tr("Revision"), shop.revision)}</dl></div>
    <div class="ow-metrics">${metric("Opening cash", money(shop.opening), "wallet")}${metric("Cash in hand", money(stats.cash), "banknote")}${metric("Transactions", count(stats.entries), "book-open")}${metric("Bills", count(stats.bills), "receipt-text")}</div>
    <nav aria-label="${tr("Business records")}">${Object.entries(tabs)
      .map(([key, name]) =>
        button(
          "tab",
          name,
          `data-tab="${key}" aria-pressed="${category === key}"`,
        ),
      )
      .join("")}</nav>`;
    list = rows.map((row) => record(row, money)).join("");
  }
  const placeholder =
    view === "accounts"
      ? tr("Email, shop or owner")
      : tr("Search") + " " + tr(label).toLowerCase();
  return `<div class="ow-sub">${view === "accounts" ? tr("Service overview") : button("back", icon("arrow-left", 16) + tr(view === "shop" ? "Businesses" : "Accounts"))}</div>
  <h1 tabindex="-1">${esc(title)}</h1>${detail}
  <section class="ow-list"><div class="ow-tools"><h2>${esc(tr(label))}</h2>${view === "account" ? "" : `<form role="search"><input type="search" name="term" aria-label="${placeholder}" placeholder="${placeholder}" maxlength="120" value="${esc(query)}"><button aria-label="${tr("Search")}">${icon("search", 19)}</button></form>`}</div>
  ${list || `<p class="ow-empty">${tr("No records found.")}</p>`}
  <div class="ow-pages"><span>${rows.length ? count(offset + 1) + "–" + count(offset + rows.length) : tr("0 results")}</span>${offset ? button("prev", "Previous") : ""}${data.more ? button("next", "Next") : ""}</div></section>`;
}

window.addEventListener("pageshow", (e) => {
  if (e.persisted && location.hash === "#owner") location.reload();
});
export function mountOwner(container) {
  const shell = document.createElement("div");
  shell.className = "ow-shell";
  container.replaceChildren(shell);
  document.title = "Sprint Katha";
  let active = true,
    serial = 0,
    timer,
    expiry,
    model,
    current;
  const stack = [];
  const channel =
    typeof BroadcastChannel === "function"
      ? new BroadcastChannel("sk-session")
      : null;
  function clear() {
    active = false;
    serial++;
    clearInterval(timer);
    shell.replaceChildren();
    channel?.close();
    window.removeEventListener("pagehide", clear);
    document.removeEventListener("visibilitychange", visibility);
  }
  function exit() {
    clear();
    location.replace("#login");
  }
  function visibility() {
    if (!active) return;
    if (document.hidden) {
      shell.hidden = true;
      for (const el of shell.querySelectorAll("[data-restored]"))
        el.textContent = tr("Hidden");
    } else if (expiry && Date.now() >= expiry) exit();
    else if (current) show(current);
    else shell.hidden = false;
  }
  if (channel)
    channel.onmessage = (e) => {
      if (e.data === "session") exit();
    };
  window.addEventListener("pagehide", clear);

  document.addEventListener("visibilitychange", visibility);
  function tick() {
    const seconds = Math.ceil((expiry - Date.now()) / 1000);
    if (seconds <= 0) return exit();
    const clock = shell.querySelector("time");
    if (clock)
      clock.textContent =
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }
  function fail(e) {
    if (!active) return;
    if (e.status === 401 || e.status === 403) return exit();
    shell.hidden = false;
    shell.innerHTML =
      `<p role="alert">${tr("Unable to load records.")}</p>` +
      button("retry", "Try again") +
      button("logout", "Sign out");
  }
  async function show(state) {
    const stamp = ++serial;
    shell.inert = true;
    try {
      const data = await request("owner", state);
      if (!active || stamp !== serial) return;
      model = data;
      current = state;
      if (!expiry) {
        expiry = Date.now() + data.remainingMs;
        timer = setInterval(tick, 1000);
      }
      shell.innerHTML = `<div class="ow-top"><strong><img width="26" src="assets/sprint.svg" alt="">Sprint Katha</strong>
        <span>${icon("shield-check", 16)}${tr("Read only")}</span>
        <time aria-label="${tr("Session remaining")}"></time>${themeButton()}${button("logout", "Sign out")}</div>
        <div role="main">${content(state, data)}</div>
        <p class="ow-foot">${icon("lock-keyhole", 16)} ${tr("Private records · Access is logged")}</p>`;
      shell.hidden = document.hidden;
      document.title = tr("Owner dashboard") + " · Sprint Katha";
      tick();
      shell.querySelector("h1")?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } catch (e) {
      if (stamp === serial) fail(e);
    } finally {
      if (stamp === serial) shell.inert = false;
    }
  }
  shell.onsubmit = (e) => {
    e.preventDefault();
    show({ ...current, query: e.target.elements.term.value.trim(), offset: 0 });
  };
  shell.onclick = async (e) => {
    const btn = e.target.closest("[data-op]");
    if (!btn || !active) return;
    const op = btn.dataset.op;
    if (op === "logout") {
      shell.replaceChildren();
      serial++;
      try {
        await request("logout", {});
        channel?.postMessage("session");
        exit();
      } catch {
        shell.innerHTML =
          `<p role="alert">${tr("Could not sign out. Check your connection.")}</p>` +
          button("logout", "Retry sign out");
      }
      return;
    }
    if (op === "retry") return show(current || { view: "accounts" });
    if (op === "open") {
      stack.push(current);
      const id = model.rows[Number(btn.dataset.index)].id;
      return show(
        current.view === "accounts"
          ? { view: "account", account: id }
          : {
              view: "shop",
              account: current.account,
              shop: id,
              category: "customers",
            },
      );
    }
    if (op === "tab")
      return show({
        ...current,
        category: btn.dataset.tab,
        offset: 0,
        query: "",
      });
    if (op === "back") return show(stack.pop() || { view: "accounts" });
    if (op === "prev" || op === "next")
      return show({
        ...current,
        offset: (current.offset || 0) + (op === "prev" ? -20 : 20),
      });
    if (op === "reveal") {
      const position = Number(btn.dataset.position);
      btn.disabled = true;
      try {
        const result = await request("owner", {
          ...current,
          view: "identity",
          position,
        });
        if (!btn.isConnected || document.hidden) return;
        const parent = btn.parentElement;
        const masked = parent.firstChild.textContent;
        parent.dataset.restored = "yes";
        parent.textContent = result.cnic;
        setTimeout(() => {
          if (parent.isConnected) {
            parent.textContent = masked;
            btn.disabled = false;
            parent.append(btn);
          }
        }, 10000);
      } catch (e) {
        fail(e);
      }
    }
  };
  show({ view: "accounts" });
  return clear;
}
