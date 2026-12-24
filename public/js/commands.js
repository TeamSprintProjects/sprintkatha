// Only accept the fields a counter operator can enter. Balances, prices on
// receipts, timestamps and stock movements are calculated here on the server.
import {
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
export function createShop(d) {
  const shop = newBusiness(text(d.name), text(d.owner), toPaisa(d.amount));
  if (d.profile) shop.profile = profile(d.profile);
  return shop;
}
export function checkTotals(db) {
  const totals = summary(db);
  const retail = db.stock.reduce((n, x) => n + x.price * x.qty, 0);
  const turnover = db.entries.reduce(
    (n, x) => n + Math.abs(x.cash) + Math.abs(x.delta),
    db.opening,
  );
  for (const n of [retail, turnover, totals.receivable, totals.payable])
    check(
      Number.isSafeInteger(n) && n <= 900000000000000,
      "This would exceed the supported total.",
    );
  check(
    totals.all.every((p) => p.balance >= 0),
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
  const reason = text(d.reason, 80);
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
    item.qty = integer(item.qty + line.qty, 999999999);
  }
  addEntry(db, {
    name,
    party,
    staff,
    method,
    reverses: number,
    note: "Reversal #" + number,
    cash: -cash,
    delta: -delta,
    description: reason,
  });
}
export function change(db, action, d) {
  const partyId =
    action === "sale"
      ? d.party
      : action === "credit" || action === "settle"
        ? d.id
        : null;
  const priorDue =
    partyId != null ? (row(db.parties, partyId).due ?? "") : null;
  switch (action) {
    case "reverse":
      reverse(db, d);
      break;
    case "profile": {
      const next = profile(d.profile);
      check(
        (db.profile?.currency || "PKR") === next.currency ||
          (!db.entries.length &&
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
      const info = contact(d),
        due = date(d.due);
      if (d.id != null) {
        const p = row(db.parties, d.id);
        Object.assign(p, info, { due });
      } else {
        const opening = toPaisa(d.amount);
        check(typeof d.supplier === "boolean");
        db.parties.push({
          ...info,
          created: Date.now(),
          opening,
          supplier: d.supplier,
          due: opening ? due : "",
        });
      }
      break;
    }
    case "settle":
    case "credit":
      row(db.parties, d.id);
      applyParty(
        db,
        d.id,
        amount(d),
        action === "settle",
        text(d.note ?? "", 80, false),
        date(d.due),
      );
      break;
    case "in":
    case "out":
      addEntry(db, {
        name: text(d.name),
        note: action === "in" ? "Cash in" : "Cash out",
        cash: action === "in" ? amount(d) : -amount(d),
      });
      break;
    case "stock-list": {
      check(
        Array.isArray(d.items) && d.items.length > 0 && d.items.length <= 50,
        "Choose 1 to 50 products.",
      );
      for (const item of d.items) {
        const id = db.stock.findIndex(
          (p) => p.name.toLowerCase() === text(item.name).toLowerCase(),
        );
        change(db, "stock", {
          name: item.name,
          qty: item.qty,
          amount: item.amount,
          id: id < 0 ? null : id,
        });
      }
      break;
    }
    case "stock": {
      const code = barcode(d.barcode ?? db.stock[d.id]?.barcode);
      check(
        !code || !db.stock.some((p, i) => p.barcode === code && i !== d.id),
        "That code belongs to another product.",
      );
      const price = amount(d);
      check(
        ["number", "string"].includes(typeof d.qty) && /^\d{1,5}$/.test(d.qty),
        "Enter a whole quantity.",
      );
      const qty = integer(Number(d.qty), 99999, d.id == null ? 1 : 0);
      if (d.id != null) {
        const item = row(db.stock, d.id);
        item.qty = integer(item.qty + qty, 999999999);
        item.price = price;
        item.barcode = code;
      } else {
        const name = text(d.name);
        check(
          !db.stock.some((p) => p.name.toLowerCase() === name.toLowerCase()),
          "Open this product in Inventory to restock it.",
        );
        db.stock.push({ name, qty, price, barcode: code });
      }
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
        date(d.due),
      );
      break;
    case "staff": {
      const info = { ...contact(d), role: text(d.role) };
      if (d.id == null) db.staff.push(info);
      else Object.assign(row(db.staff, d.id), info);
      break;
    }
    case "attendance": {
      const person = row(db.staff, d.id),
        day = date(d.day);
      check(
        day && day <= dayKey(Date.now()),
        "Choose today or an earlier date.",
      );
      check(["Present", "Absent", "Half day", "Leave"].includes(d.status));
      person.attendance ??= {};
      person.attendance[day] = d.status;
      break;
    }
    case "wages": {
      const person = row(db.staff, d.id);
      addEntry(db, {
        name: person.name,
        staff: d.id,
        note: "Staff payment",
        description: text(d.note ?? "", 80, false),
        cash: -amount(d),
      });
      break;
    }
    default:
      throw Error("Unknown action.");
  }
  if (partyId != null && priorDue !== (db.parties[partyId].due ?? "")) {
    Object.assign(db.entries[0], {
      priorDue,
      nextDue: db.parties[partyId].due ?? "",
    });
  }
  checkTotals(db);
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
    "Choose a Sprint Katha business export (not a demo).",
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
    qty: integer(p.qty, 999999999),
  }));
  const codes = db.stock.map((p) => p.barcode).filter(Boolean);
  check(new Set(codes).size === codes.length, "Duplicate product codes.");
  for (const p of source.staff) {
    db.staff.push({ ...contact(p), role: text(p.role), attendance: {} });
    for (const [day, status] of Object.entries(p.attendance || {})) {
      check(
        date(day) &&
          ["Present", "Absent", "Half day", "Leave"].includes(status),
      );
      db.staff.at(-1).attendance[day] = status;
    }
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
    if (t.party != null) {
      row(db.parties, t.party);
      v.party = t.party;
    } else check(!v.delta);
    if (t.staff != null) {
      row(db.staff, t.staff);
      v.staff = t.staff;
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
      v.lines = t.lines.map((l) => {
        const key = String(l.key);
        check(/^(0|[1-9]\d*)$/.test(key));
        row(db.stock, +key);
        return {
          key,
          name: text(l.name),
          qty: integer(l.qty, 999999999, 1),
          price: integer(l.price, 99999999999, 1),
        };
      });
      const total = v.lines.reduce((n, l) => n + l.qty * l.price, 0);
      check(
        total === v.cash + v.delta &&
          total <= 99999999999 &&
          v.cash >= 0 &&
          v.delta >= 0 &&
          !db.parties[v.party]?.supplier,
      );
    } else if (v.party != null) {
      check(
        v.delta > 0
          ? !v.cash
          : v.delta < 0 &&
              v.cash === (db.parties[v.party].supplier ? v.delta : -v.delta),
      );
    } else check(v.cash);
    return v;
  });
  db.entries.forEach((v, i) => {
    if (!v.reverses) return;
    const index = db.entries.length - v.reverses,
      orig = db.entries[index];
    check(
      index > i &&
        !orig.reverses &&
        orig.party === v.party &&
        orig.staff === v.staff &&
        orig.cash === -v.cash &&
        orig.delta === -v.delta,
      "Invalid reversal.",
    );
  });
  checkTotals(db);
  return db;
}
