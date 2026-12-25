import { esc, btn, go, row, empty, pair, icon } from "./ui.js";
import { tr } from "./language.js";
import { dayKey } from "./ledger.js";
import { invoiceDocument, customTotals, styles } from "./invoice-model.js";
import { asset, invoicePages, sellerFields, amount } from "./invoice-render.js";

const tx = (s) => esc(tr(s));
const styleName = (i) => String(i + 1).padStart(2, "0") + " · " + styles[i];
export function invoicePanel(db) {
  const current = db.invoiceBook?.style || 1;
  return (
    '<section class="invoice-panel"><div class="invoice-controls"><label>' +
    tx("Invoice style") +
    '<select id="invoiceStyle">' +
    styles
      .map(
        (_, i) =>
          '<option value="' +
          (i + 1) +
          '"' +
          (i + 1 === current ? " selected" : "") +
          ">" +
          styleName(i) +
          "</option>",
      )
      .join("") +
    '</select></label><button type="button" class="secondary" data-gallery aria-expanded="false">' +
    icon("receipt-text", 17) +
    tx("All styles") +
    "</button></div>" +
    '<p class="quiet" data-style-status role="status">' +
    tx("Changing the style sets the default for this business.") +
    "</p>" +
    '<div class="style-grid" hidden>' +
    styles
      .map(
        (_, i) =>
          '<button type="button" data-style="' +
          (i + 1) +
          '" aria-pressed="' +
          (i + 1 === current) +
          '"><img loading="lazy" width="90" height="127" alt="" src="' +
          asset(i + 1) +
          '"><span>' +
          esc(styleName(i)) +
          "</span></button>",
      )
      .join("") +
    "</div>" +
    '<div class="invoice-preview-header"><strong>' +
    tx("Invoice preview") +
    '</strong><button type="button" class="link" data-zoom aria-pressed="false">' +
    tx("Zoom") +
    '</button></div><div class="invoice-scroll" dir="ltr"><div class="invoice-pages"></div></div></section>'
  );
}
export function bindInvoice(ctx) {
  const { modal, db, saveStyle } = ctx;
  const panel = modal.querySelector(".invoice-panel");
  const pages = panel.querySelector(".invoice-pages");
  const select = panel.querySelector("#invoiceStyle");
  const status = panel.querySelector("[data-style-status]");
  const grid = panel.querySelector(".style-grid"),
    gallery = panel.querySelector("[data-gallery]");
  let saved = Number(select.value),
    current;
  const jump = document.createElement("button");
  jump.type = "button";
  jump.className = "link invoice-jump";
  jump.textContent = tr("Invoice preview");
  const header = modal.querySelector(".section");
  header.querySelector("h2").after(jump);
  const atPreview = () =>
    modal.scrollTop > 0 &&
    (panel.getBoundingClientRect().top <=
      header.getBoundingClientRect().bottom + 20 ||
      modal.scrollHeight - modal.scrollTop - modal.clientHeight < 3);
  jump.onclick = () => {
    if (atPreview()) modal.scrollTop = 0;
    else panel.scrollIntoView({ block: "start" });
  };
  const scroll = () => {
    jump.textContent = tr(atPreview() ? "Back" : "Invoice preview");
  };
  modal.onscroll = scroll;
  modal.addEventListener(
    "close",
    () => {
      if (modal.onscroll === scroll) modal.onscroll = null;
    },
    { once: true },
  );
  const zoom = panel.querySelector("[data-zoom]");
  zoom.onclick = () => {
    const large = pages.classList.toggle("enlarge");
    zoom.setAttribute("aria-pressed", large);
    zoom.textContent = tr(large ? "Fit page" : "Zoom");
  };
  gallery.onclick = () => {
    grid.hidden = !grid.hidden;
    gallery.setAttribute("aria-expanded", !grid.hidden);
    if (!grid.hidden)
      grid
        .querySelector('[aria-pressed="true"]')
        .scrollIntoView({ block: "nearest" });
  };
  const paint = (d) => {
    current = d;
    const style = Number(select.value);
    pages.innerHTML = d
      ? invoicePages(d, style, db)
      : '<img class="blank-invoice" src="' +
        asset(style) +
        '" alt="' +
        esc(styleName(style - 1)) +
        '">';
    for (const button of grid.children)
      button.setAttribute(
        "aria-pressed",
        button.dataset.style === select.value,
      );
  };
  select.onchange = async () => {
    const n = Number(select.value);
    paint(current);
    if (n === saved) return;
    status.textContent = tr("Saving…");
    try {
      if (await saveStyle(n)) {
        saved = n;
        status.textContent = tr("Default style saved");
      } else {
        status.textContent = tr("Default style unchanged");
        select.value = saved;
        paint(current);
      }
    } catch (e) {
      select.value = saved;
      paint(current);
      ctx.error(e.message);
    }
  };
  grid.onclick = (e) => {
    const button = e.target.closest("button[data-style]");
    if (!button) return;
    select.value = button.dataset.style;
    gallery.onclick();
    select.scrollIntoView({ block: "nearest" });
    void select.onchange();
  };
  const paper = modal.querySelector("#paper");
  if (paper)
    paper.onchange = () => {
      jump.hidden = panel.hidden = paper.value !== "a4";
    };
  paint();
  return paint;
}
function nextNumber(db) {
  const docs = db.invoiceBook?.documents || [];
  const used = new Set(docs.map((d) => d.number.toLowerCase()));
  let i = docs.length + 1;
  while (used.has("c-" + String(i).padStart(4, "0"))) i++;
  return "C-" + String(i).padStart(4, "0");
}
const input = (label, name, max, value = "", extra = "") =>
  "<label>" +
  tx(label) +
  '<input name="' +
  name +
  '" maxlength="' +
  max +
  '" dir="auto" value="' +
  esc(value) +
  '" ' +
  extra +
  "></label>";
const num = (label, k, v = "", max = 12, extra = "") =>
  input(label, k, max, v, 'inputmode="decimal" ' + extra);
function line(data = {}) {
  return (
    '<div class="invoice-line">' +
    input("Item or service", "description", 100, data.description, "required") +
    input("Unit", "unit", 24, data.unit) +
    num("Quantity", "qty", data.qty || "1", 13, "required") +
    num("Unit price", "rate", data.rate, 12, "required") +
    '<button class="link" type="button" data-remove>' +
    tx("Remove") +
    "</button></div>"
  );
}
function selectedCustomer(p) {
  return {
    customer: p?.name || "",
    customerAddress: p?.address || "",
    customerPhone: p?.phone || "",
    customerEmail: p?.email || "",
  };
}
export function customInvoice(ctx, base = {}, party = null) {
  const { db, modal, show, money, save, error } = ctx;
  const currency = db.profile?.currency || "PKR",
    today = dayKey(Date.now());
  const d = {
    ...sellerFields(db),
    ...(party == null ? {} : selectedCustomer(db.parties[party])),
    ...base,
    number: nextNumber(db),
    date: today,
    due: "",
    paid: "",
    method: base.method || "Cash",
  };
  show(
    tr("Custom invoice"),
    '<div class="invoice-layout"><form id="customInvoice" method="post">' +
      '<p class="quiet">' +
      tx(
        "Standalone invoice. This does not change stock, cash or customer balances.",
      ) +
      "</p>" +
      '<div class="invoice-fields">' +
      input("Invoice number", "number", 32, d.number, "required") +
      input("Reference", "reference", 48, d.reference) +
      input("Issue date", "date", 10, d.date, 'type="date" required') +
      input("Due date", "due", 10, d.due, 'type="date"') +
      "</div>" +
      "<details" +
      (!d.seller ? " open" : "") +
      "><summary>" +
      tx("From") +
      " · <bdi>" +
      esc(d.seller || tr("Business name")) +
      "</bdi></summary>" +
      input("Business name", "seller", 60, d.seller, "required") +
      input("Your name", "owner", 48, d.owner) +
      input("Business address", "address", 100, d.address) +
      input("Email", "email", 120, d.email, 'type="email"') +
      input("Phone number", "phone", 24, d.phone) +
      "</details>" +
      "<h3>" +
      tx("Bill to") +
      "</h3>" +
      (db.parties.some((p) => !p.supplier && !p.archived)
        ? "<label>" +
          tx("Customer") +
          '<select id="savedCustomer"><option value="">' +
          tx("Custom customer") +
          "</option>" +
          db.parties
            .map((p, i) =>
              p.supplier || p.archived
                ? ""
                : '<option value="' + i + '">' + esc(p.name) + "</option>",
            )
            .join("") +
          "</select></label>"
        : "") +
      input("Customer name", "customer", 80, d.customer, "required") +
      "<details><summary>" +
      tx("Contact details") +
      "</summary>" +
      input("Address", "customerAddress", 120, d.customerAddress) +
      input("Email", "customerEmail", 120, d.customerEmail, 'type="email"') +
      input("Phone number", "customerPhone", 24, d.customerPhone) +
      "</details>" +
      "<h3>" +
      tx("Items") +
      " · " +
      esc(currency) +
      '</h3><div id="invoiceLines">' +
      (d.rows || [{}]).map(line).join("") +
      '</div><button type="button" class="secondary" data-add>＋ ' +
      tx("Add line") +
      "</button>" +
      '<div class="invoice-fields">' +
      num("Discount", "discount", d.discount || "0") +
      num("Tax (%)", "taxRate", d.taxRate || "0", 6) +
      num("Paid", "paid", d.paid || "0") +
      input("Payment method", "method", 48, d.method) +
      "</div>" +
      input("Account details", "bank", 100, d.bank) +
      input("Payment terms", "terms", 120, d.terms) +
      input("Notes", "notes", 500, d.notes) +
      '<div id="invTotal" aria-live="polite"></div><button class="primary" type="submit">' +
      tx("Save invoice") +
      "</button></form>" +
      invoicePanel(db) +
      "</div>",
  );
  const form = modal.querySelector("#customInvoice");
  const list = form.querySelector("#invoiceLines");
  const paint = bindInvoice(ctx);
  const totals = form.querySelector("#invTotal");
  function read() {
    const data = Object.fromEntries(new FormData(form));
    for (const k of ["description", "unit", "qty", "rate"]) delete data[k];
    data.rows = Array.from(list.children, (el) =>
      Object.fromEntries(
        Array.from(el.querySelectorAll("input"), (x) => [x.name, x.value]),
      ),
    );
    return data;
  }
  function refresh() {
    const data = read();
    form.querySelector("[data-add]").disabled = data.rows.length >= 50;
    list
      .querySelectorAll("[data-remove]")
      .forEach((el) => (el.hidden = data.rows.length === 1));
    modal.querySelector("#error").textContent = "";
    try {
      const sums = customTotals(
        {
          ...data,
          rows: data.rows.map((l) => ({
            ...l,
            rate: l.rate || "0",
            description: l.description || "—",
          })),
        },
        true,
      );
      totals.innerHTML =
        pair("Subtotal", money(sums.subtotal)) +
        pair("Tax", money(sums.tax)) +
        pair("Bill total", money(sums.total)) +
        pair("Amount due", money(sums.remaining));
      paint({ ...data, ...sums });
    } catch (e) {
      totals.textContent = tr(
        data.rows.some((r) => r.rate)
          ? e.message
          : "Enter a price to preview the invoice.",
      );
      paint();
    }
  }
  form.addEventListener(
    "invalid",
    (e) => {
      const details = e.target.closest("details");
      if (details) details.open = true;
    },
    true,
  );
  form.oninput = refresh;
  form.onclick = (e) => {
    if (e.target.closest("[data-add]") && list.children.length < 50) {
      list.insertAdjacentHTML("beforeend", line());
      list.lastElementChild.querySelector("input").focus();
      refresh();
    }
    if (e.target.closest("[data-remove]") && list.children.length > 1) {
      e.target.closest(".invoice-line").remove();
      refresh();
    }
  };
  const customers = form.querySelector("#savedCustomer");
  if (customers && party != null) customers.value = String(party);
  if (customers)
    customers.onchange = () => {
      const contact = selectedCustomer(db.parties[customers.value]);
      for (const [k, v] of Object.entries(contact)) form.elements[k].value = v;
      refresh();
    };
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await save(invoiceDocument(read()));
    } catch (e) {
      error(e.message);
    }
  };
  refresh();
}
export function invoiceHistory(ctx) {
  const { db, show, modal, money } = ctx;
  const list = db.invoiceBook?.documents || [];
  show(
    tr("Custom invoices"),
    btn("custom-invoice", "Custom invoice", "primary") +
      (list.length
        ? "<label>" +
          tx("Search") +
          '<input type="search" id="invoiceSearch"></label><div id="invoiceResults"></div>'
        : empty("No custom invoices yet.")),
  );
  if (!list.length) return;
  const search = modal.querySelector("#invoiceSearch");
  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    modal.querySelector("#invoiceResults").innerHTML =
      list
        .map((d, i) => {
          if (
            ![
              d.number,
              d.customer,
              d.reference,
              ...d.rows.map((r) => r.description),
            ]
              .join(" ")
              .toLowerCase()
              .includes(q)
          )
            return "";
          return row(
            "invoice-view:" + i,
            d.number + " · " + d.customer,
            esc(d.date),
            money(customTotals(d).total),
          );
        })
        .reverse()
        .join("") || empty("No records found.");
  };
  search.oninput();
}
export function openInvoice(ctx, i) {
  const d = ctx.db.invoiceBook?.documents[i];
  if (!d) throw Error("Choose an invoice.");
  const { show, money } = ctx,
    sums = customTotals(d);
  show(
    tr("Invoice") + " " + d.number,
    '<div class="invoice-layout"><div class="invoice-summary">' +
      pair("Invoice number", esc(d.number)) +
      pair("Issue date", esc(d.date)) +
      (d.due ? pair("Due date", esc(d.due)) : "") +
      pair("Bill to", esc(d.customer)) +
      sums.lines
        .map((l) => pair(l.item + " × " + l.qty, money(l.amount), true))
        .join("") +
      pair("Subtotal", money(sums.subtotal)) +
      pair("Discount", money(sums.discount)) +
      pair("Tax", money(sums.tax)) +
      pair("Bill total", money(sums.total)) +
      pair("Paid", money(sums.paid)) +
      pair("Amount due", money(sums.remaining)) +
      (d.method ? pair("Payment method", esc(d.method)) : "") +
      (d.notes ? pair("Notes", esc(d.notes)) : "") +
      btn("print", "Print / Save PDF", "primary") +
      go("invoice-copy:" + i, "Copy to new invoice") +
      go("invoice-history", "Custom invoices") +
      "</div>" +
      invoicePanel(ctx.db) +
      "</div>",
  );
  // A standalone invoice can use a different trading name from the shop.
  const heading = ctx.modal.querySelector(".doc-heading");
  heading.querySelector("strong").textContent = d.seller;
  heading.querySelector("p").textContent = [d.address, d.phone, d.email]
    .filter(Boolean)
    .join(" · ");
  bindInvoice(ctx)({ ...d, ...sums });
}
