import { shipments, warehouses } from "../public/js/office.js";
import { Problem, snapshot, stale, validate } from "./store.js";
import { accounts, toPaisa, dayKey } from "../public/js/ledger.js";
import { invoiceTotal, walletBalance, payroll } from "../public/js/books.js";
import { productTitle } from "../public/js/units.js";

const absent = () => new Problem(404, "Business not found.");
const denied = () =>
  new Problem(403, "Your access does not allow this action.");
const invalid = (message = "Check the selected account and role.") =>
  new Problem(400, message);
const uuid = (v) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    v,
  );
const roles = ["manager", "cashier", "accountant", "rider"];
const charges = ["sale", "settle"];
const manage = [
  "in",
  "out",
  "stock",
  "stock-list",
  "adjust",
  "party",
  "credit",
  "order",
  "receive",
  "approve",
  "reject",
];
const admin = ["invite", "permissions", "revoke"];
export const teamFields = {
  invite: "account staff role assignments",
  permissions: "member role assignments",
  revoke: "member",
  accept: "member",
  decline: "member",
  collect: "party amount note",
  approve: "collection",
  reject: "collection",
};
export const teamReads = ["team", "work", "history"];
const panels = {
  owner: ["members", "collections"],
  manager: [
    "products",
    "customers",
    "suppliers",
    "entries",
    "invoices",
    "collections",
    "balances",
  ],
  cashier: ["products", "customers"],
  rider: ["customers", "deliveries", "invoices", "collections"],
  accountant: [
    "products",
    "customers",
    "suppliers",
    "entries",
    "invoices",
    "balances",
    "payroll",
    "wallets",
    "statement",
  ],
};
export async function principal(sql, user, id) {
  const row = await sql(
    `SELECT s.id,s.name,s.revision,s.owner_id,m.changed,m.id member,m.role,m.staff,m.status,m.assignments,m.expires
 FROM shops s LEFT JOIN shop_members m ON m.shop=s.id AND m.account=? AND m.status IN ('active','pending')
 WHERE s.id=? AND (s.owner_id=? OR m.id IS NOT NULL)`,
    user.id,
    id,
    user.id,
  ).first();
  if (!row) throw absent();
  if (row.owner_id === user.id)
    return { ...row, role: "owner", status: "active", member: null };
  if (row.status === "pending" && row.expires <= Date.now()) throw absent();
  return { ...row, assignments: JSON.parse(row.assignments) };
}
export function permitCommand(p, action, d, legacy) {
  if (legacy && (p.role !== "owner" || Object.hasOwn(teamFields, action)))
    throw absent();
  if (p.role === "owner") {
    if (["collect", "accept", "decline"].includes(action)) throw denied();
    return;
  }
  if (["accept", "decline"].includes(action) && p.member === d.member) return;
  if (p.status !== "active") throw denied();
  if (p.role === "rider" && action === "collect") return;
  if (p.role === "manager" && manage.includes(action)) {
    if (
      action === "party" &&
      Object.keys(d).some(
        (k) =>
          !["name", "phone", "address", "amount", "supplier", "id"].includes(k),
      )
    )
      throw denied();
    if (action === "credit" && d.override) throw denied();
    return;
  }
  if (!["manager", "cashier"].includes(p.role) || !charges.includes(action))
    throw denied();
  // The cashier cannot choose a price, discount, payment account or tax policy.
  // Reject extra fields even if the shared owner command would ignore them.
  if (p.role === "cashier") {
    const allowed =
      action === "sale" ? ["cart", "party", "paid"] : ["id", "amount", "note"];
    if (Object.keys(d).some((k) => !allowed.includes(k))) throw denied();
  }
  if (d.override) throw denied();
}
function verifyAssignments(d, shop) {
  const values = d.assignments ?? [];
  if (
    !roles.includes(d.role) ||
    !Array.isArray(values) ||
    values.length > 500 ||
    values.length !== new Set(values).size ||
    (d.role !== "rider" && values.length) ||
    values.some(
      (i) =>
        !Number.isSafeInteger(i) ||
        !shop.parties[i] ||
        shop.parties[i].supplier ||
        shop.parties[i].archived,
    )
  )
    throw invalid();
  return JSON.stringify(values);
}
// Authorization and records are read at the same revision. Every membership,
// approval and assignment change advances this revision in the write batch.
export async function prepareTeam({
  sql,
  user,
  p,
  shop,
  action,
  data,
  log,
  now,
}) {
  const writes = [];
  const result = (command = null, fields = null) => ({
    writes,
    command,
    fields,
  });
  if (admin.includes(action) || action === "accept" || action === "decline") {
    let prev = null;
    if (action !== "invite") {
      if (!uuid(data.member)) throw invalid();
      prev = await sql(
        "SELECT * FROM shop_members WHERE id=? AND shop=? AND status IN ('pending','active')",
        data.member,
        shop.id,
      ).first();
      if (!prev) throw invalid();
    }
    let next;
    if (action === "invite") {
      const { account, staff, role } = data;
      if (
        !uuid(account) ||
        account === user.id ||
        !Number.isSafeInteger(staff) ||
        !shop.staff[staff] ||
        !(await sql("SELECT id FROM owners WHERE id=?", account).first())
      )
        throw invalid();
      // Legal retries are handled by the operation receipt before this limit.
      const recent = await sql(
        "SELECT count(*) n FROM shop_members WHERE shop=? AND changed>?",
        shop.id,
        now - 900000,
      ).first();
      if (recent.n >= 40)
        throw new Problem(429, "Too many attempts. Try again in 15 minutes.");
      const assignments = verifyAssignments(data, shop);
      next = {
        id: crypto.randomUUID(),
        staff,
        account,
        role,
        status: "pending",
        assignments,
        expires: now + 7 * 86400000,
        changed: now,
      };
      writes.push(
        sql(
          "INSERT INTO shop_members(id,shop,account,staff,role,status,assignments,expires,changed) VALUES(?,?,?,?,?,?,?,?,?)",
          next.id,
          shop.id,
          account,
          staff,
          role,
          next.status,
          assignments,
          next.expires,
          now,
        ),
      );
    } else {
      next = { ...prev, changed: now };
      if (action === "revoke") next.status = "revoked";
      if (action === "permissions") {
        next.assignments = verifyAssignments(data, shop);
        next.role = data.role;
        if (data.role !== prev.role || prev.status === "pending") {
          next.status = "pending";
          next.expires = now + 7 * 86400000;
        }
      }
      if (action === "accept" || action === "decline") {
        if (
          prev.account !== user.id ||
          prev.status !== "pending" ||
          prev.expires <= now
        )
          throw denied();
        next.status = action === "accept" ? "active" : "declined";
      }
      writes.push(
        sql(
          "UPDATE shop_members SET role=?,status=?,assignments=?,expires=?,changed=? WHERE shop=? AND id=?",
          next.role,
          next.status,
          next.assignments,
          next.expires,
          now,
          shop.id,
          prev.id,
        ),
      );
    }
    const audit = (m) =>
      m && {
        staff: m.staff,
        role: m.role,
        status: m.status,
        assignments: m.assignments,
        expires: m.expires,
      };
    log.add("membership", next.id, audit(prev), audit(next));
    return result();
  }
  if (action === "collect") {
    const party = data.party;
    if (!p.assignments.includes(party)) throw denied();
    const customer = accounts(shop)[party],
      note = data.note ?? "";
    if (
      !customer ||
      customer.archived ||
      customer.supplier ||
      typeof note !== "string" ||
      note.length > 80 ||
      /[\x00-\x1f]/.test(note)
    )
      throw invalid();
    const amount = validate(() => toPaisa(data.amount));
    const held = (
      await sql(
        "SELECT COALESCE(SUM(amount),0) amount FROM team_collections WHERE shop=? AND party=? AND status='pending'",
        shop.id,
        party,
      ).first()
    ).amount;
    if (!amount || amount + held > customer.balance)
      throw invalid("This payment exceeds the outstanding balance.");
    const id = crypto.randomUUID();
    writes.push(
      sql(
        "INSERT INTO team_collections(id,shop,member,party,amount,note,status,submitted) VALUES(?,?,?,?,?,?,'pending',?)",
        id,
        shop.id,
        p.member,
        party,
        amount,
        note,
        now,
      ),
    );
    log.add("collections", id, null, {
      member: p.member,
      party,
      amount,
      status: "pending",
    });
    return result();
  }
  if (action === "approve" || action === "reject") {
    if (!uuid(data.collection)) throw invalid();
    const item = await sql(
      "SELECT c.*,m.account AS collector FROM team_collections c JOIN shop_members m ON m.id=c.member AND m.shop=c.shop WHERE c.shop=? AND c.id=? AND c.status='pending'",
      shop.id,
      data.collection,
    ).first();
    if (!item) throw stale();
    if (item.collector === user.id) throw denied();
    if (
      action === "approve" &&
      item.amount > accounts(shop)[item.party].balance
    )
      throw invalid("This payment exceeds the outstanding balance.");
    const ok = action === "approve",
      status = ok ? "approved" : "rejected",
      entry = ok ? shop.entries.length + 1 : null;
    writes.push(
      sql(
        "UPDATE team_collections SET status=?,reviewer=?,reviewed=?,entry=? WHERE shop=? AND id=? AND status='pending'",
        status,
        user.id,
        now,
        entry,
        shop.id,
        item.id,
      ),
    );
    log.add("collections", item.id, { status: item.status }, { status, entry });
    return ok
      ? result("settle", {
          id: item.party,
          amount: (item.amount / 100).toFixed(2),
          note: item.note,
        })
      : result();
  }
  if (p.role === "cashier") {
    if (
      action === "settle" &&
      (!Number.isSafeInteger(data.id) ||
        !shop.parties[data.id] ||
        shop.parties[data.id].supplier)
    )
      throw denied();
    if (action === "sale") return result(action, { ...data, tax: true });
  }
  if (p.role === "manager" && action === "party") {
    const old = shop.parties[data.id];
    if (
      data.id != null &&
      (!Number.isSafeInteger(data.id) || !old || old.archived)
    )
      throw invalid();
    if (!old && validate(() => toPaisa(data.amount || "0")) !== 0)
      throw denied();
    return result(action, {
      ...data,
      amount: "0",
      cnic: old?.cnic || "",
      phone: data.phone ?? old?.phone,
      address: data.address ?? old?.address,
      email: data.email ?? old?.email,
      due: data.due ?? old?.due,
    });
  }
  return result(action, data);
}
export async function teamRead(ctx, name, params, { page, scope, totals }) {
  const { sql, db, user } = ctx;
  const rows = async (q, ...args) => (await sql(q, ...args).run()).results;
  const common = ["offset", "limit", "q"];
  if (name === "team") {
    scope(params, common);
    const available = await rows(
      `SELECT m.id member,m.changed,m.shop,m.status,m.role,m.expires,s.name,s.revision FROM shop_members m JOIN shops s ON m.shop=s.id
    WHERE m.account=? AND (m.status='active' OR (m.status='pending' AND m.expires>?)) ORDER BY m.changed DESC,m.id`,
      user.id,
      Date.now(),
    );
    return page(available, params);
  }
  scope(params, [
    ...common,
    "shop",
    ...(name === "work" ? ["view", "party", "month"] : ["kind", "position"]),
  ]);
  const shop = params.get("shop");
  if (!shop) throw absent();
  const p = await principal(sql, user, shop);
  if (p.status !== "active") throw denied();
  if (name === "history") {
    if (p.role !== "owner") throw denied();
    const filters = ["shop=?"],
      args = [shop];
    for (const k of ["kind", "position"]) {
      if (params.has(k)) {
        filters.push(k + "=?");
        args.push(params.get(k));
      }
    }
    const q = params.get("q") || "";
    const { meta } = page([], params);
    const data = await rows(
      "SELECT revision,kind,position,actor,role,action,recorded,request_id,diff FROM record_history WHERE " +
        filters.join(" AND ") +
        " AND instr(lower(action),lower(?)) ORDER BY revision DESC,kind,position LIMIT ? OFFSET ?",
      ...args,
      q,
      meta.limit + 1,
      meta.offset,
    );
    return {
      data: data
        .slice(0, meta.limit)
        .map((r) => ({ ...r, diff: JSON.parse(r.diff) })),
      meta: {
        limit: meta.limit,
        offset: meta.offset,
        more: data.length > meta.limit,
      },
    };
  }
  const view = params.get("view") || panels[p.role][0];
  if (!panels[p.role].includes(view)) throw denied();
  const { shop: b } = await snapshot(
    db,
    sql,
    { id: p.owner_id, email: "" },
    shop,
    -1,
  );
  if (b.revision !== p.revision) throw stale();
  const visible = (i) =>
    p.role !== "rider" ||
    (p.assignments.includes(i) && !b.parties[i]?.archived);
  const moves = shipments(b);
  const moved = new Set(moves.map((r) => +r.product));
  const stocks = () =>
    b.stock.map((s, index) => {
      const { name, sku, qty, barcode, unit, size, batch, price, tax } = s;
      const item = {
        index,
        name,
        sku,
        qty,
        barcode,
        unit,
        size,
        batch,
        price,
        tax,
      };
      if (moved.has(index) && p.role !== "accountant")
        item.qty = warehouses(b, index, moves).get("Main");
      return p.role === "cashier"
        ? item
        : { ...item, cost: s.cost, minimum: s.minimum };
    });
  let result;
  switch (view) {
    case "members":
      result = await rows(
        "SELECT id,account,staff,role,status,assignments,expires FROM shop_members WHERE shop=? AND status IN ('active','pending') ORDER BY staff",
        shop,
      );
      result = result.map((m) => ({
        ...m,
        name: b.staff[m.staff]?.name,
        assignments: JSON.parse(m.assignments),
      }));
      break;
    case "collections":
      result = await rows(
        `SELECT c.id,c.party,c.amount,c.note,c.submitted,c.status,c.entry,m.staff
    FROM team_collections c JOIN shop_members m ON m.id=c.member WHERE c.shop=? AND (? IS NULL OR c.member=?) ORDER BY (c.status='pending') DESC, c.submitted DESC`,
        shop,
        p.role === "rider" ? p.member : null,
        p.role === "rider" ? p.member : null,
      );
      result = result
        .filter((c) => visible(c.party))
        .map((c) => ({
          ...c,
          name: b.parties[c.party]?.name,
          worker: b.staff[c.staff]?.name,
        }));
      break;
    case "deliveries":
      result = (b.office || [])
        .filter((r) => r.kind === "delivery" && visible(Number(r.party)))
        .reverse()
        .map((r) => ({
          name: b.parties[r.party]?.name,
          address: r.name,
          date: r.date,
          status: r.status,
          reference: r.reference,
          tracking: r.tracking,
        }));
      break;
    case "customers":
    case "suppliers":
      result = accounts(b)
        .filter(
          (c) =>
            !c.archived &&
            !!c.supplier === (view === "suppliers") &&
            visible(c.id),
        )
        .map(({ id, name, phone, address, balance, due, supplier }) => ({
          id,
          name,
          balance,
          due,
          supplier,
          ...(p.role === "cashier" ? {} : { phone, address }),
        }));
      break;
    case "products":
      result = stocks().filter((s) => !b.stock[s.index].archived);
      break;
    case "entries":
    case "invoices":
    case "statement": {
      const party = params.get("party");
      if (
        view === "statement" &&
        (!/^\d+$/.test(party || "") || !b.parties[Number(party)])
      )
        throw invalid();
      result = b.entries.flatMap((e, index) => {
        if (view === "statement" && e.party !== Number(party)) return [];
        if (view === "invoices" && (!e.bill || !visible(e.party))) return [];
        const row = {
          number: b.entries.length - index,
          name: e.name,
          time: e.time,
          bill: e.bill,
          party: e.party,
          cash: e.cash,
          delta: e.delta,
          method: e.method,
          funds: e.funds,
          note: e.note,
        };
        if (e.bill) {
          row.total = invoiceTotal(e);
          row.items = e.lines?.map((l) => ({
            name: productTitle(l),
            qty: l.qty,
            price: l.price,
          }));
        }
        if (p.role === "rider")
          return [
            {
              bill: e.bill,
              name: e.name,
              time: e.time,
              items: row.items,
              total: row.total,
            },
          ];
        return [row];
      });
      break;
    }
    case "balances":
      result = [totals(b)];
      break;
    case "wallets":
      result = Array.from(walletBalance(b), ([name, balance]) => ({
        name,
        balance,
      }));
      break;
    case "payroll": {
      const month = params.get("month") || dayKey(Date.now()).slice(0, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw invalid();
      result = b.staff.map(({ name }, id) => ({
        name,
        month,
        ...payroll(b, id, month, {}, dayKey),
      }));
      break;
    }
  }
  // Membership and collection rows are read separately. Do not return a mix
  // of revisions if access changed while the response was being prepared.
  if (["members", "collections"].includes(view)) {
    const latest = await principal(sql, user, shop);
    if (latest.revision !== p.revision) throw stale();
  }
  const response = page(result, params);
  response.meta = {
    ...response.meta,
    role: p.role,
    views: panels[p.role],
    view,
    shop,
    revision: p.revision,
    changed: p.changed,
    member: p.member,
    name: b.name,
    currency: b.profile?.currency || "PKR",
  };
  if (view === "members" && p.role === "owner") {
    response.meta.staff = b.staff.map(({ name }) => ({ name }));
    response.meta.customers = b.parties.flatMap(
      ({ name, supplier, archived }, id) =>
        supplier || archived ? [] : [{ name, id }],
    );
  }
  return response;
}
