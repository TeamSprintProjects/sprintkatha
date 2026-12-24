import { barcode } from "./barcode.js";
import { go, pair, esc, row, empty } from "./ui.js";
import { dayKey, DAY } from "./ledger.js";
import { decimal } from "./pricing.js";
import {
  activeEntries,
  invoiceTotal,
  points,
  walletBalance,
  wallets,
} from "./books.js";
import { walletField } from "./book-forms.js";
import { productTitle } from "./units.js";
import {
  commands,
  choose,
  choices,
  recordLabel,
  workForm,
  detailRecord,
} from "./work-tools.js";
import {
  events,
  children,
  loanBalance,
  groupBalance,
  analyze,
  alertsFor,
  journal,
  check,
  plus,
} from "./finance.js";
import { forms, latest, profileOf } from "./office.js";
import { calculatorTools } from "./calculations.js";
import { fileTools, attach } from "./files.js";
import { preference, request } from "./session.js";
import { permit } from "./documents.js";
import { seal } from "./encrypted.js";
import { qr } from "./access.js";
import { shareDesk, catalogDesk } from "./sharing.js";
import { privacy } from "./screen-lock.js";

const print = () => go("print", "Print / Save PDF");
const h = (text) => "<h3>" + esc(text) + "</h3>";
const options = (a) => a.map((s) => [s, s]);
export const prefKey = (state, db, key) =>
  [key, state.user?.id || "guest", db.id || state.active].join(".");
function amount(t) {
  return t.bill || t.returnOf
    ? invoiceTotal(t)
    : t.purchase || t.supplierReturn
      ? t.delta - t.cash
      : t.cash || t.funds || t.delta;
}
export function findEntries(db, d) {
  const includes = (s, q) =>
    !q ||
    String(s || "")
      .toLowerCase()
      .includes(q.toLowerCase());
  if (d.minimum && d.maximum)
    check(decimal(d.minimum) <= decimal(d.maximum), "Check the amount range.");
  if (d.from && d.through) check(d.from <= d.through, "Check the date range.");
  return db.entries.filter((t, i) => {
    const day = dayKey(t.time),
      value = Math.abs(amount(t));
    return (
      (!d.from || d.from <= day) &&
      (!d.through || day <= d.through) &&
      (!d.minimum || decimal(d.minimum) <= value) &&
      (!d.maximum || value <= decimal(d.maximum)) &&
      includes(
        [
          db.entries.length - i,
          t.name,
          t.note,
          t.reference,
          t.description,
          t.category,
          t.bill,
          t.wallet,
          ...(t.lines || []).map((l) => l.name),
        ].join(" "),
        d.query,
      ) &&
      includes([t.method, t.wallet].join(" "), d.method) &&
      includes(t.category, d.category) &&
      (!d.type ||
        d.type === "All" ||
        {
          "Cash in": t.cash > 0,
          "Cash out": t.cash < 0,
          Credit: t.delta > 0,
          Settlement: t.delta < 0,
          Bill: t.bill,
          Purchase: t.purchase,
        }[d.type])
    );
  });
}
function report(ctx, d) {
  const { db, money, show } = ctx;
  check(d.from <= d.through, "Check the date range.");
  const prev = plus(d.from, -1, "Daily"),
    start = plus(
      prev,
      (Date.parse(d.from) - Date.parse(d.through)) / DAY,
      "Daily",
    );
  const a = analyze(db, d.from, d.through),
    b = analyze(db, start, prev);
  const showAmount = (n) => (n === null ? "Missing product costs" : money(n));
  const breakdown = (title, items) =>
    items.size
      ? h(title) +
        [...items]
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => pair(k, money(v), true))
          .join("")
      : "";
  show(
    "Period comparison",
    h(d.from + " – " + d.through) +
      "<p>Current / previous period (" +
      esc(start) +
      " – " +
      esc(prev) +
      "). Sales include tax. Profit excludes tax. Reversed bills are excluded.</p>" +
      Object.entries({
        sales: "Net billed sales",
        purchases: "Inventory purchases",
        tax: "Sales tax",
        discount: "Bill discounts",
        income: "Other income",
        cost: "Cost of goods sold",
        expenses: "Expenses",
        profit: "Estimated profit",
        received: "Collections",
        inflow: "Cash in",
        outflow: "Cash out",
      })
        .map(([k, label]) =>
          pair(label, showAmount(a[k]) + " / " + showAmount(b[k])),
        )
        .join("") +
      breakdown("Net cash by date", a.days) +
      breakdown("Expenses", a.categories) +
      breakdown("By customer", a.customers) +
      breakdown("By supplier", a.suppliers) +
      breakdown("Net movement", a.methods) +
      [...a.products]
        .map(([i, p]) =>
          pair(
            productTitle(db.stock[i]) + " × " + p.qty / 1000,
            money(p.sales),
            true,
          ),
        )
        .join("") +
      print(),
  );
}
function newRecord(ctx, kind, id, index) {
  const { db, modal } = ctx;
  const parent = db.office?.[id];
  let seed = { parent: id };
  if ((kind === "close" || kind === "reconcile") && index !== undefined)
    seed.amount = Number(index) / 100;
  if (kind === "close" && !id)
    seed.parent = events(db, "shift").find(
      (r) => !children(db, r, "close").length,
    )?.id;
  if (kind === "payment" || kind === "collection")
    seed.wallet = preference(prefKey(ctx.state, db, "defaults")) || "Cash";
  if (kind === "settlement" && parent) {
    seed = { group: parent.group };
    const part = groupBalance(db, parent.group).suggestions[index];
    if (part)
      Object.assign(seed, {
        from: part.from,
        to: part.to,
        amount: part.amount / 100,
      });
  }
  if (kind === "business") seed = latest(db, kind) || {};
  const subject =
    kind === "contact" ? "party" : kind === "product" ? "product" : null;
  if (subject) {
    const n =
      id ?? choices(db, subject === "party" ? "party" : "stock")[0]?.[0];
    const p = db.stock[n];
    seed =
      subject === "party"
        ? {
            ...profileOf(db, +n),
            promise: db.parties[n]?.promise || "",
            party: n,
          }
        : {
            product: n,
            name: p?.name,
            made: p?.made,
            serial: p?.serial,
            note: p?.description,
            mrp: p?.mrp ? p.mrp / 100 : "",
          };
  }
  workForm(ctx, kind, seed);
  if (subject) {
    const el = modal.querySelector('[name="' + subject + '"]');
    if (el) el.onchange = () => newRecord(ctx, kind, el.value);
  }
}
export async function desk([k, b, c, d], ctx) {
  const {
    state,
    db,
    stats,
    transaction,
    update,
    money,
    show,
    field,
    rupees,
    form,
    modal,
  } = ctx;
  const today = dayKey(Date.now()),
    month = today.slice(0, 8) + "01",
    active = activeEntries(db);
  const display = (content, heading = commands[k]) =>
    show(heading, content || empty("No records found."));
  const view = (r, sub = "", end = "") =>
    row("desk:view:" + r.id, recordLabel(db, r), sub, end);
  const rows = (items) => items.map(transaction).join("");
  const partyRows = (people, action = "party") =>
    people
      .filter((p) => !p.archived)
      .map((p) =>
        row(action + ":" + p.id, p.name, p.due || p.phone, money(p.balance)),
      )
      .join("");
  const key = prefKey(state, db, k);
  const dateField = (name = "date", label = "Date", day = today) =>
    field(label, name, 'type="date" required', day);
  if (["shareCatalog", "stopCatalog"].includes(k)) return catalogDesk(k, ctx);
  if (["shareLedger", "sharedLinks", "revokeLedger"].includes(k))
    return shareDesk(k, b, ctx);
  if (["stockCSV", "ledgerCSV"].includes(k)) await permit(state, db, "csv");
  if (
    [
      "stockCSV",
      "ledgerCSV",
      "customerImport",
      "supplierImport",
      "stockImport",
      "cashImport",
      "statementCSV",
    ].includes(k)
  )
    return fileTools(k, ctx);
  if (["math", "convertUnits", "tally", "dueDate"].includes(k))
    return calculatorTools(k, ctx);
  switch (k) {
    case "barcode":
      return barcode(ctx);
    case "new":
      return newRecord(ctx, b, c, d);
    case "view":
      return detailRecord(ctx, +b);
    case "held":
      return ctx.resume();
    case "photo":
      return attach(b, +c, ctx);
    case "removeImage":
      return update(
        "attachment",
        { kind: b, id: +c, file: "" },
        "Image removed",
      );
    case "archive": {
      const p = db[b][c];
      if (confirm((p.archived ? "Restore " : "Archive ") + p.name + "?"))
        return update(
          "archive",
          { kind: b, id: +c, archived: !p.archived },
          "Saved",
        );
      return;
    }
    case "archived":
      return display(
        ["parties", "stock"]
          .flatMap((kind) =>
            db[kind].map((p, i) =>
              p.archived
                ? row("desk:archive:" + kind + ":" + i, p.name, kind, "Restore")
                : "",
            ),
          )
          .join(""),
      );
    case "adjustment": {
      if (!choices(db, "party").length)
        return display(
          go("customer", "Add customer") + go("supplier", "Add supplier"),
        );
      return form(
        commands[k],
        choose("Account", "id", choices(db, "party"), b) +
          choose(
            "Adjustment",
            "type",
            options([
              "Advance",
              "Discount",
              "Write-off",
              "Debit note",
              "Credit note",
            ]),
          ) +
          rupees() +
          dateField() +
          walletField(db, field) +
          field("Reason", "note", 'required maxlength="80"'),
        "Save entry",
        (v) => update("balance", { ...v, id: +v.id }, "Entry saved"),
        "An advance posts money received from a customer or paid to a supplier. Only advances use the payment account. Debit notes increase the balance owed. Other notes reduce it.",
      );
    }
    case "correct": {
      const t = db.entries[db.entries.length - Number(b)];
      return form(
        "Correct entry #" + b,
        field("Description", "name", 'required maxlength="48"', t.name) +
          rupees("Amount (Rs)", Math.abs(amount(t)) / 100) +
          dateField("date", "Transaction date", dayKey(t.time)) +
          field("Reason", "reason", 'required maxlength="80"'),
        "Reverse and replace",
        (v) => update("correct", { ...v, number: +b }, "Entry corrected"),
        "This keeps the original, records a reversal and posts the corrected entry.",
      );
    }
    case "supplierReturns":
      return display(
        active
          .filter((t) => t.purchase)
          .map((t) =>
            t.purchase
              .map((l, i) =>
                row(
                  "desk:sendBack:" +
                    (db.entries.length - db.entries.indexOf(t)) +
                    ":" +
                    i,
                  productTitle(db.stock[l.key]),
                  t.name +
                    " · " +
                    dayKey(t.time) +
                    " · " +
                    l.qty +
                    " purchased",
                  money(l.cost),
                ),
              )
              .join(""),
          )
          .join(""),
      );
    case "sendBack":
      return form(
        "Return to supplier",
        field("Quantity", "qty", 'required inputmode="decimal"') +
          field("Reason", "reason", 'required maxlength="80"'),
        "Record return",
        (v) =>
          update(
            "supplierReturn",
            { ...v, number: +b, index: +c },
            "Return saved",
          ),
        "Reduces stock and supplier credit. The remainder is recorded as a cash refund.",
      );
    case "choose":
      return display(
        partyRows(stats.customers) || go("customer", "Add customer"),
      );
    case "chooseSupplier":
      return display(
        partyRows(stats.suppliers) || go("supplier", "Add supplier"),
      );
    case "message":
      return display(
        partyRows(
          stats.all.filter((p) => p.balance > 0),
          "remind",
        ),
      );
    case "intake":
      return display(
        go("scan:stock", "Scan purchase invoice") +
          go("stock", "Add product") +
          db.stock
            .map((p, i) =>
              p.archived
                ? ""
                : row(
                    "product:" + i,
                    productTitle(p),
                    p.qty + " " + (p.unit || ""),
                  ),
            )
            .join(""),
      );
    case "catalog":
      return display(
        db.stock
          .filter((p) => !p.archived)
          .map((p) =>
            pair(
              productTitle(p) + " · " + p.qty + " " + (p.unit || ""),
              money(p.price),
              true,
            ),
          )
          .join("") + print(),
      );
    case "loyalty":
      return display(
        stats.customers
          .filter((p) => !p.archived)
          .map((p) =>
            row("party:" + p.id, p.name, "Points", String(points(db, p.id))),
          )
          .join(""),
      );
    case "behavior":
      return display(
        stats.customers
          .filter((p) => !p.archived)
          .map((p) => {
            const tx = active.filter(
              (t) =>
                t.party === p.id && t.delta < 0 && t.cash + (t.funds || 0) > 0,
            );
            return row(
              "party:" + p.id,
              p.name,
              tx.length +
                " payments" +
                (tx.length
                  ? " · last " + dayKey(Math.max(...tx.map((t) => t.time)))
                  : "") +
                (p.due && p.due < today && p.balance > 0 ? " · overdue" : ""),
              money(p.balance),
            );
          })
          .join(""),
      );
    case "history":
      return display(
        go("desk:findEntries", "Filter entries") + rows(db.entries),
      );
    case "apply":
      return display(rows(findEntries(db, db.office[b])), "Search results");
    case "findEntries":
      return form(
        commands[k],
        Object.entries(forms.filter[1])
          .slice(1)
          .map(([name, [label, type]]) =>
            Array.isArray(type)
              ? choose(label, name, options(type))
              : field(label, name, type === "date" ? 'type="date"' : ""),
          )
          .join(""),
        "Search",
        (v) => display(rows(findEntries(db, v)), "Search results"),
        "Leave filters blank to include all.",
        go("desk:new:filter", "Save search"),
      );
    case "documents":
      return display(
        rows(
          db.entries.filter(
            (t) => t.bill || t.purchase || t.returnOf || t.supplierReturn,
          ),
        ),
      );
    case "returns":
      return display(rows(active.filter((t) => t.bill && t.lines)));
    case "periodReport":
      return form(
        commands[k],
        dateField("from", "From", month) + dateField("through", "Through"),
        "Show report",
        (v) => report(ctx, v),
      );
    case "trial": {
      const ledger = journal(db);
      let dr = 0,
        cr = 0;
      const entries = events(db, "chart")
        .map((a) => {
          const amount = ledger.get(String(a.id)) || 0;
          dr += Math.max(amount, 0);
          cr += Math.max(-amount, 0);
          return pair(
            a.code + " · " + a.name,
            money(Math.max(amount, 0)) + " / " + money(Math.max(0, -amount)),
            true,
          );
        })
        .join("");
      return display(
        "<p>Manual journal · Debits / credits</p>" +
          entries +
          pair("Total", money(dr) + " / " + money(cr)) +
          print(),
      );
    }
    case "staffReport":
      return display(
        db.staff
          .map((p, i) =>
            row(
              "staff-view:" + (i + 1),
              p.name,
              Object.keys(p.attendance || {}).filter(
                (day) =>
                  day >= month &&
                  day <= today &&
                  p.attendance[day] === "Present",
              ).length + " days present this month",
              money(
                -active
                  .filter((t) => t.staff === i && dayKey(t.time) >= month)
                  .reduce((a, t) => a + t.cash, 0),
              ),
            ),
          )
          .join(""),
      );
    case "calendar":
      return display(
        (db.office || [])
          .filter(
            (r) =>
              r.date &&
              ["task", "follow", "delivery", "agent", "payment"].includes(
                r.kind,
              ) &&
              !(r.kind === "task" && children(db, r, "done").length),
          )
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((r) =>
            view(r, r.date + " " + (r.clock || "") + " · " + forms[r.kind][0]),
          )
          .join(""),
      );
    case "loanBook":
      return display(
        events(db, "loan")
          .map((r) =>
            view(
              r,
              r.direction + " · " + r.start,
              money(loanBalance(db, r).left),
            ),
          )
          .join(""),
      );
    case "groupBook":
      return display(
        [...new Map(events(db, "expense").map((r) => [r.group, r])).values()]
          .map((r) => {
            const { balances, suggestions } = groupBalance(db, r.group);
            return (
              h(r.group) +
              [...balances]
                .map(([who, n]) => pair(who, money(n, true), true))
                .join("") +
              suggestions
                .map((v, i) =>
                  row(
                    "desk:new:settlement:" + r.id + ":" + i,
                    v.from + " → " + v.to,
                    "Settle group balance",
                    money(v.amount),
                  ),
                )
                .join("")
            );
          })
          .join(""),
      );
    case "overview": {
      const accounts = walletBalance(db),
        funds = [...accounts.values()].reduce((s, v) => s + v, 0);
      const amounts =
        pair("Cash in hand", money(stats.cash)) +
        pair("Bank and wallet balances", money(funds - stats.cash)) +
        pair("To receive", money(stats.receivable)) +
        pair("To pay", money(stats.payable)) +
        pair(
          "Cash and accounts after settlement",
          money(funds + stats.receivable - stats.payable),
        ) +
        pair(
          "Overdue customers",
          money(stats.overdue.reduce((s, p) => s + p.balance, 0)),
        ) +
        pair("Customers", stats.customers.length) +
        pair("Suppliers", stats.suppliers.length);
      const periods = [
        ["Today", today],
        ["Last 7 days", plus(today, -6, "Daily")],
        ["Month to date", month],
        ["Year to date", today.slice(0, 4) + "-01-01"],
      ];
      const year = latest(db, "business")?.year;
      if (year && year <= today) periods.push(["Financial year to date", year]);
      return display(
        amounts +
          periods
            .map(([label, from]) => {
              const a = analyze(db, from, today);
              return (
                h(label) +
                pair("Sales", money(a.sales)) +
                pair("Purchases", money(a.purchases)) +
                pair("Other income", money(a.income)) +
                pair("Expenses", money(a.expenses)) +
                pair(
                  "Estimated profit",
                  a.profit === null ? "Missing costs" : money(a.profit),
                )
              );
            })
            .join("") +
          go("desk:periodReport", "Period comparison") +
          print(),
      );
    }
    case "watch": {
      const selected = preference(prefKey(state, db, "alertsPref")) || "All";
      return display(
        alertsFor(db, stats)
          .filter(
            (a) =>
              selected === "All" ||
              (selected === "Stock" && a[3].startsWith("product:")) ||
              (selected === "Accounts" && a[3].startsWith("party:")) ||
              (selected === "Planner" && a[3].startsWith("desk:")),
          )
          .map(([name, what, date, action]) =>
            row(action, name, what + " " + date),
          )
          .join(""),
      );
    }
    case "alertsPref":
      return form(
        commands[k],
        choose(
          "Show alerts for",
          "mode",
          options(["All", "Stock", "Accounts", "Planner"]),
          preference(key),
        ),
        "Save",
        (v) => {
          preference(key, v.mode);
          return ctx.route("desk:watch");
        },
        "Filter this business’s notification center on this device.",
      );
    case "defaults":
      return form(
        commands[k],
        choose(
          "Default payment account",
          "wallet",
          options([...new Set([...walletBalance(db).keys(), ...wallets])]),
          preference(key),
        ),
        "Save",
        (v) => {
          preference(key, v.wallet);
          modal.close();
        },
        "Cash book and payment defaults on this device.",
      );
    case "forecast": {
      const a = analyze(db, plus(today, -29, "Daily"), today);
      return display(
        "<p>Seven-day estimate at the average pace of the last 30 calendar days. Stock suggestions exclude seasonal effects and lead times.</p>" +
          pair("Projected sales", money(Math.round((a.sales * 7) / 30))) +
          pair(
            "Projected cash balance",
            money(stats.cash + Math.round(((a.inflow - a.outflow) * 7) / 30)),
          ) +
          [...a.products]
            .map(([i, p]) => {
              const item = db.stock[i],
                qty = Math.max(
                  0,
                  Math.ceil(
                    ((p.qty / 1000) * 7) / 30 + (item.minimum || 0) - item.qty,
                  ),
                );
              return qty
                ? row(
                    "product:" + i,
                    productTitle(item),
                    "Suggested reorder",
                    qty + " " + esc(item.unit),
                  )
                : "";
            })
            .join(""),
      );
    }
    case "insight":
      return form(
        "Ask about my books",
        field("Question", "q", 'required maxlength="160"'),
        "Look up",
        (v) => {
          const q = v.q.toLowerCase();
          if (/stock|inventor|expir/.test(q))
            return ctx.route("inventory-report");
          if (/due|owes?|collect|late/.test(q))
            return display(
              partyRows(stats.all.filter((p) => p.balance > 0)),
              "Open balances",
            );
          if (/forecast|predict/.test(q)) return ctx.route("desk:forecast");
          if (/cash|wallet|balance/.test(q)) return ctx.route("desk:overview");
          if (/income|sal[e]|profit|expense|tax|purchase/.test(q))
            return report(ctx, {
              from: /today/.test(q) ? today : month,
              through: today,
            });
          return display(
            rows(findEntries(db, { query: q })),
            "Matching entries",
          );
        },
        "Local keyword lookup for cash, stock, overdue balances, forecast, sales or profit today or this month. Other queries search entries.",
      );
    case "lang":
      return display(
        go("language:en", "English") +
          go("language:ur", "اردو") +
          go("language:ps", "پښتو"),
      );
    case "privacy":
      return privacy(ctx);
    case "privateImport":
      return ctx.importForm(true);
    case "privateExport":
      return form(
        commands[k],
        field(
          "Passphrase",
          "password",
          'type="password" autocomplete="new-password" required minlength="12"',
        ) +
          field(
            "Repeat passphrase",
            "current",
            'type="password" autocomplete="new-password" required minlength="12"',
          ),
        "Encrypt and download",
        async (v) => {
          check(v.password === v.current, "Passphrases differ.");
          check(db.name && db.owner, "Complete business setup first.");
          const currency = db.profile?.currency || "PKR";
          const backup = state.user
            ? await permit(state, db, "json")
            : {
                version: 1,
                currency,
                unit: currency === "PKR" ? "paisa" : "minor",
                business: db,
              };
          const file = await seal(backup, v.password);
          if (!modal.open || !modal.querySelector('[name="current"]')) return;
          ctx.download(JSON.stringify(file), "application/octet-stream", "sk");
          modal.close();
        },
        "Save your passphrase separately. Without it this file cannot be recovered.",
      );
    case "makeQR":
      return form(
        commands[k],
        field(
          "Text or payment link",
          "text",
          'maxlength="500" required',
          latest(db, "business")?.payment || "",
        ),
        "Generate",
        async (v) => {
          display(
            '<canvas class="scan-qr" id="resultQR"></canvas>' +
              pair("Text", esc(v.text)) +
              print(),
          );
          await qr(modal.querySelector("canvas"), v.text);
        },
      );
    case "membership":
      return display(
        "<p>Business tools are available without a subscription. Paid checkout is unavailable.</p>" +
          go("settings", "Settings"),
      );
    case "operator":
      return display(
        "<p>Only the configured platform owner can open the administrative console.</p>" +
          '<a href="#owner" class="primary share">Owner console</a>',
      );
    case "connections": {
      const p = await request("providers", {});
      return display(
        [
          ["Google", p.google],
          ["Phone", p.phone],
          ["Firebase", p.firebase],
        ]
          .map(([name, on]) => pair(name, on ? "Configured" : "Setup required"))
          .join("") + go("devices", "Devices"),
      );
    }
    case "support":
      return form(
        "Prepare support email",
        field("Support email", "email", 'required type="email"') +
          field("Subject", "subject", "required") +
          field("Describe the issue", "issue", 'required maxlength="500"'),
        "Prepare email",
        (d) => {
          location.href =
            "mailto:" +
            encodeURIComponent(d.email) +
            "?subject=" +
            encodeURIComponent(d.subject) +
            "&body=" +
            encodeURIComponent(d.issue);
        },
        "Enter your support contact. Review the draft in your email app before sending. Never include passwords or customer records.",
      );
    default:
      throw Error("Tool unavailable.");
  }
}
