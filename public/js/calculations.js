import { decimal, percent } from "./pricing.js";
import { ratio, plus, check, loanSchedule } from "./finance.js";
import { pair, go } from "./ui.js";
import { choose } from "./work-tools.js";
import { dayKey } from "./ledger.js";

const operations = [
  "GST / VAT added",
  "GST / VAT included",
  "Discount",
  "Profit margin",
  "Selling price",
  "Percentage",
  "Simple interest",
  "EMI",
  "Transaction",
];
const units = {
  kg: ["mass", 1000],
  g: ["mass", 1],
  tonne: ["mass", 1000000],
  lb: ["mass", 453.59237],
  L: ["volume", 1000],
  ml: ["volume", 1],
  "US gallon": ["volume", 3785.411784],
  "Imperial gallon": ["volume", 4546.09],
  m: ["length", 1000],
  mm: ["length", 1],
  cm: ["length", 10],
  km: ["length", 1000000],
  inch: ["length", 25.4],
  foot: ["length", 304.8],
  yard: ["length", 914.4],
};
const choices = (a) => a.map((k) => [k, k]);
export function calculation(k, { amount, rate, second, periods = 1 }) {
  const a = decimal(amount),
    b = decimal(second || 0),
    p = decimal(rate || 0);
  if (k === "EMI") {
    const rows = loanSchedule({
      amount,
      periods,
      rate,
      start: "2026-01-01",
      frequency: "Monthly",
      interest: "EMI",
    });
    return [
      ["First payment", rows[0].amount],
      ["Final payment", rows.at(-1).amount],
      ["Total", rows.reduce((n, s) => n + s.amount, 0)],
    ];
  }
  if (k === "Simple interest") {
    const interest = ratio(a, p * Number(periods), 3650000);
    return [
      ["Interest", interest],
      ["Total", a + interest],
    ];
  }
  if (k === "Profit margin") {
    check(b > 0, "Enter a selling price.");
    return [
      ["Profit", b - a],
      ["Margin", (((b - a) * 100) / b).toFixed(2) + "%"],
    ];
  }
  if (k === "Selling price")
    return [["Selling price", ratio(a, 10000, 10000 - p)]];
  if (k === "Transaction") return [["Balance", a - b]];
  if (k === "GST / VAT included") {
    const net = ratio(a, 10000, 10000 + p);
    return [
      ["Before tax", net],
      ["Tax", a - net],
    ];
  }
  const part = percent(a, p);
  if (k === "Percentage") return [["Result", part]];
  return k === "Discount"
    ? [
        ["Discount", part],
        ["Net", a - part],
      ]
    : [
        ["Tax", part],
        ["Total", a + part],
      ];
}
export function calculatorTools(kind, { db, form, field, money, show }) {
  const number = (label, k, v = "") =>
    field(label, k, 'required inputmode="decimal" maxlength="15"', v);
  const result = (title, values) =>
    show(
      title,
      values
        .map(([k, v]) => pair(k, typeof v === "number" ? money(v, true) : v))
        .join("") + go("desk:" + kind, "Calculate again"),
    );
  if (kind === "math") {
    const render = () => {
      const op = document.querySelector("#modal select").value;
      document.querySelector("#calcInputs").innerHTML =
        number(
          ["Selling price", "Profit margin"].includes(op) ? "Cost" : "Amount",
          "amount",
        ) +
        (["Transaction", "Profit margin"].includes(op)
          ? number(op === "Transaction" ? "Paid" : "Selling price", "second")
          : number(
              op === "EMI"
                ? "Rate per installment (%)"
                : op === "Simple interest"
                  ? "Annual rate (%)"
                  : "Percent",
              "rate",
            )) +
        (["EMI", "Simple interest"].includes(op)
          ? field(
              op === "EMI" ? "Installments" : "Days",
              "periods",
              'type="number" min="1" max="36500" required',
              "12",
            )
          : "");
    };
    form(
      "Business calculators",
      choose("Calculator", "op", choices(operations)) +
        '<div id="calcInputs"></div>',
      "Calculate",
      (d) => result(d.op, calculation(d.op, d)),
    );
    document.querySelector("#modal select").onchange = render;
    render();
    return;
  }
  if (kind === "dueDate")
    return form(
      "Due date",
      field("Start date", "date", 'type="date" required', dayKey(Date.now())) +
        field(
          "Days",
          "days",
          'type="number" min="0" max="36500" required',
          "30",
        ),
      "Calculate",
      (d) => result("Due date", [["Due", plus(d.date, +d.days, "Daily")]]),
    );
  if (kind === "tally") {
    const denominations = [
      5000, 1000, 500, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25, 0.1, 0.05, 0.01,
    ];
    form(
      "Cash count",
      denominations
        .map((v, i) =>
          field(
            (db.profile?.currency || "PKR") + " " + v,
            "n" + i,
            'type="number" min="0" max="999999"',
            "0",
          ),
        )
        .join(""),
      "Count",
      (d) => {
        const total = denominations.reduce(
          (n, x, i) => n + decimal(x) * Number(d["n" + i]),
          0,
        );
        check(total <= 99999999999, "Count exceeds the maximum.");
        show(
          "Cash count",
          pair("Total", money(total)) +
            go("desk:new:close::" + total, "Close shift with this count") +
            go("desk:new:reconcile::" + total, "Reconcile cash"),
        );
      },
    );
    return;
  }
  const options = choices([
    ...Object.keys(units),
    "PKR",
    "USD",
    "AED",
    "SAR",
    "EUR",
    "GBP",
  ]);
  form(
    "Currency & units",
    number("Quantity", "value") +
      choose("From", "from", options, "kg") +
      choose("To", "to", options, "g") +
      number("Exchange rate for currency only", "exchange", "1"),
    "Convert",
    (d) => {
      const a = units[d.from],
        b = units[d.to],
        qty = Number(d.value),
        fx = Number(d.exchange);
      check(
        Number.isFinite(qty) &&
          qty >= 0 &&
          qty <= 1e12 &&
          fx > 0 &&
          Number.isFinite(fx),
        "Check quantity and rate.",
      );
      check(a?.[0] === b?.[0], "Choose units of the same kind.");
      const n = qty * (a ? a[1] / b[1] : d.from === d.to ? 1 : fx);
      check(Number.isFinite(n));
      result("Conversion", [
        [
          "Result",
          n.toLocaleString("en-US", { maximumFractionDigits: a ? 8 : 2 }) +
            " " +
            d.to,
        ],
      ]);
    },
    "Enter your own exchange rate. No live market data is downloaded.",
  );
}
