import { tr } from "./language.js";
import { btn } from "./ui.js";
const $ = (s) => document.querySelector(s);
let calc;
function calculate(k) {
  let c = calc;
  const result = () => {
    let a = c.first,
      b = +c.n;
    if (c.op === "+") return a + b;
    if (c.op === "−") return a - b;
    if (c.op === "×") return a * b;
    if (c.op === "÷") return b === 0 ? NaN : a / b;
    return b;
  };
  if (k === "AC" || c.n === "Error")
    c = calc = { n: "0", op: "", first: 0, replace: false };
  if (/[0-9.]/.test(k)) {
    if (c.replace) c.n = "0";
    if (!(k === "." && c.n.includes(".")) && c.n.length < 14)
      c.n = c.n === "0" && k !== "." ? k : c.n + k;
    c.replace = false;
  } else if (["+", "−", "÷", "×", "="].includes(k)) {
    let n = c.replace && k !== "=" ? +c.n : result();
    c.first = Number(n.toPrecision(13));
    c.n = Number.isFinite(c.first) ? String(c.first) : "Error";
    c.op = k === "=" || c.n === "Error" ? "" : k;
    c.replace = true;
  } else if (k === "⌫") {
    c.n = c.n.length === 1 ? "0" : c.n.slice(0, -1);
    if (c.n === "-") c.n = "0";
    c.replace = false;
  } else if (k === "±") c.n = String(-Number(c.n));
  else if (k === "%") c.n = String(Number((Number(c.n) / 100).toPrecision(13)));
  $("#output").textContent = c.n;
  $("#equation").textContent = c.op ? c.first + " " + c.op : "";
}
export function calculator(show) {
  show(
    tr("Calculator"),
    '<div class="calcOutput"><small id="equation"></small><div id="output"></div></div><div class="keypad">' +
      [
        "AC",
        "⌫",
        "%",
        "÷",
        "7",
        "8",
        "9",
        "×",
        "4",
        "5",
        "6",
        "−",
        "1",
        "2",
        "3",
        "+",
        "±",
        "0",
        ".",
        "=",
      ]
        .map((k) =>
          btn(
            "key:" + k,
            k,
            k === "=" ? "equal" : isNaN(+k) && k !== "." ? "op" : "",
          ),
        )
        .join("") +
      "</div>",
  );
  calculate("AC");
}

document.addEventListener("click", (e) => {
  const button = e.target.closest(".keypad button");
  if (button) calculate(button.textContent);
});
document.addEventListener("keydown", (e) => {
  if (!$("#modal").open || !$("#output")) return;
  const k =
    { "-": "−", "*": "×", "/": "÷", Enter: "=", Backspace: "⌫", Delete: "AC" }[
      e.key
    ] || e.key;
  if (
    ["+", "−", "÷", "×", "=", "⌫", "AC", "%"].includes(k) ||
    /^[0-9.]$/.test(k)
  ) {
    e.preventDefault();
    calculate(k);
  }
});
