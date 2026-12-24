import { catalog } from "./catalog-data.js";
// Editable presets. A package name is not a conversion factor.
const groups = {
  "Retail shop": [
    "Piece Pack Box Bottle Carton Dozen Pair",
    "Small|Medium|Large|6 pcs|12 pcs|250 ml|500 ml|1 L",
  ],
  "Grocery store": [
    "kg g Litre ml Bag Sack Packet Bottle Dozen Piece",
    "100 g|250 g|500 g|1 kg|5 kg|10 kg|20 kg|50 kg|500 ml|1 L|5 L",
  ],
  Wholesale: [
    "Carton Case Sack Bag Bundle Dozen kg Litre Piece",
    "6 pcs|12 pcs|24 pcs|48 pcs|10 kg|25 kg|50 kg",
  ],
  Distributor: [
    "Crate Carton Case Bottle Pack Box Piece",
    "6 pcs|12 pcs|24 pcs|48 pcs|250 ml|500 ml|1 L|1.5 L",
  ],
  "Food & dining": [
    "Plate Serving Cup Glass Bottle Box Piece kg Litre",
    "Half|Full|Regular|Large|250 ml|500 ml|1 L",
  ],
  Services: [
    "Job Hour Day Visit Set Piece Metre",
    "Basic|Standard|Premium|30 min|1 hour|Full day",
  ],
  "Online store": [
    "Piece Pair Set Box Pack Roll",
    "XS|S|M|L|XL|XXL|Small|Medium|Large",
  ],
  Freelancer: [
    "Hour Day Project Page Print Piece Pack",
    "A5|A4|A3|4 × 6 in|8 × 10 in|Standard|Premium",
  ],
  Painting: [
    "Gallon Quarter Drum Litre ml Can Tin Bucket Bag kg Piece Roll",
    "250 ml|500 ml|750 ml|900 ml|1 L|3.64 L|4 L|5 L|10 L|14.56 L|16 L|20 L|5 kg|20 kg|25 kg|40 kg|2 in|4 in",
  ],
  "Hardware & construction": [
    "Piece Bag Ton kg Foot Metre Sheet Bundle Box",
    "1 in|2 in|3 in|6 mm|10 mm|12 mm|4 × 8 ft|25 kg|50 kg",
  ],
  Electrical: [
    "Piece Roll Coil Metre Foot Box Pair",
    "1 mm²|1.5 mm²|2.5 mm²|4 mm²|90 m|10 W|20 W|16 A|32 A",
  ],
  Plumbing: [
    "Piece Length Metre Foot Coil Roll Set",
    "½ in|¾ in|1 in|2 in|4 in|20 mm|25 mm|32 mm|10 ft",
  ],
  "Mobile & electronics": [
    "Piece Pair Set Box Pack",
    "32 GB|64 GB|128 GB|256 GB|1 TB|20 W|33 W|5000 mAh|1 m|2 m",
  ],
  "Clothing & tailoring": [
    "Piece Suit Pair Metre Yard Roll Dozen Set",
    "XS|S|M|L|XL|XXL|28|30|32|34|36|38|40|42|4 m",
  ],
  "Beauty & salon": [
    "Bottle Tube Jar Pack Piece ml Litre g Service",
    "30 ml|50 ml|100 ml|200 ml|500 ml|1 L|50 g|100 g",
  ],
  Pharmacy: [
    "Strip Tablet Capsule Vial Bottle Tube Box Packet Piece",
    "5 ml|30 ml|60 ml|100 ml|10 pcs|20 pcs|50 pcs|100 pcs",
  ],
  "Auto parts": [
    "Piece Set Pair Bottle Can Litre Box",
    "500 ml|1 L|3 L|4 L|5 L|10 mm|12 mm|14 in|15 in",
  ],
  "Stationery & printing": [
    "Piece Pack Ream Sheet Page Box Dozen Roll",
    "A5|A4|A3|Legal|70 gsm|80 gsm|100 sheets|500 sheets",
  ],
  Agriculture: [
    "Bag Sack kg g Ton Litre ml Bottle Tray",
    "100 g|500 g|1 kg|5 kg|10 kg|25 kg|50 kg|250 ml|1 L|5 L",
  ],
  "Bakery & dairy": [
    "Piece Loaf Dozen Pack Tray Cup Litre ml kg g",
    "Small|Medium|Large|250 g|500 g|1 kg|250 ml|500 ml|1 L",
  ],
  Other: [
    "Piece Set Box Pack Pair Dozen kg Litre Metre Hour",
    "Small|Medium|Large|6 pcs|12 pcs|1 kg|1 L",
  ],
};
export function presets(category, stock = []) {
  const [measures, sizes] = Object.hasOwn(groups, category)
    ? groups[category]
    : groups.Other;
  const values = (defaults, key) => [
    ...new Set([...defaults, ...stock.map((p) => p[key]).filter(Boolean)]),
  ];
  return {
    units: values(measures.split(" "), "unit"),
    sizes: values(sizes.split("|"), "size"),
  };
}
const aliases = new Map();
export function key(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}
for (const [units] of Object.values(groups))
  for (const unit of units.split(" ")) {
    aliases.set(key(unit), unit);
    aliases.set(key(unit) + "s", unit);
  }
for (const [unit, list] of Object.entries({
  Piece: "pc pcs pce nos each عدد پیس",
  Litre: "l lt ltr ltrs liter liters لیٹر لٹر",
  ml: "milliliter milliliters millilitre millilitres ملیلیٹر",
  Gallon: "gal gals gln گیلن",
  Quarter: "qtr qtrs qrt کوارٹر چوتھائی",
  Drum: "drm ڈرم",
  kg: "kilo kilos kgs kilogram kilograms کلو",
  g: "gm gms gram grams گرام",
  Metre: "m meter meters mtr mtrs میٹر",
  Foot: "feet ft فٹ",
  Yard: "yd yds گز",
  Box: "boxes bx ڈبہ",
  Bag: "bags بوری",
  Dozen: "doz dz درجن",
  Carton: "ctn ctns کارٹن",
  Packet: "pkt pkts پیکٹ",
  Pack: "pk pks",
  Hour: "hr hrs",
  Pair: "pr جوڑی",
  Ton: "tonne tonnes",
  Roll: "رول",
  Bucket: "بالٹی",
  Bottle: "بوتل",
}))
  for (const alias of list.split(" ")) aliases.set(alias, unit);
export function unitName(value) {
  const clean = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  return aliases.get(key(clean).replace(/\.$/, "")) || clean;
}
export function sizeName(value) {
  const text = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const m = text.match(
    /^(\d+(?:\.\d+)?)\s*(l|lt|ltr|litres?|liters?|kg|kgs|g|gm|ml|m|metres?|meters?|ft|mm|cm|in|pcs|gb|tb|w|mah|لیٹر|کلو|گرام)$/i,
  );
  if (!m) return text;
  const u = unitName(m[2]);
  const suffix =
    {
      litre: "L",
      metre: "m",
      foot: "ft",
      piece: "pcs",
      gb: "GB",
      tb: "TB",
      w: "W",
      mah: "mAh",
    }[key(u)] || key(u);
  return String(Number(m[1])) + " " + suffix;
}
export const variant = (p) =>
  JSON.stringify([
    key(p.name),
    key(unitName(p.unit)),
    key(sizeName(p.size)),
    key(p.batch),
  ]);
export const productTitle = (p) =>
  [p.name, [p.size, p.unit].filter(Boolean).join(" "), p.batch && "#" + p.batch]
    .filter(Boolean)
    .join(" · ");
export const searchable = (p) =>
  [
    productTitle(p),
    p.category,
    p.brand,
    p.sku,
    p.barcode,
    p.serial,
    p.description,
  ].join(" ");
export const lowStock = (p) => p.qty < (p.minimum ?? 5);
export const measured = (unit) =>
  [
    "kg",
    "g",
    "ml",
    "Litre",
    "Foot",
    "Metre",
    "Yard",
    "Ton",
    "Hour",
    "Day",
  ].includes(unitName(unit)) ||
  (!!unit && !aliases.has(key(unit)));
export function thousandths(value) {
  if (
    !["string", "number"].includes(typeof value) ||
    !/^\d{1,9}(?:\.\d{1,3})?$/.test(value)
  )
    throw Error("Enter a quantity with up to 3 decimals.");
  const [whole, fraction = ""] = String(value).split(".");
  return Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
}
export function quantity(value, unit, allowZero = false) {
  const q = thousandths(value);
  if (!q && !allowZero) throw Error("Quantity must be positive.");
  if (q % 1000 && !measured(unit))
    throw Error("Enter whole packages or choose a measured unit.");
  return q / 1000;
}
export function moveQuantity(current, delta, subtract = false) {
  const result =
    thousandths(current) + (subtract ? -1 : 1) * thousandths(delta);
  if (result < 0 || result > 999999999000)
    throw Error("Check the available stock and quantity.");
  return result / 1000;
}
// Multiply before rounding half-up once, to one minor currency unit.
export function extended(qty, price) {
  const total = Number(
    (BigInt(thousandths(qty)) * BigInt(price) + 500n) / 1000n,
  );
  if (!Number.isSafeInteger(total)) throw Error("Stock value is too large.");
  return total;
}
export function conflicts(item, data) {
  return ["unit", "size", "batch"].some(
    (k) => data[k] && item[k] && key(data[k]) !== key(item[k]),
  );
}
export function matchingStock(stock, data) {
  const code = data.barcode;
  if (code) {
    const i = stock.findIndex((p) => p.barcode === code);
    if (i >= 0) return i;
    const alias = /^\d{12}$/.test(code)
      ? "0" + code
      : /^0\d{12}$/.test(code)
        ? code.slice(1)
        : "";
    if (alias) {
      const j = stock.findIndex((p) => p.barcode === alias);
      if (j >= 0) return j;
    }
  }
  if (code) {
    const j = stock.findIndex((p) => p.sku && key(p.sku) === key(code));
    if (j >= 0) return j;
  }
  if (!data.name) return -1;
  const id = variant(data);
  return stock.findIndex((p) => (!code || !p.barcode) && variant(p) === id);
}

// Normalise recognized pack labels only in a unit position. Formats such as
// "2 x 4L drum" keep count and capacity separate.
const names = new Set([
  ...Object.values(catalog).flat().map(key),
  "water bottle",
  "paint bucket",
]);
const extraSizes = new Map(
  Object.values(groups)
    .flatMap(([, sizes]) => sizes.split("|"))
    .filter((v) => !/^\d+$/.test(v) && !/^([sml])$/i.test(v))
    .map((v) => [key(v), v]),
);
const dimension =
  /^(\d+(?:\.\d+)?)(ml|litres?|liters?|ltrs?|l|kgs?|g|gm|ft|mm|cm|m|in|gb|tb|w|mah|لیٹر|کلو|گرام)$/i;
export function unpack(text, stock = []) {
  const known = new Map(
    stock.filter((p) => p.unit).map((p) => [key(p.unit), p.unit]),
  );
  const sizes = new Map(
    stock.filter((p) => p.size).map((p) => [key(p.size), p.size]),
  );
  const words = text.trim().split(/\s+/);
  let unit = "",
    size = "";
  for (let pass = 0; pass < 2 && words.length > 1; pass++) {
    if (
      names.has(key(words.join(" "))) ||
      stock.some((p) => key(p.name) === key(words.join(" ")))
    )
      break;
    const token = words.at(-1),
      prev = words.at(-2);
    const dim =
      token.match(dimension) ||
      (words.length > 2 && (prev + token).match(dimension));
    if (
      !size &&
      /^(s|m|l|xl|xs|xxl)$/i.test(token) &&
      !dim &&
      /\b(?:shirts?|pants?|trousers?|suits?|dresses|dress|tees?|shoes?|hoodies?|jackets?|kurtas?|clothing|shoes?|gloves?|jeans|uniforms?)\b/i.test(
        text,
      )
    ) {
      size = token.toUpperCase();
      words.pop();
      continue;
    }
    if (!size) {
      let consumed = false;
      for (let n = Math.min(5, words.length - 1); n > 0; n--) {
        const tail = key(words.slice(-n).join(" "));
        const v = sizes.get(tail) || extraSizes.get(tail);
        if (!v || /^\d+$/.test(v) || known.has(tail)) continue;
        size = v;
        words.splice(-n);
        consumed = true;
        break;
      }
      if (consumed) continue;
    }
    if (!size && dim) {
      size = sizeName(dim[0]);
      words.pop();
      if (!token.match(dimension)) words.pop();
      continue;
    }
    let matched = false;
    for (let count = Math.min(5, words.length - 1); count; count--) {
      const tail = key(words.slice(-count).join(" "));
      const label = known.get(tail) || aliases.get(tail.replace(/\.$/, ""));
      if (!size && sizes.has(tail) && !/^\d+$/.test(tail) && !known.has(tail))
        size = sizes.get(tail);
      else if (!unit && label) {
        unit = label;
      } else if (!size && /^(xs|s|m|l|xl|xxl|small|medium|large)$/i.test(tail))
        size = sizes.get(tail) || tail.toUpperCase();
      else continue;
      words.splice(-count);
      matched = true;
      break;
    }
    if (!matched) break;
  }
  return {
    name: words.join(" "),
    ...(unit ? { unit } : {}),
    ...(size ? { size } : {}),
  };
}
export function readUnit(token, stock = []) {
  return (
    aliases.get(key(token).replace(/\.$/, "")) ||
    stock.find((p) => p.unit && key(p.unit) === key(token))?.unit
  );
}
