import { request, preference } from "./session.js";
import { tr } from "./language.js";
import { esc, empty, pair, go, fmt } from "./ui.js";
import { productTitle, extended, quantity } from "./units.js";
import { percent } from "./pricing.js";
import { pendingCount } from "./pending.js";

const titles = {
  stock: "Stock",
  parties: "Accounts",
  staff: "Staff",
  membership: "Staff access",
  business: "Business",
  office: "Tools",
  receipt: "Receipt",
  catalog: "Catalog",
  deliveries: "Deliveries",
  manager: "Manager",
  cashier: "Cashier",
  accountant: "Accountant",
  rider: "Rider / salesperson",
  owner: "Owner",
  active: "Active",
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  members: "Staff access",
  customers: "Customers",
  suppliers: "Suppliers",
  entries: "Transactions",
  invoices: "Bills",
  balances: "Reports",
  products: "Stock",
  payroll: "Payroll",
  statement: "Account statement",
  collections: "Collections",
  wallets: "Wallets",
};
const duties = {
  manager: "Manage stock, parties, sales and cash. Review collections.",
  cashier: "Sell at listed prices and record customer payments.",
  accountant: "Read ledgers, payroll and reports. Export transactions.",
  rider: "See assigned customers and bills. Submit payments for approval.",
};
const label = (key) => tr(titles[key] || key);
const button = (id, text, style = "secondary") =>
  '<button type="button" data-team="' +
  esc(id) +
  '" class="' +
  style +
  '">' +
  esc(tr(text)) +
  "</button>";
const block = (name, body) =>
  '<section class="team-block"><h3 dir="auto">' +
  esc(name) +
  "</h3>" +
  body +
  "</section>";
const line = (name, value) =>
  pair(name, "<bdi>" + esc(value ?? "—") + "</bdi>");
const hint = (text) => '<p class="team-hint">' + esc(tr(text)) + "</p>";
const option = (key, text, selected = false) =>
  '<option value="' +
  esc(key) +
  '" ' +
  (selected ? "selected" : "") +
  ">" +
  esc(text) +
  "</option>";
const select = (key, name, content) =>
  "<label>" +
  esc(tr(name)) +
  '<select name="' +
  key +
  '">' +
  content +
  "</select></label>";
const stamp = (time) =>
  fmt(time, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const pageSize = 20;
function csv(rows) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v ?? "")
                .replace(/^\s*[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n")
  );
}
// Delegated records live only in this dialog. Never put them in the owner's
// snapshot, browser storage, offline drafts, Home statistics or global search.
export function teamDesk(
  { state, db, show, modal, field, error, download, changed },
  start,
) {
  if (!state.user)
    return show(
      tr("Staff access"),
      hint("Sign in to manage access or join a shop.") +
        go("welcome", "Sign in"),
    );
  const user = state.user.id,
    session = new AbortController();
  const safe = () => !state.hidden && preference("hidden." + user) !== "true";
  let alive = true,
    busy = false,
    screen = 0,
    cart = new Map(),
    current,
    notice = "",
    timer;
  const isHere = () =>
    alive && modal.open && !!modal.querySelector(".team-desk");
  const close = () => {
    alive = false;
    clearInterval(timer);
    session.abort();
    cart.clear();
  };
  modal.addEventListener("close", close, { once: true });
  window.addEventListener(
    "storage",
    (e) => {
      if (e.key === "sk.hidden." + user && isHere()) modal.close();
    },
    { signal: session.signal },
  );
  window.addEventListener(
    "offline",
    () => {
      if (isHere() && current?.role !== "owner") modal.close();
    },
    { signal: session.signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && isHere() && current?.role !== "owner")
        modal.close();
    },
    { signal: session.signal },
  );
  function render(title, body, click = () => {}, submit) {
    if (!alive) return;
    screen++;
    show(
      title,
      '<section class="team-desk">' +
        (notice
          ? '<p class="team-notice" role="status">' + esc(tr(notice)) + "</p>"
          : "") +
        body +
        "</section>",
    );
    notice = "";
    const root = modal.querySelector(".team-desk");
    async function run(fn) {
      if (busy || !alive) return;
      busy = true;
      try {
        await fn();
      } catch (e) {
        if (!isHere()) return;
        if ([401, 403, 404, 409].includes(e.status)) {
          cart.clear();
          render(
            tr("Staff access"),
            hint(e.message) + button("refresh", "Refresh"),
            home,
          );
        } else error(e.message);
      } finally {
        busy = false;
      }
    }
    root.onclick = (e) => {
      const key = e.target.closest("[data-team]")?.dataset.team;
      if (key) void run(() => click(key.split(":"), root));
    };
    root.onsubmit = (e) => {
      e.preventDefault();
      if (!submit) return;
      const data = new FormData(e.target);
      void run(() => submit(Object.fromEntries(data), data, e.target));
    };
    return root;
  }
  function form(fields, save, id = "action") {
    return (
      '<form data-kind="' +
      id +
      '">' +
      fields +
      '<button class="primary" type="submit">' +
      esc(tr(save)) +
      "</button></form>"
    );
  }
  function nav(meta) {
    return (
      '<div class="team-row">' +
      (meta.offset ? button("prev", "Previous") : "") +
      (meta.more ? button("next", "Next") : "") +
      "</div>"
    );
  }
  function back() {
    return button("home", "Staff access", "link");
  }
  function locked() {
    return render(
      tr("Staff access"),
      hint("Show balances to continue.") + back(),
      home,
    );
  }
  async function query(endpoint, params) {
    const id = screen;
    const result = await request(
      "v1/" + endpoint + "?" + new URLSearchParams(params),
    );
    if (!isHere() || id !== screen) return;
    return result;
  }
  async function send(ctx, action, data, after) {
    if (ctx.shop === db.id && pendingCount())
      throw Error(tr("Review your pending change first."));
    if (
      !safe() &&
      !["invite", "permissions", "revoke", "accept", "decline"].includes(action)
    )
      return locked();
    if (!confirm(tr("Confirm this change?"))) return;
    const id = crypto.randomUUID(),
      payload = { user, shop: ctx.shop, revision: ctx.revision, action, data };
    const retry = async () => {
      let result;
      try {
        result = await request("v1/commands", payload, 20000, id);
      } catch (e) {
        if (!isHere()) return;
        if (!e.temporary) throw e;
        return render(
          tr("Pending confirmation"),
          hint(
            "Save not confirmed. Check your records before entering this change again.",
          ) +
            button("retry", "Retry now") +
            back(),
          ([key]) => (key === "retry" ? retry() : home()),
        );
      }
      if (result.data?.operation !== id) throw Error(tr("Check this value."));
      if (ctx.shop === db.id) changed();
      if (!isHere()) return;
      cart.clear();
      notice = action === "collect" ? "Pending approval" : "Change confirmed";
      await after();
    };
    await retry();
  }
  async function home(offset = 0) {
    if (typeof offset !== "number") offset = 0;
    current = null;
    cart.clear();
    const res = await query("team", { offset, limit: pageSize });
    if (!res) return;
    const list = res.data;
    render(
      tr("Staff access"),
      block(
        db.name || tr("My business"),
        '<div class="team-row">' +
          button("manage", "Manage access", "primary") +
          button("collections", "Collections") +
          button("history", "Record history") +
          "</div>",
      ) +
        block(
          tr("My staff ID"),
          '<code dir="ltr">' +
            esc(user) +
            "</code>" +
            hint(
              "Share this ID privately with the shop owner. Never share your password or a sign-in code.",
            ) +
            button("copy", "Copy ID", "link"),
        ) +
        '<div class="team-head"><h3>' +
        tr("Shared shops") +
        "</h3>" +
        button("refresh", "Refresh", "link") +
        "</div>" +
        (list
          .map((m, i) =>
            block(
              m.name || tr("Business"),
              line("Role", label(m.role)) +
                hint(duties[m.role]) +
                (m.status === "active"
                  ? button("open:" + i, "Open shop", "primary")
                  : line("Expires", stamp(m.expires)) +
                    '<div class="team-row">' +
                    button("accept:" + i, "Accept", "primary") +
                    button("decline:" + i, "Decline") +
                    "</div>"),
            ),
          )
          .join("") || empty("No invitations or shared shops.")) +
        nav(res.meta),
      async ([key, i], root) => {
        if (key === "copy") {
          await navigator.clipboard.writeText(user);
          root.querySelector('[data-team="copy"]').textContent = tr("Copied");
          return;
        }
        if (key === "manage") return work(db.id, "members");
        if (key === "collections") return work(db.id, "collections");
        if (key === "history") return history();
        if (key === "open") return work(list[i].shop);
        if (["accept", "decline"].includes(key))
          return send(list[i], key, { member: list[i].member }, home);
        return home(
          key === "next"
            ? offset + pageSize
            : key === "prev"
              ? offset - pageSize
              : 0,
        );
      },
    );
  }
  async function history(offset = 0, filters = {}) {
    if (!safe()) return locked();
    const res = await query("history", {
      shop: db.id,
      limit: pageSize,
      offset,
      ...filters,
    });
    if (!res) return;
    render(
      tr("Record history"),
      back() +
        hint(
          "Changes since history was enabled. Private contact fields are masked.",
        ) +
        form(
          field("Search", "q", 'maxlength="96" type="search"', filters.q) +
            select(
              "kind",
              "Record type",
              option("", "—") +
                [
                  "stock",
                  "parties",
                  "entries",
                  "staff",
                  "membership",
                  "collections",
                  "business",
                  "office",
                  "receipt",
                  "catalog",
                ]
                  .map((k) => option(k, label(k), filters.kind === k))
                  .join(""),
            ) +
            field(
              "Record ID",
              "position",
              'maxlength="48" dir="ltr"',
              filters.position,
            ),
          "Search",
          "filter",
        ) +
        (res.data
          .map(
            (r) =>
              '<details class="team-block"><summary>' +
              esc(label(r.action)) +
              " · " +
              esc(label(r.kind)) +
              " <bdi>#" +
              esc(r.position) +
              "</bdi></summary>" +
              line("Revision", r.revision) +
              line("Role", label(r.role)) +
              line("Account", r.actor) +
              line("Date", stamp(r.recorded)) +
              r.diff
                .map((d) =>
                  line(
                    d.field,
                    [d.before, d.after]
                      .map((v) =>
                        v === null
                          ? "—"
                          : typeof v === "object"
                            ? JSON.stringify(v)
                            : String(v),
                      )
                      .join(" → "),
                  ),
                )
                .join("") +
              "</details>",
          )
          .join("") || empty("No recorded activity yet.")) +
        nav(res.meta),
      ([k]) =>
        k === "home"
          ? home()
          : history(offset + (k === "next" ? pageSize : -pageSize), filters),
      (d) =>
        history(
          0,
          Object.fromEntries(Object.entries(d).filter(([, v]) => v.trim())),
        ),
    );
  }
  function grant(ctx, m) {
    if (!ctx.staff.length)
      return render(
        tr("Invite staff"),
        hint("Add a staff profile first.") +
          go("staff-add", "Add staff") +
          back(),
        home,
      );
    const content =
      (m
        ? line("Staff", m.name) + line("Account", m.account)
        : select(
            "staff",
            "Staff",
            ctx.staff.map((p, i) => option(i, p.name)).join(""),
          ) +
          field(
            "Staff ID",
            "account",
            'required dir="ltr" autocomplete="off" maxlength="36"',
          )) +
      select(
        "role",
        "Role",
        Object.keys(duties)
          .map((r) =>
            option(r, label(r), m?.role === r || (!m && r === "cashier")),
          )
          .join(""),
      ) +
      '<p class="team-hint" id="team-policy"></p><fieldset class="team-assign"><legend>' +
      tr("Assigned customers") +
      "</legend>" +
      (ctx.customers
        .map(
          ({ name, id: i }) =>
            '<label><input type="checkbox" name="assignment" value="' +
            i +
            '" ' +
            (m?.assignments.includes(i) ? "checked" : "") +
            "><bdi>" +
            esc(name) +
            "</bdi></label>",
        )
        .join("") || empty("No customers yet")) +
      "</fieldset>";
    const root = render(
      tr(m ? "Edit permissions" : "Invite staff"),
      back() +
        hint(
          "Verify the staff ID in person. New roles require acceptance within seven days.",
        ) +
        form(content, m ? "Save changes" : "Invite staff") +
        (m ? button("revoke", "Revoke access", "team-danger") : ""),
      ([k]) =>
        k === "revoke"
          ? send(ctx, "revoke", { member: m.id }, () => work(db.id, "members"))
          : home(),
      (d, raw) =>
        send(
          ctx,
          m ? "permissions" : "invite",
          {
            ...(m
              ? { member: m.id }
              : { staff: Number(d.staff), account: d.account.trim() }),
            role: d.role,
            assignments:
              d.role === "rider" ? raw.getAll("assignment").map(Number) : [],
          },
          () => work(db.id, "members"),
        ),
    );
    const role = root.querySelector('[name="role"]');
    role.onchange = () => {
      root.querySelector(".team-assign").hidden = role.value !== "rider";
      root.querySelector("#team-policy").textContent = tr(duties[role.value]);
    };
    role.onchange();
  }
  function money(ctx, n) {
    return n == null ? "—" : ctx.currency + " " + (n / 100).toFixed(2);
  }
  const amt = (label = "Amount", name = "amount", value = "") =>
    field(label, name, 'required inputmode="decimal" maxlength="12"', value);
  function edit(ctx, action, item) {
    const cancel = () => work(ctx.shop, ctx.view);
    const supplier = ctx.view === "suppliers";
    let fields = "";
    if (item) fields += line("Name", item.name);
    if (action === "party")
      fields +=
        field("Name", "name", 'required maxlength="48"', item?.name) +
        field("Phone", "phone", 'type="tel" maxlength="20"', item?.phone) +
        field("Address", "address", 'maxlength="160"', item?.address);
    else if (action === "stock") {
      if (!item)
        fields +=
          field("Product name", "name", 'required maxlength="48"') +
          field("Selling unit or custom unit", "unit", 'maxlength="24"') +
          field("Size / pack contents", "size", 'maxlength="32"') +
          field("Barcode (optional)", "barcode", 'maxlength="48"');
      fields +=
        amt("Quantity to add", "qty", "1") +
        amt(
          tr("Selling price per unit (Rs)").replace("Rs", ctx.currency),
          "amount",
          item ? (item.price / 100).toFixed(2) : "",
        );
    } else if (action === "in" || action === "out")
      fields += field("Description", "name", 'required maxlength="48"') + amt();
    else
      fields +=
        line("Balance", money(ctx, item.balance)) +
        amt() +
        field("Note (optional)", "note", 'maxlength="80"');
    render(
      label(action),
      button("cancel", "Back", "link") +
        form(
          fields,
          action === "collect" ? "Submit for approval" : "Save changes",
        ),
      cancel,
      (data) => {
        if (action === "party")
          Object.assign(
            data,
            item ? { id: item.id } : { supplier, amount: "0" },
          );
        if (action === "stock" && item) data.id = item.index;
        if (action === "collect") data.party = item.id;
        if (action === "settle" || action === "credit") data.id = item.id;
        return send(ctx, action, data, cancel);
      },
    );
  }
  async function checkout(ctx) {
    if (!cart.size) throw Error(tr("Choose a valid item."));
    const customers = [];
    for (;;) {
      const result = await query("work", {
        shop: ctx.shop,
        view: "customers",
        offset: customers.length,
        limit: 100,
      });
      if (!result) return;
      if (result.meta.revision !== ctx.revision)
        throw Object.assign(Error("Refresh"), { status: 409 });
      customers.push(...result.data);
      if (!result.meta.more) break;
    }
    const cancel = () => work(ctx.shop, "products");
    const list = [...cart.values()];
    const root = render(
      tr("New bill"),
      button("back", "Back", "link") +
        form(
          list
            .map((p) =>
              block(
                productTitle(p),
                line("Price", money(ctx, p.price)) +
                  amt("Quantity", "q" + p.index, p.count || "1") +
                  button("remove:" + p.index, "Remove", "link"),
              ),
            )
            .join("") +
            select(
              "party",
              "Customer",
              option("", "Walk-in customer") +
                customers.map((c) => option(c.id, c.name)).join(""),
            ) +
            '<div id="team-credit" hidden>' +
            amt("Paid now", "paid", "0") +
            '</div><div id="team-total" role="status"></div>',
          "Save bill",
        ),
      ([k, i]) => {
        if (k === "remove") {
          cart.delete(+i);
          if (cart.size) return checkout(ctx);
        }
        return cancel();
      },
      (data) => {
        const fields = {
          cart: Object.fromEntries(
            list.map((p) => [p.index, data["q" + p.index]]),
          ),
        };
        if (data.party !== "") {
          fields.party = Number(data.party);
          fields.paid = data.paid;
        }
        if (ctx.role === "manager") fields.tax = true;
        return send(ctx, "sale", fields, cancel);
      },
    );
    const calc = () => {
      const f = root.querySelector("form").elements;
      root.querySelector("#team-credit").hidden = f.party.value === "";
      let total = 0;
      try {
        for (const p of list) {
          p.count = f["q" + p.index].value;
          const q = quantity(p.count, p.unit);
          if (q > p.qty)
            throw Error("Check the available stock for each item.");
          const price = extended(q, p.price);
          total += price + percent(price, p.tax || 0);
        }
        root.querySelector("#team-total").innerHTML = line(
          "Bill total",
          money(ctx, total),
        );
      } catch (e) {
        root.querySelector("#team-total").textContent = tr(e.message);
      }
    };
    root.oninput = calc;
    calc();
  }
  async function work(shop, view = "", offset = 0, q = "", party) {
    if (view !== "members" && !safe()) return locked();
    const result = await query("work", {
      shop,
      limit: pageSize,
      offset,
      q,
      ...(view ? { view } : {}),
      ...(party != null ? { party } : {}),
    });
    if (!result) return;
    const { data, meta: c } = result;
    if (current?.shop !== c.shop || current?.revision !== c.revision)
      cart.clear();
    current = c;
    view = c.view;
    const cash = (n) => money(c, n);
    const manager = c.role === "manager",
      rider = c.role === "rider",
      accountant = c.role === "accountant";
    const head =
      back() +
      line("Role", label(c.role)) +
      '<div class="team-tabs">' +
      c.views
        .filter((k) => k !== "statement")
        .map((k) =>
          button("view:" + k, label(k), k === view ? "primary" : "secondary"),
        )
        .join("") +
      "</div>";
    let bar = "";
    if (view === "members") bar = button("invite", "Invite staff", "primary");
    if (view === "products" && !accountant)
      bar =
        button("checkout", tr("New bill") + " (" + cart.size + ")", "primary") +
        (manager ? button("stock", "Add stock") : "");
    if (manager && ["customers", "suppliers"].includes(view))
      bar = button(
        "party",
        view === "customers" ? "Add customer" : "Add supplier",
        "primary",
      );
    if (manager && view === "entries")
      bar = button("in", "Cash in") + button("out", "Cash out");
    if (accountant && view === "entries")
      bar =
        button("export", "Download transactions (CSV)") +
        button("xlsx", "Download transactions (XLSX)");
    const details = data
      .map((v, i) => {
        let body = "",
          name = v.name || label(view);
        if (view === "members")
          body =
            line("Role", label(v.role)) +
            line("Status", label(v.status)) +
            (v.status === "pending" ? line("Expires", stamp(v.expires)) : "") +
            button("grant:" + i, "Edit permissions");
        if (view === "products") {
          name = productTitle(v);
          body =
            line("Quantity", v.qty) +
            line("Price", cash(v.price)) +
            (v.cost != null ? line("Unit cost", cash(v.cost)) : "") +
            (v.qty && !accountant
              ? button(
                  "cart:" + i,
                  cart.has(v.index) ? "Remove" : "Add to bill",
                )
              : "") +
            (manager ? button("stock:" + i, "Restock", "link") : "");
        }
        if (["customers", "suppliers"].includes(view)) {
          body =
            line("Balance", cash(v.balance)) +
            (v.phone ? line("Phone", v.phone) : "") +
            (v.address ? line("Address", v.address) : "") +
            (v.due ? line("Due date", v.due) : "") +
            (v.balance && !accountant
              ? button(
                  (rider ? "collect:" : "settle:") + i,
                  rider ? "Submit for approval" : "Record payment",
                )
              : "") +
            (manager
              ? button("party:" + i, "Edit", "link") +
                button("credit:" + i, "Credit", "link")
              : "") +
            (accountant ? button("statement:" + i, "Account statement") : "");
        }
        if (view === "deliveries")
          body =
            line("Order number", v.reference) +
            line("Address", v.address) +
            line("Date", v.date) +
            line("Status", tr(v.status)) +
            (v.tracking ? line("Tracking number", v.tracking) : "");
        if (view === "collections") {
          body =
            line("Status", label(v.status)) +
            line("Amount", cash(v.amount)) +
            line("Date", stamp(v.submitted)) +
            line("Staff", v.worker) +
            (v.note ? line("Note", v.note) : "") +
            (v.status === "pending" && !rider
              ? button("approve:" + i, "Approve", "primary") +
                button("reject:" + i, "Reject")
              : "");
        }
        if (["entries", "invoices", "statement"].includes(view)) {
          body =
            line("Date", stamp(v.time)) +
            (v.bill
              ? line("Bill", v.bill) + line("Total", cash(v.total))
              : "") +
            (rider
              ? ""
              : line("Entry", v.note) +
                line("Cash", cash(v.cash)) +
                line("Khata change", cash(v.delta)) +
                (v.funds ? line("Digital", cash(v.funds)) : "")) +
            (v.items || [])
              .map((item) => line("Product", item.name + " × " + item.qty))
              .join("");
        }
        if (view === "balances")
          body = [
            ["Cash", v.cash],
            ["To receive", v.receivable],
            ["To pay", v.payable],
            ["Revenue", v.revenue],
            ["Gross profit", v.grossProfit],
            ["Retail stock value", v.stockRetail],
          ]
            .map(([k, n]) => line(k, cash(n)))
            .join("");
        if (view === "wallets") body = line("Balance", cash(v.balance));
        if (view === "payroll")
          body =
            line("Month", v.month) +
            line("Base pay", cash(v.base)) +
            line("Paid", cash(v.paid)) +
            line("Net due", cash(v.net));
        return block(name, body);
      })
      .join("");
    const reload = () => work(shop, view, offset, q, party);
    render(
      c.name || label(view),
      head +
        "<h3>" +
        esc(label(view)) +
        '</h3><div class="team-row">' +
        bar +
        "</div>" +
        form(
          field("Search", "q", 'maxlength="96" type="search"', q),
          "Search",
          "filter",
        ) +
        (details || empty("No records found.")) +
        nav(c),
      async ([k, i], root) => {
        const item = data[i];
        if (k === "home") return home();
        if (k === "view") return work(shop, i);
        if (k === "next" || k === "prev")
          return work(
            shop,
            view,
            offset + (k === "next" ? pageSize : -pageSize),
            q,
            party,
          );
        if (k === "invite" || k === "grant") return grant(c, item);
        if (k === "statement") return work(shop, "statement", 0, "", item.id);
        if (k === "approve" || k === "reject")
          return send(c, k, { collection: item.id }, reload);
        if (k === "cart") {
          if (cart.has(item.index)) cart.delete(item.index);
          else cart.set(item.index, item);
          root.querySelector('[data-team="cart:' + i + '"]').textContent = tr(
            cart.has(item.index) ? "Remove" : "Add to bill",
          );
          root.querySelector('[data-team="checkout"]').textContent =
            tr("New bill") + " (" + cart.size + ")";
          return;
        }
        if (k === "checkout") return checkout(c);
        if (k === "export" || k === "xlsx") {
          const format = k === "xlsx" ? "xlsx" : "csv";
          if (
            !safe() ||
            !confirm(
              tr(
                k === "xlsx"
                  ? "Download transactions (XLSX)"
                  : "Download transactions (CSV)",
              ),
            )
          )
            return;
          const excel = k === "xlsx" ? await import("../vendor/xlsx.js") : null;
          const res = await request("v1/team-export", {
            shop,
            revision: c.revision,
            format,
          });
          if (!isHere() || !safe()) return;
          const columns = [
            "Date",
            "Account",
            "Entry",
            "Method",
            "Cash",
            "Khata change",
            "Digital",
          ].map((k, i) => tr(k) + (i > 3 ? " " + c.currency : ""));
          if (excel)
            return download(
              excel.workbook(columns, res.data.rows, document.dir === "rtl"),
              excel.mime,
              "xlsx",
            );
          const rows = res.data.rows.map((row) =>
            row.map((v, i) => (i > 3 ? (v / 100).toFixed(2) : v)),
          );
          return download(csv([columns, ...rows]), "text/csv", "csv");
        }
        return edit(c, k, item);
      },
      (d) => work(shop, view, 0, d.q, party),
    );
  }
  render(tr("Staff access"), '<p role="status">' + tr("Loading…") + "</p>");
  timer = setInterval(async () => {
    if (!isHere()) return close();
    if (!current || current.role === "owner" || busy) return;
    const prior = current;
    try {
      const check = await request(
        "v1/team?limit=1&q=" + encodeURIComponent(prior.shop),
      );
      if (
        current === prior &&
        !check.data.some(
          (m) =>
            m.shop === prior.shop &&
            m.status === "active" &&
            m.role === prior.role &&
            m.changed === prior.changed &&
            m.member === prior.member,
        )
      )
        modal.close();
    } catch {
      if (current === prior) modal.close();
    }
  }, 15000);
  return (start === "history" ? history() : home()).catch((e) => {
    if (isHere())
      render(
        tr("Staff access"),
        hint(e.message) + button("refresh", "Retry now"),
        home,
      );
  });
}
