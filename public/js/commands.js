import { changeInvoice, restoreInvoices } from "./invoice-model.js";
import {
  officeCommand,
  restoreOffice,
  closedThrough,
  ledgerGuard,
  checkStock,
} from "./office.js";
import {
  activeEntries,
  creditBills,
  installmentSchedule,
  refund,
  transfer,
  walletName,
  walletBalance,
  payTypes,
  statuses,
} from "./books.js";
import {
  extended,
  quantity,
  moveQuantity,
  variant,
  unitName,
  sizeName,
  matchingStock,
  key,
} from "./units.js";
import { billPrice, lineTotal, lineTax } from "./pricing.js";
// Only accept the fields a counter operator can enter. Balances, prices on
// receipts, timestamps and stock movements are calculated here on the server.
import {
  accounts,
  DAY,
  addEntry,
  applyParty,
  dayKey,
  newBusiness,
  sale,
  summary,
  toPaisa,
} from "./ledger.js";

function check(ok, reason = "Check the fields and try again.") {
  if (!ok) throw Error(reason);
}
function text(value, max = 48, required = true) {
  check(
    typeof value === "string" &&
      value.length <= max &&
      (!required || value.trim()) &&
      !/[\x00-\x1f]/.test(value),
  );
  return value.trim();
}
function integer(n, max = 99999999999, min = 0) {
  check(
    Number.isSafeInteger(n) && n >= min && n <= max,
    "Invalid amount, quantity or reference.",
  );
  return n;
}
function date(value) {
  if (!value) return "";
  const v = text(value, 10);
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
    "Enter a valid date.",
  );
  return v;
}
function contact(d) {
  const phone = text(d.phone ?? "", 20, false);
  check(
    !phone ||
      (/^\+?[\d ()-]+$/.test(phone) &&
        /^\d{7,15}$/.test(phone.replace(/\D/g, ""))),
    "Check the phone number, including area code.",
  );
  const address = text(d.address ?? "", 160, false),
    email = text(d.email ?? "", 120, false);
  const cnic = text(d.cnic ?? "", 15, false).replace(/-/g, "");
  check(!cnic || /^\d{13}$/.test(cnic), "CNIC must have 13 digits.");
  check(
    !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    "Check the contact email.",
  );
  return {
    name: text(d.name),
    phone,
    address,
    email,
    cnic: cnic
      ? cnic.slice(0, 5) + "-" + cnic.slice(5, 12) + "-" + cnic.slice(12)
      : "",
  };
}
function partyFields(d, stored = false) {
  const fields = {};
  if (d.secondary != null)
    fields.secondary = contact({ name: "Secondary", phone: d.secondary }).phone;
  for (const k of ["city", "business", "tag"])
    if (d[k] != null) fields[k] = text(d[k], 48, false);
  if (d.limit != null && d.limit !== "")
    fields.limit = stored ? integer(d.limit) : toPaisa(d.limit);
  if (d.earnRate != null) fields.earnRate = integer(Number(d.earnRate), 100);
  if (d.terms != null) fields.terms = integer(Number(d.terms), 365);
  return fields;
}
function staffFields(d, stored = false) {
  const fields = { ...contact(d), role: text(d.role) };
  if (d.payType) {
    check(payTypes.includes(d.payType));
    fields.payType = d.payType;
  }
  for (const k of ["rate", "overtimeRate", "commission"])
    if (d[k] != null) fields[k] = stored ? integer(d[k]) : toPaisa(d[k] || "0");
  check(
    !fields.commission || fields.commission <= 10000,
    "Check commission percentage.",
  );
  if (d.joined != null) fields.joined = date(d.joined);
  if (d.emergency != null)
    fields.emergency = contact({ name: "Emergency", phone: d.emergency }).phone;
  return fields;
}
function hours(v) {
  const n = quantity(v || 0, "Hour", true);
  check(n <= 24, "A day has at most 24 hours.");
  return n;
}
function financialMethod(t, d) {
  if (!d.wallet || !t.cash) return;
  const wallet = walletName(d.wallet);
  if (wallet === "Cash") return;
  Object.assign(t, { wallet, funds: t.cash, cash: 0, method: "Digital" });
}
function orderLines(db, lines, stored = false) {
  check(
    Array.isArray(lines) && lines.length > 0 && lines.length <= 50,
    "Select 1 to 50 products.",
  );
  const out = lines.map((l) => {
    const p = row(db.stock, l.key);
    return {
      key: l.key,
      qty: quantity(l.qty, p.unit),
      cost: stored
        ? integer(l.cost, 99999999999, 1)
        : amount({ amount: l.cost }),
    };
  });
  check(new Set(out.map((l) => l.key)).size === out.length);
  integer(
    out.reduce((n, l) => n + extended(l.qty, l.cost), 0),
    99999999999,
    1,
  );
  return out;
}
function planFields(d) {
  const first = date(d.first);
  check(first, "Select a first payment date.");
  return {
    bill: integer(Number(d.bill), 999999999, 1),
    months: integer(Number(d.months), 120, 1),
    first,
  };
}
function amount(d) {
  const n = toPaisa(d.amount);
  check(n > 0, "Enter an amount greater than zero.");
  return n;
}
function row(items, id) {
  return items[integer(id, items.length - 1)];
}
function profile(d) {
  const currency = text(d.currency ?? "PKR", 3);
  check(
    ["PKR", "USD", "GBP", "AED", "EUR", "SAR"].includes(currency),
    "Unknown currency.",
  );
  const logo = text(d.logo ?? "", 150000, false);
  check(
    !logo || /^data:image\/(jpeg|webp|png);base64,[a-zA-Z0-9+/]+=*$/.test(logo),
    "Choose a smaller logo.",
  );
  return {
    currency,
    logo,
    phone: text(d.phone ?? "", 24, false),
    type: text(d.type ?? "", 48, false),
    address: text(d.address ?? "", 100, false),
  };
}
function barcode(value) {
  const code = text(value ?? "", 48, false);
  check(!code || /^[\w./-]+$/.test(code), "Check your product code.");
  return code;
}
function stockFields(d, stored = false) {
  const money = (value) => (stored ? integer(value) : toPaisa(value));
  const out = {};
  for (const field of ["category", "brand", "batch", "sku", "unit", "size"]) {
    const max =
      field === "unit" ? 24 : field === "size" || field === "batch" ? 32 : 48;
    let val = text(d[field] ?? "", max, false);
    if (field === "unit") val = unitName(val);
    if (field === "size") val = sizeName(val);
    if (val) out[field] = text(val, max);
  }
  for (const field of ["cost", "wholesale", "tax"])
    if (d[field] != null && d[field] !== "") out[field] = money(d[field]);
  if (stored) {
    if (d.description)
      out.description = text(d.description.replaceAll("\n", " "), 500);
    if (d.serial) out.serial = text(d.serial);
    if (d.made) out.made = date(d.made);
    if (d.mrp) out.mrp = integer(d.mrp);
    if (d.archived === true) out.archived = true;
    if (d.file) out.file = imageFile(d.file);
  }
  if (out.tax != null) check(out.tax <= 10000, "Tax cannot exceed 100%.");
  if (d.minimum != null && d.minimum !== "")
    out.minimum = quantity(d.minimum, out.unit, true);
  if (d.expiry) out.expiry = date(d.expiry);
  if (d.supplier != null && d.supplier !== "")
    out.supplier = integer(Number(d.supplier), 999999999);
  return out;
}
function uniqueItem(stock, item, id) {
  if (item.barcode)
    check(
      !stock.some(
        (p, i) =>
          i !== id && matchingStock([p], { barcode: item.barcode }) === 0,
      ),
      "That code belongs to another product.",
    );
  if (item.sku || item.barcode)
    check(
      !stock.some(
        (p, i) =>
          i !== id &&
          ((p.sku && key(p.sku) === key(item.barcode)) ||
            (p.barcode && key(p.barcode) === key(item.sku))),
      ),
      "This SKU or barcode is assigned to another product.",
    );
  if (item.sku)
    check(
      !stock.some((p, i) => i !== id && key(p.sku) === key(item.sku)),
      "Duplicate SKU.",
    );
  check(
    !stock.some((p, i) => i !== id && variant(p) === variant(item)),
    "Open the existing product to restock, or choose another size, unit or batch.",
  );
}
function imageFile(file) {
  const v = text(file, 140000);
  check(
    /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/]+=*$/.test(v),
    "Use a smaller image.",
  );
  return v;
}
function recordStock(db, d) {
  const previous = d.id != null ? row(db.stock, d.id) : null;
  check(!previous?.archived, "Restore the product first.");
  const next = {
    name: previous?.name || text(d.name),
    barcode: barcode(d.barcode ?? previous?.barcode),
    price: amount(d),
    ...stockFields(previous || {}, true),
    ...stockFields(d),
  };
  for (const k of [
    "brand",
    "sku",
    "size",
    "batch",
    "category",
    "unit",
    "expiry",
    "minimum",
    "cost",
    "wholesale",
    "tax",
    "supplier",
  ])
    if (d[k] === "") delete next[k];
  if (next.supplier != null)
    check(row(db.parties, next.supplier).supplier, "Choose a supplier.");
  if (previous)
    for (const k of ["unit", "size", "batch"])
      if (previous[k] && key(next[k]) !== key(previous[k]))
        throw Error(
          "Create a separate stock item to change the unit, size or batch.",
        );
  next.qty = moveQuantity(
    previous?.qty || 0,
    quantity(d.qty, next.unit, !!previous),
  );
  quantity(next.qty, next.unit, true);
  uniqueItem(db.stock, next, d.id);
  if (previous?.moves) next.moves = previous.moves;
  if (previous) db.stock[d.id] = next;
  else db.stock.push(next);
  return previous ? d.id : db.stock.length - 1;
}
export function createShop(d) {
  const shop = newBusiness(text(d.name), text(d.owner), toPaisa(d.amount));
  if (d.profile) shop.profile = profile(d.profile);
  return shop;
}
export function checkTotals(db) {
  checkStock(db);
  const totals = summary(db);
  check(
    !totals.all.some((p) => p.archived && p.balance) &&
      !db.stock.some((p) => p.archived && p.qty),
    "Restore archived records before changing their balances.",
  );
  const retail = db.stock.reduce((n, x) => n + extended(x.qty, x.price), 0);
  const turnover = db.entries.reduce(
    (n, x) => n + Math.abs(x.cash) + Math.abs(x.funds || 0) + Math.abs(x.delta),
    db.opening,
  );
  const costs = db.stock.reduce((n, p) => n + extended(p.qty, p.cost || 0), 0);
  for (const n of [costs, retail, turnover, totals.receivable, totals.payable])
    check(
      Number.isSafeInteger(n) && n <= 900000000000000,
      "This would exceed the supported total.",
    );
  const advances = new Map();
  for (const t of activeEntries(db))
    if (t.adjustment === "Advance")
      advances.set(t.party, (advances.get(t.party) || 0) - t.delta);
  check(
    totals.all.every(
      (p) => p.balance >= 0 || p.balance >= -(advances.get(p.id) || 0),
    ),
    "Check the opening balance and payments.",
  );
}
// Entry numbers are one-based, counting from the oldest record. A reversal
// adds a dated offset, retaining the original cash flow and receipt.
export function reversedNumbers(db) {
  return new Set(db.entries.filter((t) => t.reverses).map((t) => t.reverses));
}
function reverse(db, d) {
  const number = integer(d.number, db.entries.length, 1);
  const original = db.entries[db.entries.length - number];
  check(
    !original.reverses && !reversedNumbers(db).has(number),
    "This entry has already been corrected.",
  );
  check(
    original.office == null && !original.supplierReturn,
    "This entry is linked to another record.",
  );
  check(
    !db.entries.some((t) => t.supplierReturn === number),
    "This purchase has a supplier return.",
  );
  const reason = text(d.reason, 80);
  const live = activeEntries(db);
  check(
    !live.some((r) => r.repeats === number),
    "Reverse the following recurring payment first.",
  );
  if (original.bill)
    check(
      !live.some((r) => r.returnOf === original.bill),
      "Reverse the credit notes for this bill first.",
    );
  if (original.returnOf) {
    check(
      live.find((r) => r.returnOf === original.returnOf) === original,
      "Reverse the latest return on this bill first.",
    );
    const bill = live.find((t) => t.bill === original.returnOf);
    for (const [i, q] of original.quantities.entries()) {
      const p = db.stock[bill.lines[i].key];
      p.qty = moveQuantity(p.qty, q, true);
    }
  }
  for (const l of original.purchase || []) {
    const p = db.stock[l.key];
    p.qty = moveQuantity(p.qty, l.qty, true);
  }
  const { name, party, staff, method, cash, delta } = original;
  if (delta) {
    const p = summary(db).all[party];
    check(
      p.balance >= delta,
      "Reverse the related payment first to avoid a negative balance.",
    );
    if (p.balance === delta) db.parties[party].due = "";
    else if (
      original.priorDue != null &&
      db.parties[party].due === original.nextDue
    )
      db.parties[party].due = original.priorDue;
  }
  for (const line of original.lines || []) {
    const item = row(db.stock, +line.key);
    item.qty = moveQuantity(item.qty, line.qty);
  }
  addEntry(db, {
    name,
    party,
    staff,
    method,
    reverses: number,
    note: "Reversal #" + number,
    ...(original.wallet
      ? {
          wallet: original.wallet,
          funds: -original.funds,
          ...(original.toWallet ? { toWallet: original.toWallet } : {}),
        }
      : {}),
    cash: -cash,
    delta: -delta,
    description: reason,
  });
}
export function change(db, action, d) {
  const previousCount = db.entries.length,
    locked = closedThrough(db);
  const when =
    ["credit", "settle", "in", "out", "balance", "correct"].includes(action) &&
    d.date
      ? date(d.date)
      : null;
  const stamp = when ? Date.parse(when + "T00:00:00+05:00") : Date.now();
  check(stamp <= Date.now(), "Future transactions must be scheduled.");
  if (
    locked &&
    ![
      "share",
      "catalogLink",
      "profile",
      "edit",
      "attachment",
      "invoice",
      "invoiceStyle",
    ].includes(action)
  ) {
    const effective =
      when ||
      d.day ||
      (action === "office" &&
        (d.kind === "loan"
          ? d.values?.start
          : d.kind === "request"
            ? d.values?.from
            : d.kind === "leave"
              ? db.office?.[d.values?.parent]?.from
              : d.values?.date)) ||
      dayKey(stamp);
    check(effective > locked, "This financial period is locked.");

    if (["reverse", "correct"].includes(action))
      check(
        dayKey(db.entries[db.entries.length - d.number]?.time || 0) > locked,
        "This financial period is locked.",
      );
  }
  const partyId =
    action === "sale" || action === "convert"
      ? d.party
      : action === "credit" || action === "settle"
        ? d.id
        : null;
  const priorDue =
    partyId != null ? (row(db.parties, partyId).due ?? "") : null;
  const account = partyId != null ? accounts(db)[partyId] : null;
  const due = () =>
    date(d.due) ||
    (!account?.balance && account?.terms
      ? dayKey(Date.now() + account.terms * DAY)
      : "");
  if (
    ["credit", "settle", "in", "out", "stock-list"].includes(action) &&
    d.reference
  ) {
    const reference = text(d.reference, 32);
    check(
      !activeEntries(db).some(
        (t) =>
          t.reference === reference &&
          (action === "stock-list"
            ? t.purchase && t.party === d.supplier
            : partyId != null
              ? t.party === partyId
              : t.party == null &&
                t.note === (action === "in" ? "Cash in" : "Cash out") &&
                key(t.name) === key(d.name)),
      ),
      "This reference is already recorded. Check transaction history.",
    );
  }
  if (account) check(!account.archived, "Restore this account first.");
  if (action === "credit") ledgerGuard(db, d.id);
  switch (action) {
    case "invoice":
    case "invoiceStyle":
      changeInvoice(db, action, d);
      break;
    case "office": {
      officeCommand(db, d);
      if (d.kind === "product")
        uniqueItem(
          db.stock,
          db.stock[d.values.product],
          Number(d.values.product),
        );
      break;
    }
    case "catalogLink": {
      if (d.hash === "") {
        delete db.catalogLink;
        break;
      }
      check(typeof d.hash === "string" && /^[0-9a-f]{64}$/.test(d.hash));
      check(
        typeof d.phone === "string" && /^[1-9][0-9]{6,14}$/.test(d.phone),
        "Use a country code, e.g. +92 followed by the number.",
      );
      db.catalogLink = {
        hash: d.hash,
        phone: d.phone,
        expires: Date.now() + integer(d.days, 30, 1) * DAY,
      };
      break;
    }
    case "share": {
      const p = row(db.parties, d.id);
      if (!d.hash) {
        delete p.share;
        break;
      }
      check(
        !p.supplier &&
          !p.archived &&
          typeof d.hash === "string" &&
          /^[0-9a-f]{64}$/.test(d.hash),
      );
      p.share = {
        hash: d.hash,
        expires: Date.now() + integer(d.days, 30, 1) * DAY,
      };
      break;
    }
    case "attachment": {
      if (d.kind === "entries") {
        const number = integer(d.id, db.entries.length, 1);
        const files = { ...db.receipts };
        if (d.file) files[number] = imageFile(d.file);
        else delete files[number];
        check(
          JSON.stringify(files).length < 600000,
          "Download or remove an older receipt before adding another.",
        );
        db.receipts = files;
        break;
      }
      check(["parties", "stock", "staff"].includes(d.kind));
      const p = row(db[d.kind], d.id);
      if (d.file) p.file = imageFile(d.file);
      else delete p.file;
      break;
    }
    case "archive": {
      check(
        ["parties", "stock"].includes(d.kind) &&
          typeof d.archived === "boolean",
      );
      const p = row(db[d.kind], d.id);
      if (d.archived && d.kind === "parties")
        check(
          !accounts(db)[d.id].balance,
          "Settle the balance before archiving.",
        );
      if (d.archived && d.kind === "stock")
        check(!p.qty, "Remove or transfer remaining stock before archiving.");
      p.archived = d.archived;
      if (d.archived) delete p.share;
      break;
    }
    case "bulk": {
      check(
        ["party", "stock", "in", "out"].includes(d.kind) &&
          Array.isArray(d.rows) &&
          d.rows.length &&
          d.rows.length <= 100,
        "Import 1 to 100 rows.",
      );
      const stage = structuredClone(db);
      for (const item of d.rows) {
        check(item && item.id == null);
        if (d.kind === "party")
          check(
            !stage.parties.some(
              (p) =>
                p.supplier === item.supplier &&
                (key(p.name) === key(item.name) ||
                  (p.phone &&
                    item.phone &&
                    p.phone.replace(/\D/g, "").slice(-10) ===
                      item.phone.replace(/\D/g, "").slice(-10))),
            ),
            "Duplicate account. Review names and phone numbers.",
          );
        if (["in", "out"].includes(d.kind))
          check(
            item.reference &&
              !stage.entries.some((t) => t.reference === item.reference),
            "A unique reference is required for every imported transaction.",
          );
        change(stage, d.kind, item);
      }
      Object.assign(db, stage);
      break;
    }
    case "correct": {
      const t = row(
        db.entries,
        db.entries.length - integer(d.number, db.entries.length, 1),
      );
      check(
        ["Cash in", "Cash out"].includes(t.note) &&
          !t.repeats &&
          !t.next &&
          t.office == null,
        "Reverse and re-enter this transaction.",
      );
      const stage = structuredClone(db);
      reverse(stage, d);
      change(stage, t.note === "Cash in" ? "in" : "out", {
        name: d.name,
        amount: d.amount,
        date: d.date || dayKey(t.time),
        category: t.category,
        wallet: t.wallet,
        reference: t.reference,
      });
      stage.entries[0].corrects = d.number;
      Object.assign(db, stage);
      break;
    }
    case "balance": {
      const p = row(db.parties, d.id),
        value = amount(d);
      check(
        !p.archived &&
          [
            "Advance",
            "Discount",
            "Write-off",
            "Debit note",
            "Credit note",
          ].includes(d.type),
      );
      const increase = d.type === "Debit note",
        advance = d.type === "Advance";
      if (increase) ledgerGuard(db, d.id);
      if (!advance && !increase)
        check(
          accounts(db)[d.id].balance >= value,
          "Check the outstanding balance.",
        );
      addEntry(db, {
        name: p.name,
        note: d.type,
        adjustment: d.type,
        method: advance ? "Cash" : "Adjustment",
        party: d.id,
        delta: increase ? value : -value,
        cash: advance ? (p.supplier ? -value : value) : 0,
        description: text(d.note, 80),
      });
      if (advance) financialMethod(db.entries[0], d);
      if (accounts(db)[d.id].balance <= 0) p.due = "";
      break;
    }
    case "supplierReturn": {
      const n = integer(d.number, db.entries.length, 1),
        t = db.entries[db.entries.length - n];
      check(t.purchase && activeEntries(db).includes(t), "Select a purchase.");
      const line = row(t.purchase, d.index),
        p = row(db.stock, line.key),
        qty = quantity(d.qty, p.unit);
      let left = line.qty;
      for (const r of db.entries)
        if (r.supplierReturn === n && r.index === d.index)
          left = moveQuantity(left, r.qty, true);
      const value =
        extended(left, line.cost) -
        extended(moveQuantity(left, qty, true), line.cost);
      check(value > 0);
      const credit = Math.min(
        value,
        Math.max(0, accounts(db)[t.party].balance),
      );
      const description = text(d.reason, 80);
      p.qty = moveQuantity(p.qty, qty, true);
      addEntry(db, {
        supplierReturn: n,
        index: d.index,
        qty,
        name: t.name,
        party: t.party,
        cash: value - credit,
        delta: -credit,
        method: "Return",
        note: "Supplier return",
        description,
      });
      break;
    }
    case "order": {
      const p = row(db.parties, d.party);
      check(p.supplier && !p.archived);
      const lines = orderLines(db, d.lines);
      (p.orders ??= []).push({ lines, time: Date.now() });
      break;
    }
    case "receive": {
      const p = row(db.parties, d.party);
      const order = row(p.orders || [], d.id);
      check(
        !order.received && p.supplier && !p.archived,
        "Choose an open purchase order.",
      );
      const items = order.lines.map((l) => {
        const { name, unit, size, batch, barcode, price } = db.stock[l.key];
        return {
          name,
          unit,
          size,
          batch,
          barcode,
          qty: l.qty,
          cost: l.cost / 100,
          amount: price / 100,
        };
      });
      change(db, "stock-list", {
        purchase: true,
        supplier: d.party,
        items,
        paid: d.paid,
        due: d.due,
        reference: "PO-" + (d.party + 1) + "-" + (d.id + 1),
      });
      db.parties[d.party].orders[d.id].received = db.entries.length;
      break;
    }
    case "utility": {
      const wallet = walletName(d.wallet);
      const value = amount(d),
        commission = toPaisa(d.commission || 0);
      check(
        commission <= value && wallet !== "Cash",
        "Check the wallet and commission.",
      );
      check(
        (walletBalance(db).get(wallet) || 0) >= value - commission,
        "Insufficient wallet funds.",
      );
      check(value > commission, "Commission must be below face value.");
      check(d.category, "Choose or enter a service.");
      const category = text(d.category);
      addEntry(db, {
        name: text(d.name),
        note: "Utility / load",
        category,
        method: "Utility",
        wallet,
        funds: commission - value,
        cash: value,
        commission,
      });
      break;
    }
    case "transfer":
      addEntry(db, transfer(db, d.from, d.to, amount(d)));
      break;
    case "plan": {
      const plan = planFields(d);
      const selected = creditBills(db, accounts(db), dayKey(Date.now())).find(
        (b) => b.t.bill === plan.bill,
      );
      check(
        selected?.rest && !selected.plan,
        "Choose an outstanding bill without a plan.",
      );
      const list = installmentSchedule(
        selected.t.delta,
        plan.months,
        plan.first,
        selected.t.delta - selected.rest,
        dayKey(Date.now()),
      );
      const p = db.parties[selected.t.party];
      (p.plans ??= []).push(plan);
      const next = list.find((r) => r.status !== "Paid").due;
      if (!p.due || p.due > next) p.due = next;
      break;
    }
    case "return": {
      const bill = integer(d.bill, 999999999, 1);
      const t = activeEntries(db).find((t) => t.bill === bill);
      check(
        t &&
          Array.isArray(d.quantities) &&
          d.quantities.length === t.lines.length,
      );
      const { total, quantities } = refund(db, bill, d.quantities);
      const outstanding =
        creditBills(db, accounts(db), dayKey(Date.now())).find((b) => b.t === t)
          ?.rest || 0;
      const credit = Math.min(total, outstanding);
      const reason = text(d.note, 80);
      for (const [i, q] of quantities.entries()) {
        const p = db.stock[t.lines[i].key];
        p.qty = moveQuantity(p.qty, q);
      }
      addEntry(db, {
        name: t.name,
        note: "Return #" + bill,
        description: reason,
        returnOf: bill,
        quantities,
        party: t.party,
        cash: credit - total,
        delta: -credit,
        method: "Return",
      });
      if (credit && accounts(db)[t.party].balance === 0)
        db.parties[t.party].due = "";
      break;
    }
    case "quote": {
      const p = row(db.parties, d.party);
      check(
        !p.supplier &&
          !p.archived &&
          d.cart &&
          typeof d.cart === "object" &&
          !Array.isArray(d.cart) &&
          Object.keys(d.cart).length <= 250,
        "Choose a customer and items for the quote.",
      );
      check(!Number(d.redeem || 0), "Redeem points on a direct sale only.");
      (p.quotes ??= []).push({
        ...billPrice(db.stock, d.cart, d),
        time: Date.now(),
      });
      break;
    }
    case "convert": {
      const p = row(db.parties, d.party);
      const q = row(p.quotes || [], d.id);
      check(!p.supplier && !q.converted, "This quote is already invoiced.");
      sale(db, null, d.party, toPaisa(d.paid), due(), d, q);
      q.converted = db.entries[0].bill;
      break;
    }
    case "reverse":
      reverse(db, d);
      break;
    case "profile": {
      const next = profile(d.profile);
      check(
        (db.profile?.currency || "PKR") === next.currency ||
          (!db.entries.length &&
            !db.invoiceBook?.documents.length &&
            !db.stock.length &&
            !db.opening &&
            !db.parties.length),
        "Choose the original currency for this business. Existing amounts cannot be converted.",
      );
      db.name = text(d.name);
      db.owner = text(d.owner);
      db.profile = next;
      break;
    }
    case "edit":
      db.name = text(d.name);
      db.owner = text(d.owner);
      break;
    case "party": {
      const info = { ...contact(d), ...partyFields(d) },
        due = date(d.due);
      if (d.id != null) {
        const p = row(db.parties, d.id);
        Object.assign(p, info, { due });
        if (d.limit === "") delete p.limit;
      } else {
        const opening = toPaisa(d.amount);
        check(typeof d.supplier === "boolean");
        db.parties.push({
          ...info,
          created: Date.now(),
          opening,
          supplier: d.supplier,
          due: opening
            ? due || (info.terms ? dayKey(Date.now() + info.terms * DAY) : "")
            : "",
        });
      }
      break;
    }
    case "settle":
    case "credit":
      if (
        action === "credit" &&
        !account.supplier &&
        account.limit != null &&
        amount(d) + account.balance > account.limit &&
        d.override !== true
      )
        throw Error(
          "Credit limit exceeded. Confirm the owner override to proceed.",
        );
      applyParty(
        db,
        d.id,
        amount(d),
        action === "settle",
        text(d.note ?? "", 80, false),
        action === "credit" ? due() : date(d.due),
      );
      if (action === "settle") financialMethod(db.entries[0], d);
      break;
    case "repeat": {
      const t =
        db.entries[db.entries.length - integer(d.number, db.entries.length, 1)];
      const active = activeEntries(db);
      check(
        t.next &&
          active.includes(t) &&
          !active.some((r) => r.repeats === d.number),
        "This recurrence is no longer active.",
      );
      const next = date(d.next);
      check(
        !next || next > t.next,
        "Select a later date for the next recurrence.",
      );
      addEntry(db, {
        name: t.name,
        category: t.category,
        note: t.note,
        method: t.method,
        cash: t.cash,
        ...(t.wallet ? { wallet: t.wallet, funds: t.funds } : {}),
        repeats: d.number,
        ...(next ? { next } : {}),
      });
      break;
    }
    case "in":
    case "out":
      addEntry(db, {
        name: text(d.name),
        note: action === "in" ? "Cash in" : "Cash out",
        cash: action === "in" ? amount(d) : -amount(d),
        category: text(d.category || "Misc"),
        ...(d.next ? { next: date(d.next) } : {}),
        ...(d.reference ? { reference: text(d.reference, 32) } : {}),
        ...(d.documentDate ? { documentDate: date(d.documentDate) } : {}),
      });
      financialMethod(db.entries[0], d);
      break;
    case "stock-list": {
      check(
        Array.isArray(d.items) && d.items.length > 0 && d.items.length <= 50,
        "Choose 1 to 50 products.",
      );
      const stock = db.stock.slice();
      const stage = {
        ...db,
        stock,
        parties: db.parties.map((p) => ({ ...p })),
        entries: db.entries.slice(),
      };
      const purchase = [];
      let total = 0;
      const supplier = d.purchase ? row(stage.parties, d.supplier) : null;
      if (supplier)
        check(supplier.supplier && !supplier.archived, "Select a supplier.");

      for (const item of d.items) {
        const ref = {
          name: text(item.name),
          ...stockFields(item),
          barcode: barcode(item.barcode),
        };
        const id = matchingStock(stock, ref);
        if (id >= 0)
          check(
            variant(stock[id]) === variant(ref),
            "Scanned code and size do not match. Check the item.",
          );
        if (
          id < 0 &&
          stock.some(
            (p) =>
              key(p.name) === key(ref.name) &&
              (!ref.unit || key(ref.unit) === key(p.unit)) &&
              (!ref.size || key(ref.size) === key(p.size)) &&
              (!ref.batch || key(ref.batch) === key(p.batch)),
          )
        )
          throw Error(
            "Choose the matching size and unit for " + ref.name + ".",
          );
        const pos = recordStock(stage, {
          ...item,
          ...(supplier ? { supplier: d.supplier } : {}),
          barcode: ref.barcode || stock[id]?.barcode,
          id: id < 0 ? null : id,
        });
        if (supplier) {
          check(ref.cost > 0, "Check every purchase cost.");
          const qty = quantity(item.qty, stock[pos].unit);
          purchase.push({ key: pos, qty, cost: ref.cost });
          total += extended(qty, ref.cost);
        }
      }
      if (supplier) {
        integer(total, 99999999999, 1);
        const paid = toPaisa(d.paid || 0);
        check(paid <= total, "Payment exceeds purchase cost.");
        if (paid < total) ledgerGuard(stage, d.supplier);
        addEntry(stage, {
          name: supplier.name,
          note: "Purchase received",
          method: !paid ? "Credit" : paid === total ? "Cash" : "Split",
          cash: -paid,
          delta: total - paid,
          party: d.supplier,
          purchase,
          category: "Purchase",
          ...(d.reference ? { reference: text(d.reference, 32) } : {}),
        });
        if (total > paid && d.due) supplier.due = date(d.due);
      }
      checkTotals(stage);
      db.stock = stock;
      db.entries = stage.entries;
      db.parties = stage.parties;
      break;
    }
    case "stock": {
      recordStock(db, d);
      break;
    }
    case "adjust": {
      const p = row(db.stock, d.id);
      const qty = quantity(d.qty, p.unit);
      check(
        [
          "Damaged",
          "Lost",
          "Expired",
          "Returned to supplier",
          "Customer return",
          "Count increase",
          "Count decrease",
        ].includes(d.reason),
      );
      const note = text(d.note, 80);
      const increase = ["Customer return", "Count increase"].includes(d.reason);
      p.qty = moveQuantity(p.qty, qty, !increase);
      (p.moves ??= []).push({
        time: Date.now(),
        reason: d.reason,
        note,
        qty: increase ? qty : -qty,
      });
      break;
    }
    case "sale":
      check(
        d.cart &&
          typeof d.cart === "object" &&
          !Array.isArray(d.cart) &&
          Object.keys(d.cart).length <= 250,
        "Select up to 250 products.",
      );
      if (d.party != null) row(db.parties, d.party);
      sale(
        db,
        d.cart,
        d.party,
        d.paid == null ? null : toPaisa(d.paid),
        due(),
        d,
      );
      break;
    case "staff": {
      const info = staffFields(d);
      if (d.id == null) db.staff.push(info);
      else Object.assign(row(db.staff, d.id), info);
      break;
    }
    case "present-all": {
      const day = date(d.day);
      check(day && day <= dayKey(Date.now()));
      for (const p of db.staff)
        if (!p.joined || p.joined <= day)
          (p.attendance ??= {})[day] ??= "Present";
      break;
    }
    case "attendance": {
      const person = row(db.staff, d.id),
        day = date(d.day);
      check(
        day && day <= dayKey(Date.now()),
        "Choose today or an earlier date.",
      );
      check(statuses.includes(d.status));
      check(
        !person.joined || person.joined <= day,
        "The date precedes the joining date.",
      );
      const worked = hours(d.hours ?? (d.status === "Half day" ? 4 : 8)),
        extra = hours(d.overtime);
      check(worked + extra <= 24, "Check hours and overtime.");
      (person.hours ??= {})[day] = worked;
      (person.overtime ??= {})[day] = extra;
      person.attendance ??= {};
      person.attendance[day] = d.status;
      break;
    }
    case "wages": {
      const person = row(db.staff, d.id);
      addEntry(db, {
        name: person.name,
        staff: d.id,
        note: d.advance ? "Salary advance" : "Staff payment",
        category: "Staff Wages",
        payMonth: payMonth(d.payMonth || dayKey(Date.now()).slice(0, 7)),
        description: text(d.note ?? "", 80, false),
        cash: -amount(d),
      });
      break;
    }
    default:
      throw Error("Unknown action.");
  }
  if (db.entries.length > previousCount) {
    const entry = db.entries[0];
    if (when && action !== "correct") entry.time = stamp;
    if (["credit", "settle"].includes(action) && d.reference)
      entry.reference = text(d.reference, 32);

    if (entry.party != null && accounts(db)[entry.party].balance <= 0)
      delete db.parties[entry.party].promise;
  }
  if (
    db.entries.length > previousCount &&
    ["settle", "return", "reverse", "balance", "office"].includes(action)
  ) {
    const party = db.entries[0].party;
    if (db.parties[party]?.plans?.length) {
      const all = accounts(db);
      const plans = creditBills(db, all, dayKey(Date.now())).filter(
        (b) => b.t.party === party && b.plan && b.rest,
      );
      const next = plans
        .flatMap((b) =>
          b.schedule.filter((r) => r.status !== "Paid").map((r) => r.due),
        )
        .sort()[0];
      if (next && plans.reduce((n, b) => n + b.rest, 0) === all[party].balance)
        db.parties[party].due = next;
    }
  }
  if (partyId != null && priorDue !== (db.parties[partyId].due ?? "")) {
    Object.assign(db.entries[0], {
      priorDue,
      nextDue: db.parties[partyId].due ?? "",
    });
  }
  checkTotals(db);
}

function payMonth(value) {
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(text(value, 7)), "Choose a pay month.");
  return value;
}
// Rebuild a version-1 export from an allowlist. Imports always create a new
// business, never replace a shop or accept owner IDs from the backup.
export function restore(file, name) {
  const source = file?.business;
  check(
    file?.version === 1 &&
      file.currency === (source?.profile?.currency || "PKR") &&
      file.unit === (file.currency === "PKR" ? "paisa" : "minor") &&
      source &&
      !source.demo,
    "Choose a valid Sprint Katha business backup.",
  );
  const db = newBusiness(
    text(name || source.name),
    text(source.owner),
    integer(source.opening),
  );
  if (source.profile) db.profile = profile(source.profile);
  const timestamp = (n) => integer(n, 8640000000000000);
  db.parties = source.parties.map((p) => {
    check(typeof p.supplier === "boolean");
    return {
      ...contact(p),
      ...partyFields(p, true),
      ...(p.archived === true ? { archived: true } : {}),
      ...(p.promise ? { promise: date(p.promise) } : {}),
      ...(p.file ? { file: imageFile(p.file) } : {}),
      supplier: p.supplier,
      opening: integer(p.opening),
      created: timestamp(p.created ?? 0),
      due: date(p.due),
    };
  });
  db.stock = source.stock.map((p) => ({
    name: text(p.name),
    barcode: barcode(p.barcode),
    price: integer(p.price, 99999999999, 1),
    ...stockFields(p, true),
    qty: quantity(p.qty, p.unit, true),
    ...(p.moves
      ? {
          moves: p.moves.map((m) => ({
            time: timestamp(m.time),
            note: text(m.note, 80),
            reason: text(m.reason),
            qty: quantity(Math.abs(m.qty), p.unit) * (m.qty < 0 ? -1 : 1),
          })),
        }
      : {}),
  }));
  const variants = new Set(),
    skus = new Set();
  for (const p of db.stock) {
    check(!variants.has(variant(p)), "Duplicate stock variant.");
    variants.add(variant(p));
    if (p.supplier != null) check(row(db.parties, p.supplier).supplier);
    if (p.sku) {
      check(!skus.has(key(p.sku)), "Duplicate SKU.");
      skus.add(key(p.sku));
    }
  }
  const codes = db.stock
    .map((p) => p.barcode)
    .filter(Boolean)
    .map((v) => (/^0\d{12}$/.test(v) ? v.slice(1) : v));
  check(new Set(codes).size === codes.length, "Duplicate product codes.");
  for (const p of source.staff) {
    db.staff.push({
      ...staffFields(p, true),
      ...(p.file ? { file: imageFile(p.file) } : {}),
      attendance: {},
      hours: {},
      overtime: {},
    });
    for (const [day, status] of Object.entries(p.attendance || {})) {
      check(date(day) && statuses.includes(status));
      const person = db.staff.at(-1);
      person.attendance[day] = status;
      if (p.hours?.[day] != null) person.hours[day] = hours(p.hours[day]);
      if (p.overtime?.[day] != null)
        person.overtime[day] = hours(p.overtime[day]);
      check((person.hours[day] || 0) + (person.overtime[day] || 0) <= 24);
    }
  }
  function readLines(input) {
    check(Array.isArray(input) && input.length > 0 && input.length <= 250);
    const lines = input.map((l) => {
      const key = String(l.key);
      check(/^(0|[1-9]\d*)$/.test(key));
      row(db.stock, +key);
      return {
        key,
        name: text(l.name),
        ...stockFields(l, true),
        qty: quantity(l.qty, l.unit),
        ...(l.discount ? { discount: integer(l.discount) } : {}),
        ...(l.taxRate
          ? {
              taxRate: integer(l.taxRate, 10000),
              tax: integer(l.tax),
              ...(l.taxIncluded === true ? { taxIncluded: true } : {}),
            }
          : {}),
        price: integer(l.price, 99999999999, 1),
      };
    });
    for (const l of lines) {
      const base = extended(l.qty, l.price) - (l.discount || 0);
      check(
        base >= 0 &&
          (l.tax || 0) === lineTax(base, l.taxRate || 0, l.taxIncluded),
        "Invalid discount or tax.",
      );
    }
    const total = lines.reduce((n, l) => n + lineTotal(l), 0);
    check(new Set(lines.map((l) => l.key)).size === lines.length);
    integer(total, 99999999999, 1);
    return { lines, total };
  }
  const bills = new Set(),
    reversed = new Set();
  db.entries = source.entries.map((t) => {
    const v = {
      name: text(t.name),
      note: text(t.note),
      method: text(t.method),
      time: timestamp(t.time),
      description: text(t.description ?? "", 80, false),
      cash: integer(t.cash, 99999999999, -99999999999),
      delta: integer(t.delta, 99999999999, -99999999999),
    };
    if (t.office != null)
      v.office = integer(t.office, (source.office || []).length - 1);
    if (t.corrects != null)
      v.corrects = integer(t.corrects, source.entries.length, 1);
    if (t.tender != null) {
      check(t.bill);
      v.tender = integer(t.tender, 99999999999, v.cash);
    }
    if (t.category) v.category = text(t.category);
    if (t.next || t.repeats) {
      check(
        t.party == null &&
          t.staff == null &&
          !t.bill &&
          !t.reverses &&
          ["Cash in", "Cash out"].includes(t.note) &&
          ["Cash", "Digital"].includes(t.method) &&
          !!t.cash !== !!t.wallet &&
          v.category,
      );
      if (t.next) v.next = date(t.next);
      if (t.repeats) v.repeats = integer(t.repeats, source.entries.length, 1);
    }
    if (t.documentDate) v.documentDate = date(t.documentDate);
    if (t.reference) v.reference = text(t.reference, 32);
    if (t.wallet) {
      v.wallet = walletName(t.wallet);
      v.funds = integer(t.funds, 99999999999, -99999999999);
      check(v.wallet !== "Cash" && v.funds);
      if (t.toWallet) {
        v.toWallet = walletName(t.toWallet);
        check(
          v.toWallet !== "Cash" &&
            v.toWallet !== v.wallet &&
            v.method === "Transfer",
        );
      }
    } else check(!t.funds && !t.toWallet);
    if (v.method === "Utility" && !t.reverses) {
      v.commission = integer(t.commission);
      check(
        v.cash > 0 &&
          v.funds < 0 &&
          v.cash + v.funds === v.commission &&
          !t.bill &&
          t.party == null,
      );
    }
    if (v.method === "Transfer")
      check(
        v.wallet &&
          v.cash === (v.toWallet ? 0 : -v.funds) &&
          t.party == null &&
          t.staff == null &&
          !t.bill,
      );
    if (t.party != null) {
      row(db.parties, t.party);
      v.party = t.party;
    } else check(!v.delta);
    if (t.staff != null) {
      row(db.staff, t.staff);
      v.staff = t.staff;
      check(!v.wallet);
      v.payMonth = payMonth(t.payMonth || dayKey(t.time).slice(0, 7));
      check(
        (t.reverses ? v.cash > 0 : v.cash < 0) &&
          !v.delta &&
          t.party == null &&
          !t.bill,
      );
    }
    if (t.priorDue != null) {
      v.priorDue = date(t.priorDue);
      v.nextDue = date(t.nextDue);
    }
    if (t.reverses != null) {
      v.reverses = integer(t.reverses, source.entries.length, 1);
      check(!t.bill && !reversed.has(v.reverses));
      reversed.add(v.reverses);
    } else if (t.bill != null) {
      check(!bills.has(t.bill) && t.lines.length > 0 && t.lines.length <= 250);
      bills.add(t.bill);
      v.bill = integer(t.bill, 999999999, 1);
      if (t.earnRate) v.earnRate = integer(t.earnRate, 100);
      if (t.redeemed) v.redeemed = integer(t.redeemed, 999999999);
      const { lines, total } = readLines(t.lines);
      v.lines = lines;
      check(
        total === v.cash + (v.funds || 0) + v.delta &&
          (v.funds || 0) >= 0 &&
          total <= 99999999999 &&
          v.cash >= 0 &&
          v.delta >= 0 &&
          !db.parties[v.party]?.supplier,
      );
    } else if (t.purchase) {
      check(
        !v.wallet &&
          db.parties[v.party]?.supplier &&
          v.delta >= 0 &&
          v.cash <= 0 &&
          t.purchase.length > 0 &&
          t.purchase.length <= 50,
      );
      v.purchase = t.purchase.map((l) => ({
        key: l.key,
        qty: quantity(l.qty, row(db.stock, l.key).unit),
        cost: integer(l.cost, 99999999999, 1),
      }));
      check(
        v.purchase.reduce((n, l) => n + extended(l.qty, l.cost), 0) ===
          v.delta - v.cash,
      );
    } else if (t.supplierReturn) {
      v.supplierReturn = integer(t.supplierReturn, source.entries.length, 1);
      v.index = integer(t.index, 49);
      const original = source.entries[source.entries.length - v.supplierReturn];
      check(
        original.purchase &&
          original.party === v.party &&
          v.cash >= 0 &&
          v.delta <= 0 &&
          !v.wallet,
      );
      v.qty = quantity(t.qty, db.stock[original.purchase[v.index].key].unit);
    } else if (t.adjustment) {
      check(
        v.party != null &&
          [
            "Advance",
            "Discount",
            "Write-off",
            "Debit note",
            "Credit note",
          ].includes(t.adjustment),
      );
      check(t.adjustment === "Debit note" ? v.delta > 0 : v.delta < 0);
      check(
        t.adjustment === "Advance"
          ? v.cash + (v.funds || 0) ===
              (db.parties[v.party].supplier ? v.delta : -v.delta)
          : !v.cash && !v.wallet,
      );
      v.adjustment = t.adjustment;
    } else if (t.returnOf) {
      check(!v.wallet && v.delta <= 0 && v.cash <= 0);
      v.returnOf = integer(t.returnOf, 999999999, 1);
      v.quantities = t.quantities.map((q) => quantity(q, "kg", true));
    } else if (v.party != null) {
      check(
        v.delta > 0
          ? !v.cash && !v.wallet
          : v.delta < 0 &&
              v.cash + (v.funds || 0) ===
                (db.parties[v.party].supplier ? v.delta : -v.delta),
      );
    } else check(v.cash || v.wallet);
    return v;
  });
  db.entries.forEach((v, i) => {
    if (v.office != null)
      check(
        [
          "loan",
          "repayment",
          "approve",
          "bank",
          "confirm",
          "collection",
        ].includes(source.office[v.office]?.kind),
      );
    if (v.repeats) {
      const index = db.entries.length - v.repeats,
        prev = db.entries[index];
      check(
        index > i &&
          prev.next &&
          prev.cash === v.cash &&
          prev.wallet === v.wallet &&
          prev.funds === v.funds &&
          (!v.next || v.next > prev.next),
      );
    }
    if (v.supplierReturn) {
      const original = db.entries[db.entries.length - v.supplierReturn],
        line = original.purchase[v.index];
      check(
        db.entries.length - v.supplierReturn > i &&
          !reversed.has(v.supplierReturn),
      );
      let left = line.qty;
      for (const old of db.entries.slice(i + 1))
        if (old.supplierReturn === v.supplierReturn && old.index === v.index)
          left = moveQuantity(left, old.qty, true);
      check(
        extended(left, line.cost) -
          extended(moveQuantity(left, v.qty, true), line.cost) ===
          v.cash - v.delta,
        "Check the returned quantity and amount.",
      );
    }
    if (v.returnOf) {
      const before = { ...db, entries: db.entries.slice(i + 1) };
      const t = before.entries.find((t) => t.bill === v.returnOf);
      check(t && t.party === v.party && t.lines.length === v.quantities.length);
      check(
        refund(before, v.returnOf, v.quantities).total === -v.delta - v.cash,
        "Invalid return amount.",
      );
    }
    if (!v.reverses) return;
    const index = db.entries.length - v.reverses,
      orig = db.entries[index];
    check(
      index > i &&
        !orig.reverses &&
        orig.party === v.party &&
        orig.staff === v.staff &&
        orig.cash === -v.cash &&
        orig.wallet === v.wallet &&
        orig.toWallet === v.toWallet &&
        (orig.funds || 0) === -(v.funds || 0) &&
        orig.delta === -v.delta,
      "Invalid reversal.",
    );
  });
  db.parties.forEach((p, id) => {
    const old = source.parties[id];
    if (old.plans) {
      check(!p.supplier);
      p.plans = old.plans.map((d) => {
        const plan = planFields(d),
          t = db.entries.find((t) => t.bill === plan.bill && t.party === id);
        check(t && t.delta);
        installmentSchedule(t.delta, plan.months, plan.first, 0, "");
        return plan;
      });
      check(new Set(p.plans.map((v) => v.bill)).size === p.plans.length);
    }
    if (old.orders) {
      check(p.supplier);
      p.orders = old.orders.map((order) => {
        const v = {
          lines: orderLines(db, order.lines, true),
          time: timestamp(order.time),
        };
        if (order.received) {
          const t =
            db.entries[
              db.entries.length - integer(order.received, db.entries.length, 1)
            ];
          check(t.purchase && t.party === id);
          v.received = order.received;
        }
        return v;
      });
    }
    if (old.quotes) {
      check(!p.supplier);
      p.quotes = old.quotes.map((q) => {
        const v = { time: timestamp(q.time), ...readLines(q.lines) };
        if (q.converted) {
          check(
            db.entries.some((t) => t.bill === q.converted && t.party === id),
          );
          v.converted = q.converted;
        }
        return v;
      });
    }
  });
  if (source.invoiceBook !== undefined)
    db.invoiceBook = restoreInvoices(source.invoiceBook);
  if (source.office) restoreOffice(db, source.office);
  if (source.receipts) {
    check(
      typeof source.receipts === "object" &&
        !Array.isArray(source.receipts) &&
        JSON.stringify(source.receipts).length < 600000,
    );
    db.receipts = {};
    for (const [number, file] of Object.entries(source.receipts)) {
      check(String(integer(+number, db.entries.length, 1)) === number);
      db.receipts[number] = imageFile(file);
    }
  }
  checkTotals(db);
  return db;
}
