import { entryLabel, tr } from "./language.js";
import { invoiceTotal } from "./books.js";
import { productTitle, searchable } from "./units.js";
import { lineTotal } from "./pricing.js";
// Display recorded sales using the original prices, payment split and entry ID.
// The same money formatter applies the business currency and balance privacy.
import { btn, esc, fmt, icon, match, pair, timeOf } from "./ui.js";

export const billFilters = [
  "All",
  "Cash",
  "Credit",
  "Split",
  "Digital",
  "Reversed",
];

export function matchesBill(t, query, filter, reversed) {
  if (filter !== "All" && filter !== (reversed ? "Reversed" : t.method))
    return false;
  return (
    !query ||
    match(
      `Bill #${t.bill} ${t.name} ${t.method} ${t.description || ""}`,
      query,
    ) ||
    !!t.lines?.some((line) => match(searchable(line), query))
  );
}

function status(t, reversed) {
  const label = reversed ? "Reversed" : t.method;
  const color = reversed ? "bad" : label === "Cash" ? "good" : "accent";
  return `<span class="bill-status ${color}">${esc(tr(label))}</span>`;
}

export function billRow(t, index, reversed, money) {
  const when = fmt(t.time, { day: "numeric", month: "short" });
  return btn(
    "entry:" + index,
    `<span class="bill-symbol">${icon("receipt-text", 19)}</span>
    <span class="who">${tr("Bill")} #${esc(t.bill)}<small>${esc(t.name)}</small></span>
    ${status(t, reversed)}
    <span class="amount">${money(invoiceTotal(t))}<small>${when} · ${timeOf(t.time)}</small></span>
    ${icon("chevron-right", 15)}`,
    "row bill-row",
  );
}

export function receipt(t, business, number, reversed, money) {
  const items = (t.lines || [])
    .map(
      (line) => `
    <li><span>${esc(productTitle(line))}<small>${esc(line.qty)} × ${money(line.price)}${line.discount ? " · " + tr("Discount") + " " + money(line.discount) : ""}${line.tax ? " · " + tr("Tax") + " " + money(line.tax) : ""}</small></span>
        ${money(lineTotal(line))}</li>`,
    )
    .join("");
  const date = fmt(t.time, { day: "numeric", month: "short", year: "numeric" });
  return `<article class="receipt">
    <div class="receipt-heading">
      <div>${business ? "<h3>" + esc(business) + "</h3>" : ""}<p>${date} · ${timeOf(t.time)}</p></div>
      ${status(t, reversed)}
    </div>
    ${pair("Customer", esc(t.name))}
    ${items ? '<ul class="receipt-items">' + items + "</ul>" : ""}
    ${t.lines?.some((l) => l.tax) ? pair("Tax", money(t.lines.reduce((a, l) => a + (l.tax || 0), 0))) : ""}
    <div class="receipt-total">${pair("Bill total", money(invoiceTotal(t)))}</div>
    ${pair("Paid at sale", money(t.cash + (t.funds || 0)))}${t.wallet ? pair(t.wallet, money(t.funds), true) + pair("Cash", money(t.cash)) : ""}
    ${pair("Added to khata", money(t.delta))}
    ${reversed ? pair("Original payment", esc(tr(t.method))) : ""}
    ${t.description ? pair("Note", esc(t.description)) : ""}
    <p class="receipt-reference">${tr("Entry")} #${number} · ${esc(entryLabel(t))}</p>
  </article>`;
}
