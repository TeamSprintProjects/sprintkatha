import { extended, quantity } from "./units.js";
export function decimal(s) {
  if (typeof s !== "string" && typeof s !== "number")
    throw Error("Enter an amount.");
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(String(s).trim());
  if (!m)
    throw Error(
      "Enter an amount up to 999,999,999.99 with at most two decimals.",
    );
  return Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0"));
}
export function percent(amount, rate) {
  if (!Number.isInteger(rate) || rate < 0 || rate > 10000)
    throw Error("Percentage must be from 0 to 100.");
  return Number((BigInt(amount) * BigInt(rate) + 5000n) / 10000n);
}
export function discount(subtotal, amount, type) {
  const value = decimal(amount || "0");
  const off = type === "percent" ? percent(subtotal, value) : value;
  if (off > subtotal) throw Error("Discount exceeds the price.");
  return off;
}
export function lineTax(net, rate, included = false) {
  if (!included) return percent(net, rate);
  if (!Number.isInteger(rate) || rate < 0 || rate > 10000)
    throw Error("Check tax rate.");
  const divisor = 10000n + BigInt(rate);
  return Number((BigInt(net) * BigInt(rate) + divisor / 2n) / divisor);
}
export function billPrice(stock, cart, options = {}) {
  const lines = [];
  for (const [key, value] of Object.entries(cart)) {
    const p = stock[key];
    if (!/^(0|[1-9]\d*)$/.test(key) || !p || p.archived)
      throw Error("Choose a valid item.");
    const qty = quantity(value, p.unit);
    if (qty > p.qty) throw Error("Check the available stock for each item.");
    const change = options.lineOptions?.[key] || {};
    const price =
      change.rate != null && change.rate !== ""
        ? decimal(change.rate)
        : options.wholesale && p.wholesale
          ? p.wholesale
          : p.price;
    if (!price) throw Error("Enter a positive selling price.");
    const base = extended(qty, price);
    const off = discount(base, change.discount, change.type);
    const line = { key, name: p.name, qty, price };
    for (const field of [
      "unit",
      "size",
      "batch",
      "sku",
      "brand",
      "category",
      "cost",
    ])
      if (p[field] != null && p[field] !== "") line[field] = p[field];
    if (off) line.discount = off;
    if (options.tax && p.tax) line.taxRate = p.tax;
    lines.push(line);
  }
  const subtotal = lines.reduce(
    (n, l) => n + extended(l.qty, l.price) - (l.discount || 0),
    0,
  );
  if (
    !lines.length ||
    !Number.isSafeInteger(subtotal) ||
    subtotal <= 0 ||
    subtotal > 99999999999
  )
    throw Error("Select items for a bill of up to 999,999,999.99.");
  const redeemed = decimal(options.redeem || 0);
  if (redeemed % 100) throw Error("Redeem whole points only.");
  const off =
    discount(subtotal, options.discount, options.discountType) + redeemed;
  if (off >= subtotal)
    throw Error("The bill must be positive after discounts and rewards.");
  let remaining = off,
    base = subtotal,
    total = 0;
  for (const line of lines) {
    const net = extended(line.qty, line.price) - (line.discount || 0);
    // Allocate the order discount once in minor units, including the remainder.
    const share = base
      ? Number((BigInt(remaining) * BigInt(net)) / BigInt(base))
      : 0;
    remaining -= share;
    base -= net;
    if (share) line.discount = (line.discount || 0) + share;
    if (line.taxRate) {
      if (options.taxIncluded === true) line.taxIncluded = true;
      line.tax = lineTax(net - share, line.taxRate, line.taxIncluded);
    }
    total += lineTotal(line);
  }
  if (!total || total > 99999999999)
    throw Error("Check the final bill amount.");
  return { lines, total };
}
export const lineTotal = (line) =>
  extended(line.qty, line.price) -
  (line.discount || 0) +
  (line.taxIncluded ? 0 : line.tax || 0);
