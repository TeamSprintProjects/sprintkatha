import { tr } from "./language.js";
import { btn, esc, go, pair, row, empty, heading } from "./ui.js";
import { accounts, dayKey, toPaisa } from "./ledger.js";
import {
  invoiceTotal,
  walletBalance,
  wallets,
  activeEntries,
  analysis,
  creditBills,
  payroll,
  returnable,
  refund,
} from "./books.js";
import { productTitle, extended } from "./units.js";
import { priceAttrs } from "./stock-fields.js";
import { lineTotal } from "./pricing.js";
import { qr } from "./access.js";

export const pick = (label, name, list, current) =>
  "<label>" +
  esc(tr(label)) +
  '<select name="' +
  name +
  '">' +
  list
    .map(
      (v, i) =>
        '<option value="' +
        esc(v) +
        '" ' +
        (current === v ? "selected" : "") +
        ">" +
        esc((name === "account" && i) || name === "language" ? v : tr(v)) +
        "</option>",
    )
    .join("") +
  "</select></label>";
export function freeChoice(field, label, name, values, value = "") {
  return (
    field(label, name, 'maxlength="48" list="list-' + name + '"', value) +
    '<datalist id="list-' +
    name +
    '">' +
    [...new Set(values)]
      .map(
        (v) =>
          '<option value="' +
          esc(v) +
          '" label="' +
          esc(["wallet", "from", "to"].includes(name) ? v : tr(v)) +
          '"></option>',
      )
      .join("") +
    "</datalist>"
  );
}
export function walletField(
  db,
  field,
  initial = "Cash",
  name = "wallet",
  label = "Payment account",
) {
  return freeChoice(
    field,
    label,
    name,
    [...walletBalance(db).keys(), ...wallets],
    initial,
  );
}
export const overrideBox = () =>
  `<label><input type="checkbox" name="override">${tr("Owner override if above credit limit")}</label>`;
export function billPayments(db, field) {
  return (
    `<details><summary>${tr("Bank or wallet payment")}</summary>` +
    field("Digital portion of total paid", "digital", priceAttrs, "0") +
    walletField(db, field, "JazzCash") +
    "</details>"
  );
}
export function plans(db, money) {
  const rows = creditBills(db, accounts(db), dayKey(Date.now())).filter(
    (b) => b.plan,
  );
  return (
    heading(db, "installments", btn("new-plan", "New plan", "primary")) +
    `<section class="card plan-steps"><h2>${tr("Payment schedule")}</h2><p>${tr("Paid at sale is the down payment. Customer payments settle the oldest outstanding credit first.")}</p>` +
    (rows
      .map(({ t, schedule, rest, account }) => {
        const next = schedule.find((s) => s.status !== "Paid");
        return row(
          "schedule:" + t.bill,
          account.name + " " + tr("· Bill #") + t.bill,
          next ? tr(next.status) + " · " + next.due : tr("Paid"),
          money(rest),
        );
      })
      .join("") || empty("Create a credit bill, then add a monthly plan.")) +
    "</section>"
  );
}
export function bookScreens({
  db,
  stats,
  form,
  show,
  field,
  rupees,
  money,
  update,
  transaction,
  hidden,
}) {
  const today = dayKey(Date.now());
  function schedule(bill) {
    const { t, rest, schedule } = creditBills(db, stats.all, today).find(
      (b) => b.t.bill === bill,
    );
    show(
      t.name + " " + tr("· Bill #") + bill,
      pair("Total", money(invoiceTotal(t))) +
        pair("Down payment", money(t.cash + (t.funds || 0))) +
        pair("Outstanding", money(rest)) +
        schedule
          .map((s) =>
            pair(
              s.due + " · " + tr(s.status),
              money(s.received) + " / " + money(s.value),
            ),
          )
          .join("") +
        (rest ? go("settle:" + t.party, "Record customer payment") : "") +
        go("print", "Print / Save PDF"),
    );
  }
  function newPlan() {
    const choices = creditBills(db, stats.all, today).filter(
      (b) => b.rest && !b.plan,
    );
    if (!choices.length)
      return show(
        tr("New plan"),
        empty("No unplanned credit bills.") + go("bill", "New bill"),
      );
    form(
      "New installment plan",
      `<label>${tr("Customer and bill")}<select name="bill">` +
        choices
          .map(
            ({ t, rest }) =>
              '<option value="' +
              t.bill +
              '">' +
              esc(t.name) +
              " · #" +
              t.bill +
              " · " +
              money(rest) +
              "</option>",
          )
          .join("") +
        "</select></label>" +
        field(
          "Monthly installments",
          "months",
          'type="number" required min="1" max="120"',
          "3",
        ) +
        field("First due date", "first", 'type="date" required', today),
      "Save plan",
      (d) => update("plan", d, "Plan saved", "installments"),
      "Split the original credit amount. Earlier payments count towards the schedule. No extra charges.",
    );
  }
  function wallet() {
    const m = walletBalance(db);
    show(
      tr("Cash, banks & wallets"),
      [...m].map(([k, v]) => pair(k, money(v), true)).join("") +
        pair(
          "Combined funds",
          money([...m.values()].reduce((n, v) => n + v, 0)),
        ) +
        pair(
          "Utility commission today",
          money(
            activeEntries(db).reduce(
              (n, t) =>
                n +
                (t.commission && dayKey(t.time) === today ? t.commission : 0),
              0,
            ),
          ),
        ) +
        go("utility", "Mobile load / bill payment") +
        go("transfer", "Transfer funds") +
        go("in", "Record deposit") +
        go("out", "Record withdrawal") +
        `<h3>${tr("Account history")}</h3>` +
        pick("Filter by account", "account", ["All", ...m.keys()]) +
        '<div id="walletHistory"></div>',
    );
    const select = document.querySelector('#modal [name="account"]');
    select.onchange = () =>
      (document.querySelector("#walletHistory").innerHTML =
        db.entries
          .filter((t) =>
            select.selectedIndex === 0
              ? t.wallet || t.cash
              : select.value === "Cash"
                ? t.cash
                : t.wallet === select.value || t.toWallet === select.value,
          )
          .map(transaction)
          .join("") || empty("No entries"));
    select.onchange();
  }
  function utility() {
    form(
      "Mobile load / bill payment",
      freeChoice(field, "Service", "category", [
        "Jazz",
        "Telenor",
        "Zong",
        "Ufone",
        "Data package",
        "Electricity",
        "Gas",
        "Water",
        "Internet",
      ]) +
        field("Customer / reference", "name", 'required maxlength="48"') +
        walletField(db, field, "JazzCash", "wallet", "Service wallet") +
        rupees("Cash received (Rs)") +
        field("Commission retained", "commission", priceAttrs, "0"),
      "Record transaction",
      (d) => update("utility", d, "Utility transaction recorded"),
      "For a completed transaction. Records cash received and deducts the amount less commission from the wallet. This does not send money or mobile load.",
    );
  }
  function order(party) {
    if (hidden)
      return show(
        tr("Purchase order"),
        empty("Show balances before creating an order."),
      );
    if (!db.stock.length)
      return show(
        tr("Purchase order"),
        empty("Add inventory first.") + go("stock", "Add stock"),
      );
    form(
      tr("Order from") + " " + db.parties[party].name,
      db.stock
        .map(
          (p, i) =>
            "<fieldset><legend>" +
            esc(productTitle(p)) +
            "</legend>" +
            field("Quantity", "q" + i, 'inputmode="decimal"') +
            field(
              "Unit cost",
              "c" + i,
              priceAttrs,
              p.cost == null ? "" : p.cost / 100,
            ) +
            "</fieldset>",
        )
        .join(""),
      "Save purchase order",
      (d) =>
        update(
          "order",
          {
            party,
            lines: db.stock.flatMap((_, key) =>
              d["q" + key]
                ? [{ key, qty: d["q" + key], cost: d["c" + key] }]
                : [],
            ),
          },
          "Order saved to supplier",
        ),
      "Enter quantities for the products you need. Stock and supplier balances update only on receipt.",
    );
  }
  function orderView(party, id) {
    const p = db.parties[party],
      o = p.orders[id];
    const total = o.lines.reduce((n, l) => n + extended(l.qty, l.cost), 0);
    const content =
      pair("Supplier", esc(p.name)) +
      pair("Ordered", dayKey(o.time)) +
      o.lines
        .map((l) =>
          pair(
            productTitle(db.stock[l.key]) + " × " + l.qty,
            money(extended(l.qty, l.cost)),
          ),
        )
        .join("") +
      pair("Order total", money(total)) +
      go("print", "Print / Save PDF");
    if (o.received || hidden)
      return show(
        tr("Purchase order #") + (id + 1),
        content +
          (o.received
            ? go("entry:" + (db.entries.length - o.received), "View receipt")
            : ""),
      );
    form(
      tr("Purchase order #") + (id + 1),
      content +
        field("Paid in cash", "paid", priceAttrs, "0") +
        field("Due date", "due", 'type="date"'),
      "Receive full order",
      (d) => update("receive", { ...d, party, id }, "Order received"),
      "Restocks all items. Any unpaid balance goes to the supplier’s khata.",
    );
  }
  function transfer() {
    form(
      "Transfer funds",
      walletField(db, field, "Cash", "from", "From") +
        walletField(db, field, "Bank", "to", "To") +
        rupees(),
      "Transfer",
      (d) => update("transfer", d, "Transfer recorded"),
      "Moves the same amount out of one account and into another.",
    );
  }
  function quote(party, id) {
    const p = db.parties[party],
      q = p.quotes[id];
    const info =
      pair("Customer", esc(p.name)) +
      pair("Quoted", dayKey(q.time)) +
      q.lines
        .map((l) => pair(productTitle(l) + " × " + l.qty, money(lineTotal(l))))
        .join("") +
      pair("Total", money(q.total)) +
      go("print", "Print / Save PDF");
    if (q.converted)
      return show(
        tr("Quote #") + (id + 1),
        info + pair("Converted to bill", "#" + q.converted),
      );
    if (hidden)
      return show(
        tr("Quote"),
        info + empty("Show balances before converting."),
      );
    form(
      tr("Quote #") + (id + 1),
      info +
        field("Paid now", "paid", priceAttrs + " required", q.total / 100) +
        billPayments(db, field) +
        field("Credit due", "due", 'type="date"') +
        overrideBox(),
      "Convert to bill",
      (d) =>
        update(
          "convert",
          { ...d, override: !!d.override, id, party },
          "Bill saved",
          "bills",
        ),
      "Stock and payment will post at the quoted prices.",
    );
  }
  function returnForm(bill) {
    const list = returnable(db, bill);
    if (!list.some((r) => r.remaining))
      return show(tr("Return"), empty("Already returned in full."));
    const limit =
      creditBills(db, stats.all, today).find((b) => b.t.bill === bill)?.rest ||
      0;
    const counts = () =>
      list.map(
        (_, i) => document.querySelector('#modal [name="r' + i + '"]').value,
      );
    form(
      tr("Return · Bill #") + bill,
      list
        .map(({ line, remaining }, i) =>
          field(
            productTitle(line) + " " + tr("· up to") + " " + remaining,
            "r" + i,
            'type="number" step="0.001" min="0" max="' + remaining + '"',
            "0",
          ),
        )
        .join("") +
        field("Reason", "note", 'required maxlength="80"') +
        '<div id="refund"></div>',
      "Post return",
      (d) =>
        update(
          "return",
          { bill, note: d.note, quantities: counts() },
          "Return recorded",
        ),
      "Restores returned units, reduces remaining credit on this bill first and refunds the rest in cash.",
    );
    document.querySelector("#modal form").oninput = () => {
      const target = document.querySelector("#refund");
      try {
        const { total } = refund(db, bill, counts());
        target.innerHTML =
          pair("Credit note", money(Math.min(limit, total))) +
          pair("Cash refund", money(Math.max(0, total - limit)));
      } catch (e) {
        target.textContent = tr(e.message);
      }
    };
  }
  function payrollForm(id) {
    const person = db.staff[id];
    form(
      "Monthly payslip",
      field("Month", "month", 'type="month" required', today.slice(0, 7)) +
        field("Commissionable sales", "sales", priceAttrs, "0") +
        field("Bonus", "bonus", priceAttrs, "0") +
        field("Deduction", "deduction", priceAttrs, "0"),
      "Calculate",
      (d) => {
        const v = payroll(
          db,
          id,
          d.month,
          {
            sales: toPaisa(d.sales),
            bonus: toPaisa(d.bonus),
            deduction: toPaisa(d.deduction),
          },
          dayKey,
        );
        show(
          person.name + " · " + d.month,
          pair("Paid days", String(v.days)) +
            pair("Hours", String(v.hours)) +
            pair("Base pay", money(v.base)) +
            pair(
              tr("Overtime ·") + " " + v.overtime + " " + tr("hours"),
              money(v.extra),
            ) +
            pair("Commission", money(v.commission)) +
            pair("Bonus", money(v.bonus)) +
            pair("Deduction", money(v.deduction)) +
            pair("Paid / advanced", money(v.paid)) +
            pair("Net due", money(v.net)) +
            go("print", "Print / Save PDF") +
            (v.net > 0 && !hidden
              ? go(
                  "wages:" + id + ":" + d.month + ":" + v.net,
                  "Record payment",
                )
              : ""),
        );
      },
      "Uses recorded paid attendance only. Monthly rates use calendar days, weekly rates use seven days. Unmarked dates and unpaid leave earn zero. Bonus and deduction apply to this calculation only.",
    );
  }
  function reports() {
    const a = analysis(db, stats.all, today);
    const top = [...a.products].sort((x, y) => y[1] - x[1]).slice(0, 10);
    show(
      tr("Sales & aging"),
      pair("Net sales before tax", money(a.revenue)) +
        pair("Sales tax", money(a.tax)) +
        pair("Known cost of goods", money(a.cost)) +
        (a.missing
          ? pair("Sales lines missing cost", String(a.missing))
          : pair("Gross profit", money(a.revenue - a.cost))) +
        `<h3>${tr("Top products by revenue")}</h3>` +
        top
          .map(([key, value]) =>
            pair(productTitle(db.stock[key]), money(value), true),
          )
          .join("") +
        `<h3>${tr("Other outflows")}</h3>` +
        [...a.expenses]
          .map(([key, value]) => pair(key, money(value), true))
          .join("") +
        `<h3>${tr("Aging by account due date")}</h3><p>${tr("Receivable / payable. Accounts without due dates are excluded.")}</p>` +
        ["0–7", "8–30", "31–60", "61–90", "91+"]
          .map((label, i) =>
            pair(
              label + " " + tr("days"),
              money(a.age[i]) + " / " + money(a.suppliers[i]),
            ),
          )
          .join("") +
        `<h3>${tr("Largest outstanding balances")}</h3>` +
        stats.customers
          .filter((p) => p.balance)
          .sort((a, b) => b.balance - a.balance)
          .slice(0, 10)
          .map((p) => pair(p.name, money(p.balance), true))
          .join("") +
        go("print", "Print / Save PDF"),
    );
  }
  async function labels() {
    const items = db.stock.filter((p) => p.barcode || p.sku);
    if (!items.length)
      return show(
        tr("Product QR labels"),
        empty("Add barcodes or SKUs first."),
      );
    show(
      tr("Product QR labels"),
      items
        .map(
          (p) =>
            '<figure><canvas width="120" height="120"></canvas><figcaption>' +
            esc(productTitle(p)) +
            " · " +
            esc(p.barcode || p.sku) +
            "</figcaption></figure>",
        )
        .join("") + go("print", "Print / Save PDF"),
    );
    const targets = document.querySelectorAll("#modal canvas");
    for (const [i, p] of items.entries()) {
      if (!targets[i].isConnected) return;
      await qr(
        targets[i],
        JSON.stringify({
          type: "stock",
          name: p.name,
          barcode: p.barcode || p.sku,
          unit: p.unit,
          size: p.size,
          batch: p.batch,
        }),
      );
    }
  }
  return {
    utility,
    order,
    orderView,
    schedule,
    newPlan,
    wallet,
    transfer,
    quote,
    returnForm,
    payrollForm,
    reports,
    labels,
  };
}
