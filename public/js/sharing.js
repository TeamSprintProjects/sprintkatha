import { choose, choices } from "./work-tools.js";
import { esc, row, go, empty } from "./ui.js";
import { dayKey } from "./ledger.js";
import { qr } from "./access.js";
const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
export async function shareDesk(
  k,
  b,
  { state, db, show, update, field, form, modal, money },
) {
  if (!state.user)
    return show(
      "Shared ledger",
      empty("Sign in to share a ledger.") + go("welcome", "Sign in"),
    );
  if (k === "sharedLinks")
    return show(
      "Shared ledgers",
      db.parties
        .map((p, id) => {
          if (!p.share) return "";
          const reply = p.share.reply;
          return row(
            "desk:revokeLedger:" + id,
            p.name,
            (p.share.expires > Date.now() ? "Expires " : "Expired ") +
              dayKey(p.share.expires) +
              (reply ? " · " + reply.status + " " + dayKey(reply.time) : ""),
            reply ? money(reply.balance) : "Revoke",
          );
        })
        .join("") + go("desk:shareLedger", "Create shared ledger"),
    );
  if (k === "revokeLedger") {
    if (confirm("Revoke this link and remove the link holder’s response?"))
      return update("share", { id: +b, hash: "", days: 0 }, "Link revoked");
    return;
  }
  const list = choices(db, "customer");
  if (!list.length) return show("Share ledger", go("customer", "Add customer"));
  form(
    "Share ledger",
    choose("Customer", "id", list, b) +
      field(
        "Expires in days",
        "days",
        'type="number" required min="1" max="30"',
        7,
      ),
    "Create private link",
    async (v) => {
      const token = hex(crypto.getRandomValues(new Uint8Array(32))),
        hash = hex(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(token),
          ),
        );
      if (!modal.open || !modal.querySelector('[name="days"]')) return;
      if (!(await update("share", { id: +v.id, hash, days: +v.days }))) return;
      const url =
        location.origin + "/portal.html#" + db.id + "/" + v.id + "/" + token;
      show(
        "Share privately",
        "<p>Copy this link now. It cannot be recovered later.</p>" +
          field("Ledger link", "url", "readonly", url) +
          '<canvas class="scan-qr" id="shareQR"></canvas>' +
          go("desk:sharedLinks", "Manage ledger links"),
      );
      modal.querySelector("input").select();
      await qr(modal.querySelector("canvas"), url);
    },
    "Signed-in users with the link can see the customer’s name, past and new ledger entries and invoices, and acknowledge or dispute the balance. This replaces any previous link and response for this customer.",
  );
}

export async function catalogDesk(
  k,
  { state, db, show, update, field, form, modal },
) {
  if (!state.user)
    return show(
      "Share catalog",
      empty("Sign in to share a catalog.") + go("welcome", "Sign in"),
    );
  if (k === "stopCatalog") {
    if (confirm("Revoke your shared catalog link?"))
      return update("catalogLink", { hash: "" }, "Link revoked");
    return;
  }
  const link = db.catalogLink;
  const info = link
    ? "<p>Last link expires " +
      esc(dayKey(link.expires)) +
      "</p>" +
      go("desk:stopCatalog", "Revoke catalog link")
    : "";
  form(
    "Share product catalog",
    field(
      "WhatsApp number with country code",
      "phone",
      'type="tel" required maxlength="20"',
      link?.phone || db.profile?.phone || "",
    ) +
      field(
        "Expires in days",
        "days",
        'type="number" min="1" max="30" required',
        7,
      ),
    "Create catalog link",
    async (d) => {
      const phone = d.phone.replace(/[+ ()-]/g, "");
      const token = hex(crypto.getRandomValues(new Uint8Array(32))),
        hash = hex(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(token),
          ),
        );
      if (!modal.open || !modal.querySelector('[name="days"]')) return;
      if (!(await update("catalogLink", { hash, days: +d.days, phone })))
        return;
      const url =
        location.origin + "/portal.html#catalog/" + db.id + "/" + token;
      show(
        "Share catalog",
        field("Copy link now", "url", "readonly", url) +
          '<canvas class="scan-qr" id="catalogQR"></canvas><a class="share primary" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=' +
          encodeURIComponent(url) +
          '">WhatsApp</a>' +
          go("desk:stopCatalog", "Revoke catalog link"),
      );
      modal.querySelector("input").select();
      await qr(modal.querySelector("canvas"), url);
    },
    "Signed-in users with this link can see this phone number, business name, and the names, brands, units, sizes and retail prices of in-stock items. Customers can draft a WhatsApp order for you to review. Creating a link replaces the previous one.",
    info,
  );
}
