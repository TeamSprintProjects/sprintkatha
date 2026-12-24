import { check } from "./finance.js";
import { go, esc } from "./ui.js";
// EAN-13 encoding. Preserve leading zeros, encode 95 modules plus quiet zones.
const left = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const patterns = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];
const inverse = (bits) =>
  bits
    .split("")
    .map((b) => (b === "1" ? "0" : "1"))
    .join("");
export function ean13(value) {
  check(
    /^\d{12,13}$/.test(value),
    "Enter 12 digits or a complete EAN-13 number.",
  );
  const base = value.slice(0, 12);
  const sum = [...base].reduce((n, x, i) => n + Number(x) * (i % 2 ? 3 : 1), 0);
  const code = base + ((10 - (sum % 10)) % 10);
  check(value.length === 12 || code === value, "Check the final EAN-13 digit.");
  let bits = "101";
  const pattern = patterns[+code[0]];
  for (let i = 1; i <= 6; i++) {
    const digit = left[code[i]];
    bits +=
      pattern[i - 1] === "L" ? digit : [...inverse(digit)].reverse().join("");
  }
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += inverse(left[code[i]]);
  return { code, bits: bits + "101" };
}
export function barcode({ field, form, show, modal }) {
  form(
    "EAN-13 barcode",
    field(
      "12 digits or EAN-13",
      "digits",
      'inputmode="numeric" pattern="[0-9]{12,13}" required',
    ),
    "Generate",
    (d) => {
      const { code, bits } = ean13(d.digits);
      show(
        "Barcode",
        '<figure><canvas id="ean" aria-label="' +
          esc(code) +
          '"></canvas><figcaption>' +
          esc(code) +
          "</figcaption></figure>" +
          go("print", "Print / Save PDF"),
      );
      const canvas = modal.querySelector("#ean");
      canvas.width = 226;
      canvas.height = 110;
      const c = canvas.getContext("2d");
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 226, 110);
      c.fillStyle = "#000";
      [...bits].forEach((v, i) => {
        if (v === "1") c.fillRect((11 + i) * 2, 4, 2, 100);
      });
    },
    "Use your assigned product number. The final check digit is calculated or verified for you.",
  );
}
