import { links as workspaceLinks } from "./workspace.js";
import { actions, btn, icon, menu, row, tile, title } from "./ui.js";
import { directory } from "./extras.js";
import { language, languages, tr } from "./language.js";
import { preference } from "./session.js";

const sections = [
  ["date", "Date & time", "clock-3"],
  ["trend", "Cash in hand", "chart-no-axes-combined"],
  ["summary", "Khata summary", "book-open"],
  ["bills", "Recent bills", "receipt-text"],
  ["entries", "Recent transactions", "wallet"],
  ["overdue", "Overdue", "calendar-clock"],
];
const colors = ["blue", "green", "orange", "violet", "red"];
const shortcuts = [
  ...actions.map(([id, label, symbol, color]) => [
    id,
    label,
    symbol,
    color,
    id + ".svg",
  ]),
  ["customer", "Add customer", "user-round-plus", "blue"],
  ["supplier", "Add supplier", "truck-plus", "green"],
  ["calc", "Calculator", "calculator", "violet"],
  ["scan", "Sprint Camera", "scan", "orange"],
  ...menu
    .slice(1)
    .map(([id, label, symbol], i) => [
      id,
      label,
      symbol,
      colors[i % colors.length],
      id === "installments" ? "installments.svg" : null,
    ]),
  ...workspaceLinks.map(([id, label, symbol], i) => [
    id,
    label,
    symbol,
    colors[i % colors.length],
  ]),
  ...directory.map(([key, name, symbol, , color]) => [
    "preview:" + key,
    name,
    symbol,
    color,
    key + (key === "shop" ? ".webp" : ".svg"),
  ]),
];
const defaults = { links: actions.map(([id]) => id), sections: [] };
const known = (items, ids) =>
  items.map(([id]) => id).filter((id) => ids.includes(id));
export function readHome(raw) {
  try {
    const saved = JSON.parse(raw);
    if (Array.isArray(saved?.links) && Array.isArray(saved.sections))
      return {
        links: known(shortcuts, saved.links),
        sections: known(sections, saved.sections),
      };
  } catch {
    /* Ignore malformed preferences. */
  }
  return defaults;
}
let home = readHome(preference("home"));
export const visible = (key) => home.sections.includes(key);

export function displaySettings() {
  return (
    '<section class="card display-settings">' +
    title(tr("Personalization")) +
    row(
      "customize",
      tr("Customize home"),
      tr("Quick links and home sections"),
      icon("chevron-right", 18),
      tile("layout-grid", "violet"),
    ) +
    '<div class="language-label">' +
    icon("languages", 19) +
    tr("Language") +
    "</div>" +
    '<div class="languages" role="group" aria-label="' +
    tr("Language") +
    '">' +
    Object.entries(languages)
      .map(
        ([id, name]) =>
          '<button type="button" data-action="language:' +
          id +
          '" aria-pressed="' +
          (id === language) +
          '" lang="' +
          id +
          '" dir="auto">' +
          name +
          "</button>",
      )
      .join("") +
    "</div></section>"
  );
}

// Remember the first Home visit, independently of edits, navigation and language.
let firstVisit;
export function renderHome(container) {
  if (firstVisit === undefined) {
    firstVisit = !preference("visitedHome") && preference("home") == null;
    preference("visitedHome", "1");
  }
  container.querySelector(".date").hidden = !visible("date");
  const grid = container.querySelector(".links");
  const signature = language + ":" + home.links.join(",");
  if (grid.dataset.links === signature) return;
  grid.dataset.links = signature;
  grid.innerHTML =
    shortcuts
      .filter(([id]) => home.links.includes(id))
      .map(([id, label, symbol, color, image]) =>
        btn(
          id,
          (image
            ? '<img src="assets/' + image + '" alt="">'
            : '<span class="link-art">' + icon(symbol, 30) + "</span>") +
            icon("arrow-up-right", 17) +
            "<span>" +
            tr(label) +
            (id.startsWith("preview:") ? " · " + tr("Design preview") : "") +
            "</span>",
          "shortcut " + color,
        ),
      )
      .join("") +
    (firstVisit
      ? btn(
          "customize",
          icon("plus", 22) + "<span>" + tr("Edit links") + "</span>",
          "shortcut edit-links",
          "Customize home",
        )
      : "");
}

export function customize(show, done) {
  const choices = (key, options) =>
    options
      .map(
        ([id, label, symbol]) =>
          `<label class="home-choice"><input type="checkbox" name="${key}" value="${id}" ${home[key].includes(id) ? "checked" : ""}>${icon(symbol, 18)}<span>${tr(label)}</span>${icon("check", 16)}</label>`,
      )
      .join("");
  show(
    tr("Customize home"),
    `<form id="customize-home">
    <div class="home-tabs">${["Quick links", "Home sections"].map((label, i) => `<button type="button" aria-pressed="${!i}">${tr(label)}</button>`).join("")}</div>
    <div class="home-options">${choices("links", shortcuts)}</div>
    <div class="home-options" hidden>${choices("sections", sections)}</div>
    <div class="home-save"><button type="reset" class="secondary">${tr("Reset")}</button><button type="submit" class="primary">${tr("Save changes")}</button></div></form>`,
  );
  const form = document.getElementById("customize-home");
  const tabs = form.querySelectorAll(".home-tabs button");
  const panels = form.querySelectorAll(".home-options");
  tabs.forEach(
    (button, i) =>
      (button.onclick = () =>
        tabs.forEach((tab, j) => {
          tab.setAttribute("aria-pressed", i === j);
          panels[j].hidden = i !== j;
        })),
  );
  form.onreset = (e) => {
    e.preventDefault();
    for (const input of form.querySelectorAll("input"))
      input.checked = defaults[input.name].includes(input.value);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(form);
    home = { links: data.getAll("links"), sections: data.getAll("sections") };
    const saved = JSON.stringify(home);
    preference("home", saved);
    done(preference("home") === saved);
  };
  tabs[0].focus();
}
