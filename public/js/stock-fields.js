import { tr } from "./language.js";
import { esc, pair, go } from "./ui.js";
import { presets, productTitle, extended } from "./units.js";
import { businessTypes, suggestItems } from "./catalog.js";
import { dayKey, DAY } from "./ledger.js";
const options = (values) =>
  values
    .map(
      (v) =>
        '<option value="' + esc(v) + '" label="' + esc(tr(v)) + '"></option>',
    )
    .join("");
export const qtyAttrs =
  'type="number" step="0.001" min="0.001" max="999999999" inputmode="decimal" required';
export const priceAttrs = 'inputmode="decimal" maxlength="12"';
export function measurements(field, index, product = {}, lock = false) {
  return (
    field(
      "Selling unit or custom unit",
      "unit" + index,
      'maxlength="24" list="stockUnits" ' +
        (lock && product.unit ? "readonly" : ""),
      product.unit,
    ) +
    field(
      "Size / pack contents",
      "size" + index,
      'maxlength="32" list="stockSizes" ' +
        (lock && product.size ? "readonly" : ""),
      product.size,
    )
  );
}
export function suggestions(type, stock) {
  const { units, sizes } = presets(type, stock);
  return (
    '<datalist id="stockUnits">' +
    options(units) +
    '</datalist><datalist id="stockSizes">' +
    options(sizes) +
    "</datalist>"
  );
}
export function expiring(p, now = Date.now()) {
  return p.qty > 0 && p.expiry && p.expiry <= dayKey(now + 30 * DAY);
}
export function stockMetrics(stock) {
  let cost = 0,
    retail = 0,
    margin = 0,
    unknown = 0;
  for (const p of stock) {
    const value = extended(p.qty, p.price);
    retail += value;
    if (p.cost == null) {
      if (p.qty) unknown++;
      continue;
    }
    const basis = extended(p.qty, p.cost);
    cost += basis;
    margin += value - basis;
  }
  return { cost, retail, margin, unknown };
}
export function stockEditor(
  { db, stats, form, field, rupees, textField, scanButton, update },
  id,
  seed = {},
) {
  const item = db.stock[id],
    p = item || seed;
  const type = p.category || db.profile?.type || "Retail shop";
  const amount = (k) => (item?.[k] == null ? "" : item[k] / 100);
  const suppliers =
    `<label>${tr("Supplier")}<select name="supplier"><option value="">${tr("Unassigned")}</option>` +
    stats.suppliers
      .map(
        (s) =>
          '<option value="' +
          s.id +
          '" ' +
          (s.id === p.supplier ? "selected" : "") +
          ">" +
          esc(s.name) +
          "</option>",
      )
      .join("") +
    "</select></label>";
  form(
    item ? "Restock" : "Add stock",
    (item
      ? pair(productTitle(item), item.qty + " " + tr("in stock"), true)
      : scanButton("stock", "Scan label or invoice") +
        textField("Product name", "name", p.name)) +
      '<div class="stock-catalog"><label>' +
      tr("Suggested items by category") +
      `<select name="category"></select></label><div class="suggestions" role="group" aria-label="${tr("Product suggestions")}"></div></div>` +
      measurements(field, "", p, !!item) +
      '<div id="presetLists">' +
      suggestions(type, db.stock) +
      "</div>" +
      field("Barcode (optional)", "barcode", 'maxlength="48"', p.barcode) +
      field(
        "Quantity to add",
        "qty",
        item ? qtyAttrs.replace('min="0.001"', 'min="0"') : qtyAttrs,
        item ? "0" : (p.qty ?? "1"),
      ) +
      rupees("Selling price per unit (Rs)", item ? amount("price") : p.amount) +
      `<details><summary>${tr("Cost, supplier, batch and alerts")}</summary>` +
      field("SKU / item code", "sku", 'maxlength="48"', p.sku) +
      field("Brand", "brand", 'maxlength="48"', p.brand) +
      suppliers +
      field("Purchase cost per unit", "cost", priceAttrs, amount("cost")) +
      field(
        "Wholesale price per unit",
        "wholesale",
        priceAttrs,
        amount("wholesale"),
      ) +
      field("Tax (%)", "tax", priceAttrs, amount("tax")) +
      field(
        "Low stock below",
        "minimum",
        'type="number" step="0.001" min="0" placeholder="5"',
        p.minimum,
      ) +
      field(
        "Batch",
        "batch",
        'maxlength="32" ' + (item?.batch ? "readonly" : ""),
        p.batch,
      ) +
      field("Expiry", "expiry", 'type="date"', p.expiry) +
      "</details>",
    item ? "Update stock" : "Add product",
    (d) => update("stock", { ...d, id }, "Stock updated"),
    undefined,
    item
      ? go("variant:" + id, "Add another size, unit or batch") +
          go("adjust:" + id, "Adjust stock") +
          go("desk:new:product:" + id, "Edit product") +
          go("desk:photo:stock:" + id, "Photo or document") +
          go("desk:archive:stock:" + id, "Archive product") +
          (item.moves || [])
            .slice()
            .reverse()
            .map((m) =>
              pair(
                dayKey(m.time) + " · " + tr(m.reason) + " · " + m.note,
                String(m.qty),
              ),
            )
            .join("")
      : "",
  );
  const host = document.querySelector("#modal .stock-catalog"),
    select = host.querySelector("select");
  if (item) {
    host.querySelector(".suggestions").remove();
    for (const c of new Set([...businessTypes, type]))
      select.add(new Option(tr(c), c));
    select.value = type;
  } else
    suggestItems(
      host,
      type,
      db.stock,
      document.querySelector('#modal input[name="name"]'),
    );
  const sync = () =>
    (document.querySelector("#presetLists").innerHTML = suggestions(
      select.value,
      db.stock,
    ));
  select.addEventListener("change", sync);
  sync();
}
export function adjustment(p, id, { form, field, update }) {
  form(
    "Adjust stock",
    pair(productTitle(p), p.qty + " " + tr("in stock"), true) +
      `<label>${tr("Reason")}<select name="reason">` +
      [
        "Damaged",
        "Lost",
        "Expired",
        "Returned to supplier",
        "Customer return",
        "Count increase",
        "Count decrease",
      ]
        .map((r) => '<option value="' + r + '">' + tr(r) + "</option>")
        .join("") +
      "</select></label>" +
      field("Quantity", "qty", qtyAttrs) +
      field("Reason note", "note", 'required maxlength="80"'),
    "Save adjustment",
    (d) => update("adjust", { ...d, id }, "Stock adjusted"),
    "Changes the stock count only. Use bill returns for refunds.",
  );
}
