import { tr, language } from "./language.js";
import { paths } from "./icons.js";
export const icon = (n, size = 20) =>
  `<svg aria-hidden="true" class="icon${["chevron-right", "chevron-left", "arrow-left", "arrow-right", "arrow-up-right"].includes(n) ? " mirror" : ""}" width="${size}" height="${size}" viewBox="0 0 24 24">${paths[n]}</svg>`;
export const esc = (value) =>
  String(value).replace(/[<>&"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export const btn = (action, content, cls = "", hint = "") =>
  `<button type="button" data-action="${action}" class="${cls}" ${hint ? 'title="' + esc(tr(hint)) + '" aria-label="' + esc(tr(hint)) + '"' : ""}>${tr(content)}</button>`;
export const tool = (action, symbol, hint, cls = "") =>
  btn(action, icon(symbol), "tool " + cls, hint);
export const themeButton = () =>
  `<button type="button" class="tool theme-switch" aria-label="${tr("Toggle light and dark mode")}" title="${tr("Toggle light and dark mode")}">${icon("sun", 19)}${icon("moon", 19)}</button>`;
export const go = (action, label) =>
  btn(action, tr(label) + icon("arrow-up-right", 16), "link");
export const tile = (symbol, col) =>
  `<span class="tile ${col}">${icon(symbol, 21)}</span>`;
export const empty = (txt, symbol = "inbox") =>
  `<div class="empty">${icon(symbol, 28)}${esc(tr(txt))}</div>`;
export const title = (name, control = "") =>
  `<div class="section"><h2>${esc(name)}</h2>${control}</div>`;
export const pair = (label, content, literal = false) =>
  `<div class="pair"><span>${esc(literal ? label : tr(label))}</span><strong>${content}</strong></div>`;
export const row = (action, name, sub = "", end = "", symbol = "", cls = "") =>
  `<button type="button" class="row ${cls}" data-action="${action}">${symbol}<span class="who">${esc(name)}${sub ? "<small>" + esc(sub) + "</small>" : ""}</span>${end}</button>`;
export const face = (name, i) =>
  `<span class="face ${["violet", "orange", "pink", "cyan", "green", "blue"][i % 6]}">${esc(
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0])
      .join("")
      .toUpperCase(),
  )}</span>`;
// Some browsers fall back to codes such as M12 for ps-PK Gregorian months.
const pashtoMonths = [
  "جنوري",
  "فروري",
  "مارچ",
  "اپرېل",
  "مې",
  "جون",
  "جولای",
  "اګست",
  "ستمبر",
  "اکتوبر",
  "نومبر",
  "دسمبر",
];
const pashtoDays = {
  Sun: "اتوار",
  Mon: "ګل",
  Tue: "نهې",
  Wed: "شورو",
  Thu: "زیارت",
  Fri: "جمعه",
  Sat: "خالي",
};
export function fmt(time, options) {
  const config = { timeZone: "Asia/Karachi", ...options };
  if (language === "en")
    return new Intl.DateTimeFormat("en-US", config).format(time);
  if (language === "ur")
    return new Intl.DateTimeFormat("ur-PK", config).format(time);
  const parts = new Intl.DateTimeFormat("en-GB", {
    ...config,
    month: options.month ? "numeric" : undefined,
    weekday: options.weekday ? "short" : undefined,
  }).formatToParts(time);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  const date = [
    values.day && Number(values.day),
    pashtoMonths[values.month - 1],
    values.year,
  ]
    .filter(Boolean)
    .join(" ");
  const clock = values.hour
    ? values.hour +
      ":" +
      values.minute +
      (values.dayPeriod
        ? values.dayPeriod.toLowerCase() === "am"
          ? " له غرمې مخکې"
          : " له غرمې وروسته"
        : "")
    : "";
  return [pashtoDays[values.weekday], date, clock].filter(Boolean).join("، ");
}
export const shortDate = (d) => fmt(d, { month: "short", day: "numeric" });
export const timeOf = (d) =>
  fmt(d, { hour: "numeric", minute: "2-digit", hour12: true });
export const dateLine = () =>
  `<div class="date">${icon("calendar-days", 16)}<span id="date"></span><i></i>${icon("clock-3", 16)}<time></time></div>`;
export const match = (text, query) =>
  text.toLowerCase().includes(query.trim().toLowerCase());
export const mainMenu = [
  ["home", "Home", "house"],
  ["customers", "Customers", "users"],
  ["suppliers", "Suppliers", "truck"],
  ["cash", "Cash book", "wallet"],
  ["bills", "Bills", "receipt-text"],
  ["inventory", "Inventory", "package"],
  ["reports", "Reports", "chart-no-axes-combined"],
  ["staff", "Staff", "contact-round"],
];
export const footerMenu = [
  ["installments", "Installments", "calendar-clock"],
  ["tools", "Tools", "layout-grid"],
  ["settings", "Settings", "settings-2"],
];
export const menu = [...mainMenu, ...footerMenu];
export const actions = [
  ["bill", "New bill", "receipt-text", "violet"],
  ["in", "Cash in", "arrow-down-left", "green"],
  ["out", "Cash out", "arrow-up-right", "red"],
  ["stock", "Add stock", "package-plus", "orange"],
  ["reminders", "Reminders", "bell-ring", "blue"],
];
export const bottomMenu = [
  menu[0],
  ["khata", "Khata", "book-open"],
  menu[4],
  ["inventory", "Stock", "package"],
  ["more", "More", "menu"],
];
// A single mounted button keeps focus and reuses its icon between updates.
const addCustomer = ["customer", "Add customer", "user-round-plus"];
const cornerActions = {
  home: addCustomer,
  customers: addCustomer,
  suppliers: ["supplier", "Add supplier", "truck-plus"],
  cash: ["cash-entry", "New cash entry", "wallet-cards"],
  bills: ["bill", "New bill", "file-plus-2"],
  inventory: ["stock", "Add stock", "package-plus"],
  reports: ["report", "Cash report", "chart-column"],
  staff: ["staff-add", "Add staff", "user-plus"],
  installments: ["new-plan", "New installment plan", "calendar-plus"],
  tools: ["find-tool", "Find a tool", "search"],
  settings: ["setup", "Business card", "pencil-line"],
};

function renderCornerAction(button, page) {
  const shortcut = cornerActions[page];
  button.hidden = !shortcut;
  if (!shortcut || button.dataset.action === shortcut[0]) return;
  const [action, label, symbol] = shortcut;
  button.dataset.action = action;
  button.setAttribute("aria-label", tr(label));
  button.innerHTML = icon(symbol, 22);
}

function ownerIcon(owner) {
  return owner ? face(owner, 0) : icon("user", 20);
}
function switchTitle(owner) {
  return owner ? owner + " · " + tr("Switch business") : tr("Switch business");
}
function shell(db) {
  const brand = '<img src="assets/sprint.svg" width="30" height="36" alt="">';
  const nav = ([id, label, symbol]) =>
    btn(id, icon(symbol, 21) + "<span>" + tr(label) + "</span>");
  return `<button data-action="skip" class="skip">${tr("Skip to content")}</button>
 <aside>${btn("home", brand, "mark", "Sprint Katha home")}<nav aria-label="${tr("Main")}">${menu
   .map(nav)
   .join("")}</nav>
 <footer>${btn("switch", ownerIcon(db.owner), "profile", switchTitle(db.owner))}</footer></aside>
 <div class="shell"><header>
 ${btn("home", brand + "Sprint Katha", "brand")}
 ${btn("switch", '<span class="store">' + icon("store", 18) + "</span><span>" + tr("Switch business") + "</span>" + icon("chevron-down", 15), "switch", "Switch business")}
 ${btn("search", icon("search", 18) + "<span>" + tr("Search anything…") + "</span><kbd>Ctrl K</kbd>", "search", "Search")}
 <div class="tools">${themeButton()}${tool("calc", "calculator", "Calculator")}${tool("hide", "eye", "Hide balances")}${tool("alerts", "bell", "Notifications")}${tool("search", "search", "Search", "mobile")}</div>
 </header>
 <main id="main" tabindex="-1"><p class="warning" hidden>${tr("Storage unavailable. Changes will be lost when this tab closes.")}</p>
  <div id="pending-status" role="status" hidden><span></span>${btn("pending", "Review")}</div>
  <div id="sync-status" role="status" hidden><span></span>${btn("sync", "Retry now")}</div>
  <div id="home-intro" hidden>${heading(db, "home")}${quickLinks()}</div>
  <div id="page-content"></div></main></div>
 <nav class="bottom" aria-label="${tr("Mobile")}">${bottomMenu.map((n) => nav(n)).join("")}</nav>
 <button type="button" class="fab" hidden></button>`;
}

// The chrome and illustrated shortcuts stay mounted between dashboard updates.
// Only replace the page body when its displayed content has actually changed.
let previousContent;
export function renderLayout(root, content, page, db, hidden, unread, canSave) {
  if (!root.querySelector("#page-content")) {
    root.innerHTML = shell(db);
    previousContent = undefined;
  }
  renderCornerAction(root.querySelector(".fab"), page);
  const mobilePage = ["customers", "suppliers"].includes(page)
    ? "khata"
    : bottomMenu.some(([id]) => id === page)
      ? page
      : "more";
  for (const button of root.querySelectorAll(
    "aside nav button, .bottom button",
  )) {
    const active =
      button.dataset.action === (button.closest(".bottom") ? mobilePage : page);
    if (active) {
      if (
        !button.hasAttribute("aria-current") &&
        button.closest("aside") &&
        button.offsetWidth
      )
        button.scrollIntoView({ block: "nearest" });
      button.setAttribute("aria-current", "page");
    } else button.removeAttribute("aria-current");
  }
  const profile = root.querySelector(".profile");
  const ownerTitle = switchTitle(db.owner);
  if (profile.title !== ownerTitle) {
    profile.title = ownerTitle;
    profile.setAttribute("aria-label", ownerTitle);
    profile.innerHTML = ownerIcon(db.owner);
  }
  const privacy = root.querySelector("header [data-action=hide]");
  const label = tr(hidden ? "Show balances" : "Hide balances");
  if (privacy.title !== label) {
    privacy.innerHTML = icon(hidden ? "eye-off" : "eye");
    privacy.title = label;
    privacy.setAttribute("aria-label", label);
  }
  root
    .querySelector("header [data-action=alerts]")
    .classList.toggle("unread", unread);
  root.querySelector("main .warning").hidden = canSave;
  const intro = root.querySelector("#home-intro");
  // Retire inactive controls when navigating away. A delayed tap on a
  // hidden Home shortcut must not activate it on another page.
  if (page !== "home" && !intro.hidden) {
    const grid = intro.querySelector(".links");
    grid.replaceChildren();
    delete grid.dataset.links;
  }
  intro.hidden = page !== "home";
  if (!intro.hidden) {
    intro.querySelector("h1").textContent = db.name || tr("Home");
  }
  if (content !== previousContent) {
    root.querySelector("#page-content").innerHTML = content;
    previousContent = content;
  }
}
export function heading(db, page, cta = "") {
  const name = menu.find((x) => x[0] === page)?.[1];

  const subtitle =
    page === "home" ? dateLine() : db.name ? "<p>" + esc(db.name) + "</p>" : "";
  return `<div class="heading"><div><div class="name"><h1>${esc(page === "home" && db.name ? db.name : tr(name))}</h1></div>${subtitle}</div>${cta}</div>`;
}
function quickLinks() {
  return `<section class="quick">${title(tr("Quick links"), '<div class="inline">' + btn("scan", icon("scan", 18) + tr("Sprint Camera"), "link camera-link") + go("more", "All tools") + "</div>")}<div class="links"></div></section>`;
}
export function graph(series, hide) {
  if (hide)
    return (
      '<div class="plot empty">' +
      icon("eye-off") +
      tr("Balances hidden") +
      "</div>"
    );
  const values = series.map((s) => s.amount),
    low = Math.min(...values),
    span = Math.max(...values) - low;
  const points = values.map((n, i) => [
    (600 * i) / (values.length - 1),
    span ? 116 - (96 * (n - low)) / span : 70,
  ]);
  const d =
    "M" +
    points[0] +
    points
      .slice(1)
      .map(([x, y], i) => {
        let [a, b] = points[i],
          mid = (a + x) / 2;
        return "C" + [mid, b, mid, y, x, y];
      })
      .join("");
  const last = points.at(-1)[1];
  return `<div class="plot">
 <div class="curve" id="curve" tabindex="0" role="slider" aria-label="${tr("Cash in hand by day")}" aria-valuemin="1" aria-valuemax="${series.length}" aria-valuenow="${series.length}">
 <svg preserveAspectRatio="none" viewBox="0 0 600 146" aria-hidden="true"><defs><linearGradient id="shade" x2="0" y2="1"><stop stop-color="#a18aff" stop-opacity=".43"/><stop offset="1" stop-color="#9976ef" stop-opacity="0"/></linearGradient></defs>
 ${[20, 68, 116].map((y) => '<path d="M0 ' + y + 'h600" class="grid-line" stroke="#ffffff20" stroke-dasharray="3 5"/>').join("")}<path d="${d}V146H0Z" fill="url(#shade)"/><path d="${d}" class="trend-line" pathLength="1" stroke="#b69aff" stroke-width="3" vector-effect="non-scaling-stroke" fill="none"/></svg>
 <b style="top:${(last * 100) / 146}%"></b><output></output></div>
 <div class="ticks">${Array.from({ length: 7 }, (_, i) => "<span>" + (i === 6 ? tr("Today") : shortDate(series[Math.round((i * (series.length - 1)) / 6)].time)) + "</span>").join("")}</div></div>`;
}
export function bindGraph(series, money) {
  const el = document.getElementById("curve");
  if (!el) return;
  let index = series.length - 1;
  const tip = el.querySelector("output");
  function move(n) {
    index = Math.max(0, Math.min(n, series.length - 1));
    const item = series[index],
      value = shortDate(item.time) + " · " + money(item.amount);
    el.setAttribute("aria-valuenow", index + 1);
    tip.innerHTML = value;
    el.setAttribute("aria-valuetext", tip.textContent);
    tip.style.left = (index / (series.length - 1)) * 100 + "%";
    tip.style.transform =
      "translateX(-" + (index / (series.length - 1)) * 100 + "%)";
  }
  move(index);
  el.onpointermove = (e) =>
    move(
      Math.round(
        ((e.clientX - el.getBoundingClientRect().left) / el.clientWidth) *
          (series.length - 1),
      ),
    );
  el.onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      move(index + (e.key === "ArrowRight" ? 1 : -1));
    }
  };
}
