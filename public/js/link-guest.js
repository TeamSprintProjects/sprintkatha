import { guest, guestKey, load, request } from "./session.js";
import { tr } from "./language.js";
import { esc, empty, pair } from "./ui.js";
import { openBackup } from "./encrypted.js";
import { restore } from "./commands.js";

// Older books have no authenticated owner or stable identifier. Keep them
// untouched. Store a small retry receipt, never a second ledger or auth token.
function sources(user) {
  const local = guest();
  if (local.temporary)
    throw Error(
      "Could not read browser records. Keep the original browser data.",
    );
  const version = localStorage.getItem(guestKey) === null ? "v1" : "v2";
  return local.businesses.flatMap((book, i) => {
    const key = "sk.guest-copy." + version + "." + i;
    const receipt = JSON.parse(localStorage.getItem(key) || "null");
    if (receipt?.complete || (receipt && receipt.user !== user)) return [];
    if (
      !book.name &&
      !book.owner &&
      !book.opening &&
      !["entries", "staff", "parties", "stock", "office"].some(
        (k) => book[k]?.length,
      )
    )
      return [];
    return [{ book, key, receipt }];
  });
}
export function hasGuestBooks(user) {
  try {
    return sources(user).length > 0;
  } catch {
    return false;
  }
}
const text = (v) => esc(tr(v));
const submit = (label) =>
  '<button class="primary" type="submit">' + text(label) + "</button>";
const nameKey = (v) =>
  String(v || "")
    .trim()
    .toLowerCase();
function verifyCopy(book, saved) {
  if (
    saved.opening !== book.opening ||
    saved.name !== book.name ||
    saved.owner !== book.owner ||
    (saved.profile?.currency || "PKR") !== (book.profile?.currency || "PKR") ||
    ["entries", "parties", "staff", "stock", "office"].some(
      (k) => (book[k]?.length || 0) !== (saved[k]?.length || 0),
    )
  )
    throw Error("Check the saved business before retrying.");
}
export function linkGuest({ state, db, modal, show, field, error, channel }) {
  const { id: user, email } = state.user,
    title = tr("Link guest records");
  const target = pair("Signed in as", "<bdi>" + esc(email || user) + "</bdi>");
  let list, pin;
  try {
    list = sources(user);
    pin = JSON.parse(localStorage.getItem("sk.screen.guest") || "null");
  } catch {
    return show(
      title,
      empty("Could not read browser records. Keep the original browser data."),
    );
  }
  if (!list.length)
    return show(title, empty("No unlinked guest records in this browser."));
  function step(body, next) {
    show(
      title,
      '<form class="guest-transfer" method="post">' + target + body + "</form>",
    );
    const form = modal.querySelector(".guest-transfer");
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (form.inert) return;
      const data = Object.fromEntries(new FormData(form));
      form.inert = true;
      try {
        await next(data, form);
      } catch (e) {
        if (form.isConnected) error(tr(e.message));
      } finally {
        form.inert = false;
      }
    };
    return form;
  }
  step(
    "<p>" +
      text(
        "Only link records you own. Each book is copied to this account as a separate business. The browser copy stays on this device.",
      ) +
      "</p>" +
      (pin
        ? field(
            "Guest PIN",
            "pin",
            'required type="password" inputmode="numeric" maxlength="12" autocomplete="off"',
          )
        : list.some((r) => r.book.name)
          ? field(
              "Original guest business name",
              "original",
              'autocomplete="off" maxlength="48"' +
                (list.every((r) => r.book.name) ? " required" : ""),
            ) +
            (list.some((r) => !r.book.name)
              ? "<p>" +
                text("For an unnamed business, leave the name empty.") +
                "</p>"
              : "")
          : "") +
      '<label class="guest-consent"><input type="checkbox" name="consent" required>' +
      text("These are my records and I want to review them.") +
      "</label>" +
      submit("Review records"),
    async ({ pin: value, original, consent }, form) => {
      if (!consent) return;
      if (pin) {
        try {
          if (
            (await openBackup(pin, "Sprint Katha privacy screen " + value)) !==
            true
          )
            throw Error();
        } catch {
          throw Error("Incorrect PIN.");
        }
      }
      const matches = list.filter(
        (r) => pin || nameKey(r.book.name) === nameKey(original),
      );
      if (!matches.length)
        throw Error("Check the original business name on this device.");
      if (!form.isConnected || !modal.open) return;
      if (matches.length === 1) return review(matches[0]);
      step(
        "<label>" +
          text("Business") +
          '<select name="book">' +
          matches
            .map(
              ({ book }, i) =>
                '<option value="' +
                i +
                '">' +
                esc(book.name || tr("Business")) +
                " · " +
                (i + 1) +
                "</option>",
            )
            .join("") +
          "</select></label>" +
          submit("Review records"),
        ({ book }) => review(matches[+book]),
      );
    },
  );
  function review(source) {
    const { book, key, receipt } = source;
    const locked = receipt ? " readonly" : "";
    step(
      pair("Customers", book.parties.filter((p) => !p.supplier).length) +
        pair("Transactions", book.entries.length) +
        pair("Stock", book.stock.length) +
        field(
          "Business name",
          "name",
          'required maxlength="48"' + locked,
          receipt?.name || book.name,
        ) +
        field(
          "Your name",
          "owner",
          'required maxlength="48"' + locked,
          receipt?.owner || book.owner,
        ) +
        "<p>" +
        text(
          "No existing business will be overwritten. Use a different name if needed.",
        ) +
        '</p><p role="status"></p>' +
        submit(receipt ? "Retry now" : "Link business"),
      async ({ name, owner }, form) => {
        const run = async () => {
          const current = sources(user).find((r) => r.key === key);
          if (!current || JSON.stringify(current) !== JSON.stringify(source))
            throw Error("Browser records changed. Reload setup to continue.");
          const currency = book.profile?.currency || "PKR";
          const file = {
            business: { ...book, name: name.trim(), owner: owner.trim() },
            version: 1,
            currency,
            unit: currency === "PKR" ? "paisa" : "minor",
          };
          const validated = restore(file, name.trim());
          verifyCopy(file.business, validated);
          // Strip any old sharing grants and transient properties before sending.
          file.business = validated;
          const intent = receipt || {
            user,
            shop: db.id,
            revision: db.revision,
            key: crypto.randomUUID(),
            name: validated.name,
            owner: validated.owner,
          };
          const payload = {
            shop: intent.shop,
            revision: intent.revision,
            user,
            action: "import",
            data: { name: intent.name, file },
          };
          if (
            new TextEncoder().encode(JSON.stringify(payload)).length > 1500000
          )
            throw Error(
              "This book exceeds the upload limit. Keep your browser copy.",
            );
          if (
            !form.isConnected ||
            !modal.open ||
            state.hidden ||
            !confirm(
              tr("Link business") +
                "\n" +
                validated.name +
                " → " +
                (email || user),
            )
          )
            return;
          localStorage.setItem(key, JSON.stringify(intent));
          form.querySelector('[role="status"]').textContent = tr("Saving…");
          let result;
          try {
            result = await request("v1/commands", payload, 30000, intent.key);
          } catch (e) {
            // A definitive rejection made no change. On a lost reply keep
            // the exact key and revision so a retry cannot copy the book twice.
            if (
              [400, 413].includes(e.status) ||
              (e.status === 409 && e.message.startsWith("Business changed."))
            )
              localStorage.removeItem(key);
            throw e;
          }
          if (result.data?.operation !== intent.key)
            throw Error("Check the saved business before retrying.");
          const saved = await load(result.data.shop);
          if (saved.user?.id !== user)
            throw Error("Sign in again to continue.");
          if (saved.shop.revision === 0) verifyCopy(validated, saved.shop);
          localStorage.setItem(key, JSON.stringify({ complete: true }));
          channel?.postMessage("refresh");
          window.history.replaceState(null, "", "/#home");
          location.reload();
        };
        try {
          await (navigator.locks ? navigator.locks.request(key, run) : run());
        } catch (e) {
          if (form.isConnected) {
            form.querySelector('[role="status"]').textContent = "";
            if (localStorage.getItem(key))
              review({
                ...source,
                receipt: JSON.parse(localStorage.getItem(key)),
              });
            else if (receipt) review({ ...source, receipt: null });
            error(tr(e.message));
          }
        }
      },
    );
  }
}
