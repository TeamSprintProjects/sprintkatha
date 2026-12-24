import { kitMatches } from "./toolkit.js";
import { links as workspaceLinks } from "./workspace.js";
import { tr } from "./language.js";
import {
  actions,
  btn,
  empty,
  icon,
  match,
  mainMenu,
  footerMenu,
  row,
  tile,
} from "./ui.js";

export const directory = [
  [
    "vault",
    "Encrypted backup",
    "folder-lock",
    "Save an encrypted copy of this business.",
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
    "Language",
    "languages",
    "Choose an interface language.",
    "violet",
    "Translation settings",
    "Your language",
    "Customer language",
    "Conversation",
  ],
  [
    "brand",
    "Business setup",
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
    "Product catalog",
    "store",
    "Print or save your product list.",
    "red",
    "Storefront essentials",
    "Shop details",
    "Product catalog",
    "Store link",
  ],
  [
    "helper",
    "Search my books",
    "sparkles",
    "Ask about your business.",
    "violet",
    "Topics to explore",
    "Sales trends",
    "Stock levels",
    "Customer balances",
  ],
];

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
      kitMatches(input.value) +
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

export function moreMenu() {
  const links = (items) =>
    `<div class="more-grid">${items.map(([id, label, symbol]) => btn(id, icon(symbol, 19) + `<span>${tr(label)}</span>`)).join("")}</div>`;
  return (
    '<div class="more-menu">' +
    btn(
      "tools",
      icon("layout-grid", 19) +
        tr("Browse all tools") +
        icon("arrow-right", 17),
      "kit-all",
    ) +
    "<h3>" +
    tr("Quick links") +
    "</h3>" +
    links([["scan", "Sprint Camera", "scan"], ...actions]) +
    "<h3>" +
    tr("Business") +
    "</h3>" +
    links([...mainMenu, ["calc", "Calculator", "calculator"]]) +
    '<div class="more-sections">' +
    links(footerMenu) +
    links(workspaceLinks) +
    "</div></div>"
  );
}
