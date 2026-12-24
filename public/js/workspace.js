import { request } from "./session.js";
import { tr } from "./language.js";
import { btn, go, esc, pair, empty, fmt } from "./ui.js";
import { summary, dayKey } from "./ledger.js";
import { analysis } from "./books.js";
import { extended } from "./units.js";

export const links = [
  ["team", "Staff access", "users"],
  ["history", "Record history", "book-open"],
  ["wallet", "Wallets", "wallet"],
  ["activity", "Activity", "book-open"],
  ["consolidated", "All businesses", "store"],
  ["recovery", "Backup & recovery", "download"],
  ["privacy-policy", "Privacy policy", "shield-check"],
  ["pending", "Sync & recovery", "clock-3"],
];
export const workspaceLinks = () =>
  '<div class="workspace-links">' +
  links.map(([key, name]) => go(key, name)).join("") +
  "</div>";
function group(rows) {
  const groups = new Map();
  for (const b of rows) {
    const code = b.currency;
    if (!groups.has(code))
      groups.set(code, {
        name: tr("Total"),
        currency: code,
        cash: 0,
        stockRetail: 0,
        revenue: 0,
        payable: 0,
        receivable: 0,
      });
    const total = groups.get(code);
    for (const field of [
      "cash",
      "stockRetail",
      "revenue",
      "payable",
      "receivable",
    ]) {
      total[field] += b[field];
      if (!Number.isSafeInteger(total[field]))
        throw Error(tr("This would exceed the supported total."));
    }
  }
  return [...groups.values()];
}
export async function workspace(action, offset, { state, db, show, modal }) {
  if (action === "privacy-policy") {
    location.hash = "privacy";
    return;
  }
  if (action === "recovery") {
    return show(
      tr("Backup & recovery"),
      "<p>" +
        tr(
          "JSON backups contain private data. Restore into a separate business after reviewing totals.",
        ) +
        "</p>" +
        go("export", "Download records (JSON)") +
        go("desk:privateExport", "Encrypted backup") +
        go("desk:privateImport", "Restore encrypted backup") +
        go("import", "Import records") +
        go("privacy-policy", "Privacy policy"),
    );
  }
  const report = action === "consolidated";
  const title = tr(report ? "All businesses" : "Activity");
  show(
    title,
    '<p role="status" id="workspace-wait">' + tr("Loading…") + "</p>",
  );
  const marker = modal.querySelector("#workspace-wait");
  try {
    if (!report) {
      if (!state.user)
        return show(
          title,
          empty("Sign in to view account activity.") + go("welcome", "Sign in"),
        );
      const { data, meta } = await request(
        "v1/audit?" + new URLSearchParams({ shop: db.id, offset, limit: 20 }),
      );
      if (!marker.isConnected) return;
      return show(
        title,
        pair("Business", esc(db.name)) +
          (data
            .map((r) =>
              pair(
                tr(r.action) +
                  " · " +
                  (r.revision == null ? "—" : "#" + r.revision),
                esc(
                  fmt(r.recorded, {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  }),
                ),
                true,
              ),
            )
            .join("") || empty("No recorded activity yet.")) +
          (offset ? go("activity:" + (offset - 20), "Previous") : "") +
          (meta.more ? go("activity:" + (offset + 20), "Next") : ""),
      );
    }
    const rows = [];
    if (state.user) {
      let more = true;
      while (more) {
        const result = await request(
          "v1/consolidated?limit=10&offset=" + rows.length,
        );
        if (!marker.isConnected) return;
        rows.push(...result.data);
        more = result.meta.more;
      }
    } else
      for (const b of state.businesses) {
        const s = summary(b),
          a = analysis(b, s.all, dayKey(Date.now()));
        rows.push({
          name: b.name,
          currency: b.profile?.currency || "PKR",
          cash: s.cash,
          receivable: s.receivable,
          payable: s.payable,
          stockRetail: b.stock.reduce(
            (n, p) => n + extended(p.qty, p.price),
            0,
          ),
          revenue: a.revenue,
        });
      }
    function block(r) {
      const money = (n) =>
        state.hidden
          ? "••••"
          : "<bdi>" +
            esc(r.currency) +
            " " +
            (n / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }) +
            "</bdi>";
      return (
        '<section class="card"><h3 dir="auto">' +
        esc(r.name || tr("Business")) +
        " · " +
        esc(r.currency) +
        "</h3>" +
        [
          ["Cash in hand", r.cash],
          ["Net sales before tax", r.revenue],
          ["Retail stock value", r.stockRetail],
          ["To receive", r.receivable],
          ["To pay", r.payable],
        ]
          .map(([label, n]) => pair(label, money(n)))
          .join("") +
        "</section>"
      );
    }
    show(
      title,
      group(rows).map(block).join("") +
        rows.map(block).join("") +
        go("print", "Print / Save PDF"),
    );
  } catch (e) {
    if (marker.isConnected)
      show(
        title,
        '<p role="alert">' +
          esc(tr(e.message)) +
          "</p>" +
          btn(action, "Retry now", "primary"),
      );
  }
}
