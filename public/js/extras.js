import { tr } from "./language.js";
import {
  actions,
  btn,
  empty,
  heading,
  icon,
  match,
  mainMenu,
  footerMenu,
  row,
  tile,
} from "./ui.js";

// These are visual previews. They don't collect shop data or start services.
export const directory = [
  [
    "vault",
    "Drive Vault",
    "folder-lock",
    "Keep business files together.",
    "blue",
    "File categories",
    "Bills",
    "Receipts",
    "Documents",
  ],
  [
    "check",
    "Smart Check",
    "clipboard-check",
    "Review a bill for errors.",
    "green",
    "Bill checks",
    "Item prices",
    "Quantities",
    "Totals",
  ],
  [
    "translate",
    "Live Translate",
    "languages",
    "Translate a conversation.",
    "violet",
    "Translation settings",
    "Your language",
    "Customer language",
    "Conversation",
  ],
  [
    "brand",
    "Brand Studio",
    "palette",
    "Design your shop’s identity.",
    "orange",
    "Design formats",
    "Business card",
    "Logo",
    "Sale poster",
  ],
  [
    "shop",
    "Virtual Shop",
    "store",
    "Display your products online.",
    "red",
    "Storefront essentials",
    "Shop details",
    "Product catalog",
    "Store link",
  ],
  [
    "helper",
    "AI Helper",
    "sparkles",
    "Ask about your business.",
    "violet",
    "Topics to explore",
    "Sales trends",
    "Stock levels",
    "Customer balances",
  ],
];

const artwork = (key) =>
  `<img alt="" width="132" height="112" src="assets/${key}.${key === "shop" ? "webp" : "svg"}">`;
const previewLabel = () =>
  `<span class="tag preview-label">${tr("Design preview")}</span>`;

export function toolPage(db) {
  return (
    heading(db, "tools", previewLabel()) +
    `<section class="tool-grid" aria-label="${tr("Business tools")}">${directory
      .map(([key, name, , description, color]) =>
        btn(
          "preview:" + key,
          `<span class="tool-art">${artwork(key)}</span>
      <span class="tool-copy"><strong>${tr(name)}</strong>${icon("arrow-up-right", 17)}<span>${tr(description)}</span></span>`,
          "tool-card " + color,
        ),
      )
      .join("")}</section>`
  );
}

export function toolPreview(key, show) {
  const item = directory.find(([id]) => id === key);
  if (!item) return;
  const [, name, , description, color, prompt, ...options] = item;
  show(
    tr(name),
    `<div class="feature-preview ${color}">
    <div class="tool-art">${artwork(key)}</div>
    <h3>${tr(prompt)}</h3>
    <ul>${options.map((label) => `<li>${tr(label)}</li>`).join("")}</ul>
    <p>${tr(description)} ${tr("This tool is a design preview.")}</p></div>` +
      btn("close", "Done", "primary"),
  );
}

export function findTool(show) {
  show(
    tr("Find a tool"),
    '<input aria-label="' +
      tr("Search tools") +
      '" id="find-tool" type="search" placeholder="' +
      tr("Search tools…") +
      '"><div id="tool-matches"></div>',
  );
  const input = document.getElementById("find-tool");
  const results = document.getElementById("tool-matches");
  const draw = () => {
    results.innerHTML =
      directory
        .filter(
          ([, name]) =>
            match(name, input.value) || match(tr(name), input.value),
        )
        .map(([id, name, symbol, , color]) =>
          row(
            "preview:" + id,
            tr(name),
            "",
            icon("chevron-right", 16),
            tile(symbol, color),
          ),
        )
        .join("") || empty("No matching tools");
  };
  input.oninput = draw;
  draw();
}

export function installmentPage(db) {
  return (
    heading(db, "installments", previewLabel()) +
    `
    <section class="card plan-intro">
      <div class="tool-art violet">${artwork("installments")}</div>
      <div><h2>${tr("Plan a sale in installments")}</h2>
      <p>${tr("Preview how to split a customer’s bill into scheduled payments. No payments or plans will be saved.")}</p>
      ${btn("new-plan", icon("calendar-plus", 18) + tr("Preview new plan"), "primary")}</div>
    </section>
    <section class="card plan-steps"><h2>${tr("Payment schedule")}</h2>
    <ol>${[
      ["users", "Customer", "Choose a customer and a bill."],
      ["hand-coins", "Down payment", "Enter the amount paid upfront."],
      [
        "calendar-clock",
        "Installments",
        "Choose the frequency and first due date.",
      ],
    ]
      .map(
        ([symbol, label, hint]) =>
          `<li>${tile(symbol, "violet")}<div><h3>${tr(label)}</h3><p>${tr(hint)}</p></div></li>`,
      )
      .join("")}</ol></section>`
  );
}

export function planPreview() {
  return (
    `<p>${tr("Design preview only. Nothing will be saved.")}</p>
    <div class="plan-fields">${[
      ["Customer", "Select a customer", "users"],
      ["Bill", "Choose a bill", "receipt-text"],
      ["Down payment", "Enter an amount", "banknote"],
      ["Frequency", "Choose a schedule", "calendar-range"],
      ["First due date", "Select a date", "calendar-clock"],
    ]
      .map(
        ([label, placeholder, symbol]) =>
          `<div>${tr(label)}<span>${icon(symbol, 17)}${tr(placeholder)}</span></div>`,
      )
      .join("")}</div>` + btn("close", "Done", "primary")
  );
}

export function moreMenu() {
  const links = (items) =>
    `<div class="more-grid">${items.map(([id, label, symbol]) => btn(id, icon(symbol, 19) + `<span>${tr(label)}</span>`)).join("")}</div>`;
  return (
    '<div class="more-menu"><h3>' +
    tr("Quick links") +
    "</h3>" +
    links([["scan", "Sprint Camera", "scan"], ...actions]) +
    "<h3>" +
    tr("Business") +
    "</h3>" +
    links([...mainMenu, ["calc", "Calculator", "calculator"]]) +
    '<div class="more-sections">' +
    links(footerMenu) +
    "</div></div>"
  );
}
