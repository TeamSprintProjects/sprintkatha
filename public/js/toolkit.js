import { livePanel } from "./work-tools.js";
import { areas, groups } from "./tool-views.js";
import { tr } from "./language.js";
import { btn, icon, esc, row, tile, empty } from "./ui.js";

const label = (key) => esc(tr(key));
const assets = ["terminal", "paycards", "analytics"];
const featured = ["pos", "payments", "reports"];
const highlight = ["Checkout", "Collect payment", "Financial reports"];
const art = (name) => `<img src="assets/${name}.svg" alt="">`;
const colors = ["iris", "sea", "honey", "sky", "rose"];
const mark = (symbol, index = 0) =>
  `<span class="kit-mark ${colors[index % colors.length]}">${icon(symbol, 21)}</span>`;
const arrow = () => icon("arrow-up-right", 17);
const titles = (area) => area.panels.map((p) => p.title);
const signIn = [
  "Phone & OTP",
  "Email & password",
  "Google",
  "Apple",
  "Forgot password?",
];
const templates = ["Classic", "Modern", "Compact"];
const plans = ["Free", "Premium", "Business"];
const extraKeys = (key) => {
  if (key === "Sign in") return signIn;
  if (key === "Template") return templates;
  if (key === "Plans") return plans;
  if (key === "Business math")
    return Object.keys(math).flatMap((name) => [
      name,
      name + " calculator",
      ...math[name],
    ]);
  return repeated[key] ?? [];
};
const keys = (area) => [
  area.name,
  ...(area.id === "pos" ? ["POS"] : []),
  ...titles(area),
  ...area.panels.flatMap((p) =>
    p.fields.flatMap((f) => [
      f.label,
      ...f.options,
      ...(f.type === "special" ? extraKeys(f.label) : []),
    ]),
  ),
];
const find = (area, q) =>
  !q ||
  keys(area).some((x) =>
    [x, tr(x)].some((s) => {
      const text = s.toLowerCase();
      return ["emi", "pos", "gst", "vat", "qr", "otp", "upi", "ai"].includes(q)
        ? text.split(/[^a-z]+/).includes(q)
        : text.includes(q);
    }),
  );
const path = (area, index = 0) =>
  "#tools/" + area.id + (index ? "/" + index : "");
export const kitLinks = areas.map((a) => ["kit:" + a.id, a.name, a.icon]);
const matchedView = (a, q) =>
  Math.max(
    0,
    a.panels.findIndex((p) => find({ ...a, name: "", panels: [p] }, q)),
  );
export function kitMatches(raw) {
  const q = raw.trim().toLowerCase();
  if (!q) return "";
  return areas
    .filter((a) => find(a, q))
    .sort(
      (a, b) =>
        Number(find({ ...b, panels: [] }, q)) -
        Number(find({ ...a, panels: [] }, q)),
    )
    .slice(0, 10)
    .map((a) =>
      row(
        "kit:" + a.id + "/" + matchedView(a, q),
        tr(a.name),
        tr("Tools"),
        icon("chevron-right", 16),
        tile(a.icon, "violet"),
      ),
    )
    .join("");
}

const feature = (id, i) => {
  const a = areas.find((x) => x.id === id);
  return `<a class="kit-feature ${colors[i]}" href="${path(a)}"><span><small>${label(highlight[i])}</small><strong>${label(a.name)}</strong><i>${icon("arrow-right", 19)}</i></span>${art(assets[i])}</a>`;
};
function grid(group, q, directory) {
  const section = (title, items) =>
    items.length
      ? `<section class="kit-group"><h2>${label(title)}</h2><div class="kit-grid">${items.join("")}</div></section>`
      : "";
  return (
    groups
      .map((name, g) => {
        if (group !== -1 && group !== g) return "";
        if (g === 5)
          return section(
            name,
            directory
              .filter(([, n, , d]) =>
                [n, tr(n), d, tr(d)].some((v) => v.toLowerCase().includes(q)),
              )
              .map(([key, title, , desc, color]) =>
                btn(
                  "preview:" + key,
                  `<img class="${color}" src="assets/${key}.${key === "shop" ? "webp" : "svg"}" alt=""><span><b>${label(title)}</b><small>${label(desc)}</small></span>${arrow()}`,
                  "kit-item",
                ),
              ),
          );
        const filtered = areas.filter((a) => a.group === g && find(a, q));
        return section(
          name,
          filtered.map((a) => {
            const view = q ? matchedView(a, q) : 0;
            const info =
              q && view >= 0 ? [a.panels[view].title] : titles(a).slice(0, 2);
            return `<a class="kit-item" href="${path(a, Math.max(0, view))}">${mark(a.icon, areas.indexOf(a))}<span><b>${label(a.name)}</b><small>${info.map(label).join(" · ")}</small></span>${arrow()}</a>`;
          }),
        );
      })
      .join("") || empty("No matching tools", "search")
  );
}
export function library(directory) {
  return `<div class="kit kit-index">
 <div class="kit-head"><div><h1>${label("Tools")}</h1></div>
 <label class="kit-search">${icon("search", 19)}<input type="search" id="kit-search" aria-label="${label("Search tools")}" placeholder="${label("Search tools…")}"></label></div>
 <div class="kit-featured">${featured.map(feature).join("")}</div>
 <div class="kit-filter" role="group" aria-label="${label("Category")}">${["All", ...groups].map((name, i) => `<button type="button" data-category="${i - 1}" aria-pressed="${i === 0}">${label(name)}</button>`).join("")}</div>
 <div id="kit-results">${grid(-1, "", directory)}</div></div>`;
}
export function selectedTool(hash) {
  const [base, id, n] = hash.split("/");
  if (base !== "#tools") return null;
  const area = areas.find((a) => a.id === id);
  if (!area) return null;
  const i = Number(n);
  const index = Number.isInteger(i) && area.panels[i] ? i : 0;
  return { area, index, panel: area.panels[index] };
}
const quick = (action, title) =>
  ["guide", "terms"].includes(action)
    ? `<a class="kit-jump" href="#${action}">${label(title)}${arrow()}</a>`
    : btn(action, label(title) + arrow(), "kit-jump");
export function toolDetail(view, data) {
  const { area, index } = view;
  return `<div class="kit kit-detail" data-private="${data.hidden}" data-tool="${area.id}">
 <div class="kit-crumb"><a href="#tools">${icon("arrow-left", 17)}${label("All tools")}</a></div>
 <div class="kit-head"><div>${mark(area.icon, areas.indexOf(area))}<h1>${label(area.name)}</h1></div>
 <div class="kit-jumps">${area.actions.map(([action, title]) => quick(action, title)).join("")}</div></div>
 <div class="kit-tabs" aria-label="${label(area.name)}">${area.panels.map((p, i) => `<a href="${path(area, i)}" ${i === index ? 'aria-current="page"' : ""}>${label(p.title)}</a>`).join("")}</div>
 ${livePanel(view, data)}</div>`;
}
export const metricTiles = (items) =>
  `<div class="kit-wide kit-metrics">${items.map(([k, v]) => `<div><small>${label(k)}</small><strong>${v}</strong></div>`).join("")}</div>`;
export function bindKit(directory, view, hidden) {
  const kit = document.querySelector("#page-content .kit");
  if (!kit || kit.dataset.bound) return;
  kit.dataset.bound = "1";
  if (!view) {
    const input = kit.querySelector("#kit-search");
    const redraw = () => {
      const group = Number(
        kit.querySelector("[data-category][aria-pressed=true]").dataset
          .category,
      );
      const q = input.value.trim().toLowerCase();
      kit.querySelector(".kit-featured").hidden = !!q || group !== -1;
      kit.querySelector("#kit-results").innerHTML = grid(group, q, directory);
    };
    input.oninput = redraw;
    kit.onclick = (e) => {
      const button = e.target.closest("[data-category]");
      if (!button) return;
      kit
        .querySelectorAll("[data-category]")
        .forEach((b) => b.setAttribute("aria-pressed", b === button));
      redraw();
    };
    return;
  }
}
const related = {
  customers: [
    "customers",
    "ledger",
    "reminders",
    "portal",
    "collections",
    "payments",
  ],
  suppliers: ["suppliers", "purchases", "ledger", "reminders"],
  cash: ["cashbook", "payments", "expenses", "banks", "personal", "groups"],
  bills: ["pos", "invoices", "sales", "payments"],
  inventory: ["inventory", "purchases", "storefront"],
  installments: ["loans", "reminders", "payments"],
  staff: ["staff", "collections", "security"],
  reports: [
    "dashboard",
    "reports",
    "accounting",
    "targets",
    "assistant",
    "search",
  ],
  settings: [
    "account",
    "business",
    "security",
    "alerts",
    "offline",
    "backup",
    "preferences",
    "region",
    "plans",
    "help",
  ],
};
export function relatedTools(page) {
  if (!related[page]) return "";
  return `<section class="kit kit-related"><div class="kit-line"><h2>${label("Related tools")}</h2><a href="#tools">${label("All tools")}${arrow()}</a></div>
 <div>${related[page]
   .map((id) => {
     const area = areas.find((a) => a.id === id);
     return `<a href="${path(area)}">${icon(area.icon, 17)}${label(area.name)}</a>`;
   })
   .join("")}</div></section>`;
}
export function appearanceSettings() {
  const prefs = (name, title, items) =>
    `<div class="appearance-prefs" role="group" aria-label="${label(title)}">${items.map(([v, text, symbol]) => `<button type="button" data-display="${name}" data-value="${v}" aria-label="${label(text)}" title="${label(text)}" aria-pressed="${document.documentElement.dataset[name] === v}">${symbol ? icon(symbol, 16) : ""}${name === "accent" ? "" : label(text)}</button>`).join("")}</div>`;
  return `<section class="card display-card"><h2>${label("Appearance")}</h2>
 ${prefs("mode", "Theme", [
   ["light", "Light", "sun"],
   ["dark", "Dark", "moon"],
   ["system", "System", "monitor"],
 ])}
 <h3>${label("Accent color")}</h3>
 ${prefs("accent", "Accent color", [
   ["violet", "Violet"],
   ["ocean", "Ocean"],
   ["emerald", "Emerald"],
   ["rose", "Rose"],
 ])}
 <h3>${label("Font size")}</h3>
 ${prefs("size", "Font size", [
   ["standard", "Standard"],
   ["large", "Large"],
   ["xl", "Extra large"],
 ])}</section>`;
}
const repeated = {
  Members: ["Member", "Share"],
  Invoices: ["Invoice number", "Amount"],
  Tasks: ["Task", "Due date"],
  "Shopping cart": ["Product", "Quantity"],
};
const math = {
  Basic: ["First number", "Operation", "Second number"],
  Transaction: ["Amount", "Paid", "Discount"],
  Interest: ["Principal", "Interest rate (%)", "Days"],
  EMI: ["Principal", "Interest rate (%)", "Installments"],
  GST: ["Amount", "Tax (%)"],
  VAT: ["Amount", "Tax (%)"],
  Discount: ["Unit price", "Discount (%)"],
  "Profit margin": ["Unit cost", "Selling price"],
  "Selling price": ["Unit cost", "Profit margin (%)"],
  Percentage: ["Amount", "Percentage"],
};
