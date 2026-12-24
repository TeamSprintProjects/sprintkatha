import { areas, groups } from "./tool-views.js";
import { tr } from "./language.js";
import { btn, icon, esc, row, tile, empty, fmt } from "./ui.js";

const label = (key) => esc(tr(key));
const assets = ["terminal", "paycards", "analytics"];
const featured = ["pos", "payments", "reports"];
const highlight = ["Checkout", "Collect payment", "Financial reports"];
const art = (name) => `<img src="assets/${name}.svg" alt="">`;
const colors = ["iris", "sea", "honey", "sky", "rose"];
const mark = (symbol, index = 0) =>
  `<span class="kit-mark ${colors[index % colors.length]}">${icon(symbol, 21)}</span>`;
const arrow = () => icon("arrow-up-right", 17);
const tag = () =>
  `<span class="kit-tag">${icon("eye", 16)}${label("Design preview")}</span>`;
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
        tr("Design preview"),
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
 <div class="kit-head"><div><h1>${label("Tools")}</h1>${tag()}</div>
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
const hint = () =>
  `<p class="kit-notice">${icon("info", 17)}${label("Preview only. Nothing is saved or sent.")}</p>`;
const quick = (action, title) =>
  ["guide", "terms"].includes(action)
    ? `<a class="kit-jump" href="#${action}">${label(title)}${arrow()}</a>`
    : btn(action, label(title) + arrow(), "kit-jump");
export function toolDetail({ area, index, panel }, data) {
  return `<div class="kit kit-detail" data-private="${data.hidden}" data-tool="${area.id}">
 <div class="kit-crumb"><a href="#tools">${icon("arrow-left", 17)}${label("All tools")}</a>${tag()}</div>
 <div class="kit-head"><div>${mark(area.icon, areas.indexOf(area))}<h1>${label(area.name)}</h1></div>
 <div class="kit-jumps">${area.actions.map(([action, title]) => quick(action, title)).join("")}</div></div>
 <div class="kit-tabs" aria-label="${label(area.name)}">${area.panels.map((p, i) => `<a href="${path(area, i)}" ${i === index ? 'aria-current="page"' : ""}>${label(p.title)}</a>`).join("")}</div>
 <div class="kit-stage">
 <section class="kit-sheet"><div class="kit-line"><h2>${label(panel.title)}</h2><button type="button" data-clear>${icon("history", 16)}${label("Reset")}</button></div>
 ${hint()}
 <div class="kit-fields">${panel.fields.map((f, i) => control(f, i, data)).join("")}</div>
 <button class="kit-review" type="button" data-review>${icon("eye", 17)}${label("Review layout")}</button>
 </section>
 <section class="kit-sample" aria-label="${label("Design preview")}" tabindex="-1">
 <div class="kit-proof"></div><button type="button" class="kit-return" data-return>${icon("arrow-left", 16)}${label("Back to editing")}</button>
 </section></div></div>`;
}
const groupTitle = (name) => `<span class="kit-label">${label(name)}</span>`;
const fieldTitle = (name, body, kind = "") =>
  `<div class="kit-wide ${kind}" role="group" data-caption="${label(name)}" aria-label="${label(name)}">${groupTitle(name)}${body}</div>`;
function options(name, values, id, radio = false, switches = false) {
  return fieldTitle(
    name,
    `<div class="${switches ? "kit-switches" : radio ? "kit-segment" : "kit-chips"}">${values.map((v, i) => `<label><input type="${radio ? "radio" : "checkbox"}" data-option="${esc(v)}" name="choice-${id}" value="${label(v)}" ${radio && !i ? "checked" : ""}><span>${switches ? "" : icon("check", 15)}${label(v)}</span></label>`).join("")}</div>`,
  );
}
function input(name, type = "text", placeholder = "") {
  return `<label class="kit-input" data-caption="${label(name)}">${groupTitle(name)}<input type="${["date", "time"].includes(type) ? type : "text"}" maxlength="80" autocomplete="off" dir="auto" placeholder="${esc(placeholder)}" ${["amount", "number"].includes(type) ? 'inputmode="decimal"' : ""}></label>`;
}
function control(field, id, data) {
  const content = drawField(field, id, data);
  if (!field.when) return content;
  return `<div data-condition="${id}" hidden>${content}</div>`;
}
function drawField({ type, label: name, options: values }, id, data) {
  const l = label(name);
  switch (type) {
    case "special":
      return special(name, id, data);
    case "amount":
      return input(name, type, data.code + " 0.00");
    case "number":
      return input(name, type, "0");
    case "note":
      return `<label class="kit-wide kit-input" data-caption="${l}">${groupTitle(name)}<textarea rows="3" dir="auto" maxlength="500" autocomplete="off"></textarea></label>`;
    case "choose":
      return `<label class="kit-input" data-caption="${l}">${groupTitle(name)}<select>${values.map((v) => `<option>${label(v)}</option>`).join("")}</select></label>`;
    case "tabs":
    case "multi":
    case "toggles":
      return options(name, values, id, type === "tabs", type === "toggles");
    case "table":
      return fieldTitle(
        name,
        `<div class="kit-table"><div>${values.map((v) => `<b>${label(v)}</b>`).join("")}</div><p>${icon("inbox", 23)}${label("No records found.")}</p></div>`,
      );
    case "totals":
      return fieldTitle(
        name,
        `<dl class="kit-totals">${values.map((v) => `<div><dt>${label(v)}</dt><dd>—</dd></div>`).join("")}</dl>`,
      );
    case "steps":
      return fieldTitle(
        name,
        `<ol class="kit-steps">${values.map((v, i) => `<li><b>${i + 1}</b>${label(v)}</li>`).join("")}</ol>`,
      );
    case "upload":
      return `<label class="kit-upload kit-wide" data-caption="${l}"><input type="file" aria-label="${l}" tabindex="0">${icon("image-up", 23)}<span>${l}<small>${values.map(label).join(" · ")}</small></span>${icon("plus", 18)}</label>`;
    default:
      return input(name, type);
  }
}
const calendar = () => {
  const now = new Date(),
    month = now.getMonth(),
    year = now.getFullYear();
  const start = new Date(year, month, 1).getDay(),
    days = new Date(year, month + 1, 0).getDate();
  return `<div class="kit-wide kit-calendar"><h3>${fmt(now, { month: "long", year: "numeric" })}</h3><div>${Array.from({ length: 7 }, (_, i) => `<small>${fmt(new Date(2025, 5, i + 1, 12), { weekday: "short" })}</small>`).join("")}${"<i></i>".repeat(start)}${Array.from({ length: days }, (_, i) => `<button type="button" data-day="${year}-${String(month + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}" aria-pressed="${i + 1 === now.getDate()}">${i + 1}</button>`).join("")}</div></div>`;
};
const repeated = {
  Members: ["Member", "Share"],
  Invoices: ["Invoice number", "Amount"],
  Tasks: ["Task", "Due date"],
  "Shopping cart": ["Product", "Quantity"],
};
function repeatRow(name) {
  const [first, second] = repeated[name];
  return `<div class="kit-repeat">${input(first)}${input(second, name === "Tasks" ? "date" : "number")}<button type="button" aria-label="${label("Remove item")}" data-remove-line>${icon("x", 17)}</button></div>`;
}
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
function mathFields(key) {
  return math[key]
    .map((name) =>
      name === "Operation"
        ? control({
            type: "choose",
            label: name,
            options: ["+", "−", "×", "÷"],
          })
        : input(name, "number", "0"),
    )
    .join("");
}
export const metricTiles = (items) =>
  `<div class="kit-wide kit-metrics">${items.map(([k, v]) => `<div><small>${label(k)}</small><strong>${v}</strong></div>`).join("")}</div>`;
function special(name, id, data) {
  if (Object.hasOwn(repeated, name))
    return `<div class="kit-wide kit-lines">${groupTitle(name)}<div>${repeatRow(name)}${name === "Members" ? repeatRow(name) : ""}</div><button type="button" data-add-line="${name}">${icon("plus", 17)}${label(repeated[name][0])}</button></div>`;
  switch (name) {
    case "Calendar":
      return calendar();
    case "Sign in":
      return (
        options("Sign-in method", signIn, id, true) +
        `<div class="kit-wide kit-auth" aria-live="polite"></div>`
      );
    case "Template":
    case "Plans":
      return fieldTitle(
        name,
        `<div class="kit-templates">${(name === "Template" ? templates : plans).map((v, i) => `<label><input type="radio" name="style" value="${label(v)}" ${!i ? "checked" : ""}><span>${name === "Template" ? '<i class="kit-tiny"><b></b></i>' : icon(["user", "sparkles", "building-2"][i], 24)}${label(v)}</span></label>`).join("")}</div>`,
      );
    case "Appearance":
      return (
        options("Theme", ["Light", "Dark", "System"], id, true) +
        options(
          "Accent color",
          ["Violet", "Ocean", "Emerald", "Rose"],
          "accent",
          true,
        ) +
        options("Font size", ["Standard", "Large", "Extra large"], "font", true)
      );
    case "App rating":
      return options(name, ["1 ★", "2 ★", "3 ★", "4 ★", "5 ★"], id, true);
    case "FAQ":
      return `<div class="kit-wide kit-faq">${[
        ["Customize home", "Settings", "customize"],
        ["Hide balances", "Privacy & data", "settings"],
        ["Backup & recovery", "Settings", "recovery"],
      ]
        .map(
          ([a, b, c]) =>
            `<details><summary>${label(a)}</summary><p>${label(b)} · ${quick(c, a)}</p></details>`,
        )
        .join("")}</div>`;
    case "Overview":
      return metricTiles(data.metrics);
    case "Alerts":
      return metricTiles(data.alerts);
    case "Business math":
      return `<div class="kit-wide kit-math">${options("Calculator", Object.keys(math), id, true)}<div class="kit-fields">${mathFields("Basic")}</div></div>`;
    case "Questions":
      return `<div class="kit-wide kit-questions">${["How are sales trending?", "What needs restocking?", "Which payments are overdue?"].map((k) => `<button type="button" data-question>${icon("sparkles", 16)}${label(k)}</button>`).join("")}</div>`;
    case "Denominations":
      return `<div class="kit-wide kit-notes">${[10, 20, 50, 100, 500, 1000, 5000].map((n) => input(String(n), "number", "× 0")).join("")}</div>`;
  }
}

function updateFields(fields, panel) {
  for (const box of fields.querySelectorAll("[data-condition]")) {
    const { source, values } = panel.fields[box.dataset.condition].when;
    const id = panel.fields.findIndex((f) => f.label === source);
    const selected = fields.querySelector(`[name="choice-${id}"]:checked`);
    box.hidden = !values.includes(selected?.dataset.option);
  }
  const auth = fields.querySelector(".kit-auth");
  if (auth) {
    const method = fields.querySelector("input[type=radio]:checked").dataset
      .option;
    const title = [
      "Verification code",
      "Email & password",
      "Continue with Google",
      "Continue with Apple",
      "Reset password",
    ][signIn.indexOf(method)];
    auth.innerHTML =
      icon(method === signIn[0] ? "smartphone" : "shield-check", 24) +
      `<span>${label(title)}</span>` +
      (signIn.indexOf(method) < 2
        ? '<b aria-hidden="true">• • • • • •</b>'
        : arrow());
  }
}

// Keep input only in this view. No financial computation or submission.
function readFields(root) {
  const fields = [];
  for (const box of root.querySelectorAll(".kit-fields [data-caption]")) {
    if (box.closest("[hidden]")) continue;
    const controls = box.querySelectorAll(
      "input:not([type=checkbox],[type=radio]),textarea,select,input:checked",
    );
    const value = [...controls]
      .map((el) => (el.type === "file" ? el.files[0]?.name : el.value.trim()))
      .filter(Boolean)
      .join(" · ");
    if (value) fields.push([box.dataset.caption, value]);
  }
  return fields;
}
function sample(root, view, hidden) {
  const { area, panel } = view,
    style = panel.layout;
  updateFields(root.querySelector(".kit-fields"), panel);
  const fields = readFields(root);
  const value = (key, fallback = "—") =>
    fields.find(([name]) => name === tr(key))?.[1] || fallback;
  const title = label(panel.title);
  const brand = `<span class="kit-logo"><img src="assets/sprint.svg" alt="">Sprint Katha</span>`;
  const artMap = {
    report: "analytics",
    preferences: "check",
    transfer: "paycards",
    memo: "bill",
    chart: "analytics",
    receipt: "bill",
    ledger: "in",
    shield: "vault",
    calendar: "installments",
    route: "out",
    assistant: "helper",
    box: "stock",
    phone: "reminders",
    paper: "check",
    split: "paycards",
    calculator: "terminal",
    pass: "brand",
    card: "paycards",
  };
  const top = `<div class="kit-cover ${colors[areas.indexOf(area) % colors.length]}"><div><small>${label(area.name)}</small><h3>${title}</h3></div>${art(artMap[style])}</div>`;
  const detail = (pairs) =>
    `<dl class="kit-recap">${pairs.map(([key, v]) => `<div><dt>${esc(key)}</dt><dd dir="auto">${hidden ? "••••" : esc(v)}</dd></div>`).join("")}</dl>`;
  let body = "";
  const data = hidden
    ? () => "••••"
    : (key, fallback) => esc(value(key, fallback));
  switch (style) {
    case "memo":
      body = `<div class="kit-note"><small>${data("Type")}</small><h3>${data("Title", tr("Notes"))}</h3><p dir="auto">${data("Notes")}</p>${fields
        .filter(([key]) => key === tr("Task"))
        .map(
          ([, v]) =>
            `<div>${icon("circle-check", 16)}${hidden ? "••••" : esc(v)}</div>`,
        )
        .join(
          "",
        )}<small>${label("Due date")} · ${data("Due date")}</small></div>`;
      break;
    case "report": {
      const table = panel.fields.find((f) =>
        ["table", "totals"].includes(f.type),
      );
      const lines =
        table?.options ||
        panel.fields
          .filter((f) => ["text", "amount", "date", "multi"].includes(f.type))
          .map((f) => f.label);
      body = `<div class="kit-paper t-1">${brand}<h3>${data("Report name", value("Report", tr(panel.title)))}</h3>
        <p>${data("Period", value("Name", value("Supplier", value("Employee", value("Group name", tr(area.name))))))}</p>
        <hr>${lines.map((k) => `<div><span>${label(k)}</span><b>${data(k)}</b></div>`).join("")}<hr><small>${label("Design preview")}</small></div>`;
      break;
    }
    case "preferences": {
      const choices = panel.fields
        .flatMap((f) =>
          f.type === "special"
            ? ["Theme", "Accent color", "Font size"]
            : [f.label],
        )
        .filter((k) => value(k, ""));
      body = `<div class="kit-config">${
        choices
          .slice(0, 4)
          .map(
            (k) =>
              `<div>${icon("check", 17)}<span>${label(k)}<strong dir="auto">${data(k)}</strong></span></div>`,
          )
          .join("") || `<p>${label("Your selections will appear here.")}</p>`
      }</div>`;
      break;
    }
    case "transfer": {
      const from = panel.fields.find((f) => f.label.startsWith("From")).label;
      const to = panel.fields.find((f) => f.label.startsWith("To")).label;
      body = `<div class="kit-route"><b>${data(from, tr(from))}</b><span></span>${icon("arrow-right", 18)}<span></span><b>${data(to, tr(to))}</b></div>`;
      break;
    }
    case "card":
    case "pass":
      body = `<div class="kit-credit ${style}"><div>${brand}${icon(style === "card" ? "wallet-cards" : "contact", 24)}</div>
 <strong>${data("Name", value("Customer", value("Business name", value("Account name", value("Plans", tr(area.name))))))}</strong>
 <div><b>${style === "card" ? "••••   ••••   ••••   " + data("Last four digits", "••••") : title}</b>${icon("scan", 25)}</div></div>`;
      break;
    case "receipt":
    case "paper": {
      const template = templates.findIndex((t) => value("Template") === tr(t));
      body = `<div class="kit-paper t-${template}">${brand}<h3>${data("Document", tr(panel.title))}</h3><p>${data("Business name", "")}</p>
 <div><span>${label("Reference")}</span><b>${data("Invoice number", value("Reference"))}</b></div>
 <div><span>${label("Date")}</span><b>${data("Date", value("Due date"))}</b></div>
 <hr><div><span>${data("Product", tr("Item"))}</span><b>${data("Quantity")}</b></div>
 <div><span>${label("Amount")}</span><b>${data("Amount", value("Unit price"))}</b></div>
 <hr><div><strong>${label("Total")}</strong><strong>—</strong></div>
 <i></i></div>`;
      break;
    }
    case "phone":
    case "assistant":
      body = `<div class="kit-phone"><i></i>${brand}<h3>${title}</h3><p dir="auto">${data(style === "phone" ? "Message" : "Question", value("Note", value("Transaction", value("Customer", value("Language", tr(area.name))))))}</p><small>${data("Channels", value("Language", ""))}</small></div>`;
      break;
    case "calculator":
      body = `<div class="kit-calculator"><small>${data("Calculator")}</small><strong>—</strong><div>${["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "=", "+"].map((c) => `<b>${c}</b>`).join("")}</div></div>`;
      break;
    case "shield":
      body = `<div class="kit-lock">${icon("shield-check", 48)}<strong>${data("Sign-in method", tr(panel.title))}</strong><small>● ● ● ●</small></div>`;
      break;
    case "calendar":
      body = `<div class="kit-date">${icon("calendar-clock", 30)}<div><strong>${data("Date", value("Start date", value("First due date", tr("Schedule"))))}</strong><small>${data("Time", value("Repeat", ""))}</small></div></div>`;
      break;
    case "chart":
      body = `<div class="kit-chart"><strong>${data("Report", value("Period", tr(panel.title)))}</strong><div>${icon("chart-no-axes-combined", 30)}${label("No records found.")}</div></div>`;
      break;
    case "box":
      body = `<div class="kit-package">${art("stock")}<div><b>${data("Product", tr("Product"))}</b><small>${data("SKU", tr("SKU"))}</small></div></div>`;
      break;
    case "split":
      body = `<div class="kit-split">${
        fields
          .filter(([k]) => k === tr("Member"))
          .map(([, v]) => `<b>${hidden ? "•" : esc(v.slice(0, 1))}</b>`)
          .join("") || icon("users", 32)
      }<strong>${data("Split by")}</strong></div>`;
      break;
    case "route":
      body = `<div class="kit-route">${icon("store", 22)}<span></span>${icon("arrow-right", 18)}<span></span>${icon("map-pin", 24)}</div>`;
      break;
    case "ledger":
      body = `<div class="kit-pair"><div>${icon("arrow-down-left", 20)}${label("Credit")}<b>—</b></div><div>${icon("arrow-up-right", 20)}${label("Debit")}<b>—</b></div></div>`;
      break;
  }
  root.querySelector(".kit-proof").innerHTML =
    ([
      "card",
      "pass",
      "receipt",
      "paper",
      "report",
      "memo",
      "phone",
      "assistant",
      "calculator",
    ].includes(style)
      ? ""
      : top) +
    body +
    (style === "preferences" && fields.length <= 4
      ? ""
      : `<h3 class="kit-proof-title">${label("Review")}</h3>` +
        (fields.length
          ? detail(fields)
          : `<p class="kit-blank">${label("Your selections will appear here.")}</p>`)) +
    hint();
}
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
  const fields = kit.querySelector(".kit-fields");
  const original = fields.innerHTML;
  const paint = () =>
    sample(kit, view, document.body.classList.contains("hide-amounts"));
  const review = (on) => {
    kit.classList.toggle("reviewing", on);
    const target = kit.querySelector(on ? ".kit-sample" : "[data-review]");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: on ? "start" : "nearest" });
  };
  kit.oninput = (e) => {
    const el = e.target;
    if (el.type === "file")
      el.nextElementSibling.nextElementSibling.querySelector(
        "small",
      ).textContent = el.files[0]?.name || "—";
    if (el.closest(".kit-math") && el.type === "radio") {
      const key = Object.keys(math).find((k) => tr(k) === el.value);
      if (key)
        kit.querySelector(".kit-math .kit-fields").innerHTML = mathFields(key);
    }
    paint();
  };
  kit.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b || b.dataset.action) return;
    if (b.hasAttribute("data-review")) return review(true);
    if (b.hasAttribute("data-return")) return review(false);
    if (b.hasAttribute("data-clear")) fields.innerHTML = original;
    if (b.dataset.addLine) {
      const list = b.previousElementSibling;
      list.insertAdjacentHTML("beforeend", repeatRow(b.dataset.addLine));
      list.lastElementChild.querySelector("input").focus();
    }
    if (b.hasAttribute("data-remove-line")) b.parentElement.remove();
    if (b.dataset.day) {
      fields.querySelector("input[type=date]").value = b.dataset.day;
      fields
        .querySelectorAll("[data-day]")
        .forEach((el) => el.setAttribute("aria-pressed", el === b));
    }
    if (b.hasAttribute("data-question")) {
      const el = fields.querySelector("textarea");
      el.value = b.textContent.trim();
      el.focus();
    }
    paint();
  };
  sample(kit, view, hidden);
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
  return `<section class="kit kit-related"><div class="kit-line"><h2>${label("Design previews")}</h2><a href="#tools">${label("All tools")}${arrow()}</a></div>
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
