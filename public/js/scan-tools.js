import { tr } from "./language.js";
import { key, productTitle, extended, conflicts } from "./units.js";
import { toPaisa } from "./ledger.js";
import { businessTypes } from "./catalog.js";
import {
  measurements,
  qtyAttrs,
  suggestions,
  priceAttrs,
} from "./stock-fields.js";
import { esc, btn, icon, pair, go } from "./ui.js";
import { camera } from "./camera.js";
import { contactsFromText, stockIndex } from "./extract.js";
import { preference, request } from "./session.js";
import { startGoogle, qr } from "./access.js";
const $ = (s) => document.querySelector(s);
export const scanButton = (mode = "auto", text = "Sprint Camera") =>
  btn("scan:" + mode, icon("scan", 18) + tr(text), "secondary scanner");
export const choice = (id, label, options, value) =>
  "<label>" +
  tr(label) +
  '<select name="' +
  id +
  '">' +
  Object.entries(options)
    .map(
      ([k, v]) =>
        '<option value="' +
        k +
        '" ' +
        (k === value ? "selected" : "") +
        ">" +
        esc(tr(v)) +
        "</option>",
    )
    .join("") +
  "</select></label>";

export function tools({
  db,
  user,
  hidden,
  show,
  error,
  form,
  field,
  partyForm,
  stockForm,
  cashForm,
  update,
  addToCart,
  label,
}) {
  function fill(details) {
    const target = $("#modal form");
    if (!target) return;
    for (const [key, value] of Object.entries(details)) {
      const input = target.elements.namedItem(key);
      if (input && value && typeof value === "string") input.value = value;
    }
    target.querySelector(".quiet").textContent =
      tr("Review the detected fields before saving.") +
      " " +
      (user ? tr("Account business.") : tr("Saved on this browser only."));
  }
  function contact(
    data,
    supplier,
    existing = false,
    include = preference("cnic") === "on",
  ) {
    if (!existing) partyForm(supplier);
    const target = $("#modal form");
    if (!target) return;
    // A second scan of the address side can supplement the current draft.
    if (
      existing &&
      data.address &&
      !data.name &&
      !data.phone &&
      !data.email &&
      !data.cnic
    )
      return fill({ address: data.address });
    for (const name of ["name", "phone", "email", "address", "cnic"]) {
      const input = target.elements.namedItem(name);
      if (input) input.value = "";
    }
    $("#error").textContent = "";

    fill({
      name: data.name,
      email: data.email,
      address: data.address,
      phone: data.phone,
      cnic: include ? data.cnic : "",
    });
    if (data.cnic && !include)
      $("#modal form .quiet").textContent = tr(
        "CNIC detected. Number excluded for this scan. Check the name and contact details.",
      );
    if (target.elements.namedItem("amount") && data.phone) {
      const key = data.phone.replace(/\D/g, "").slice(-10);
      const known = db.parties.findIndex(
        (p) =>
          p.supplier === supplier &&
          p.phone?.replace(/\D/g, "").slice(-10) === key,
      );
      if (known >= 0)
        $("#error").textContent =
          tr("This phone is already listed for") +
          " " +
          db.parties[known].name +
          tr(". Check before adding another account.");
    }
  }
  function contacts(list, supplier, existing) {
    if (!list.length) return error("No names or numbers found in the file.");
    if (list.length === 1) return contact(list[0], supplier, existing);
    const picker = document.createElement("dialog");
    picker.innerHTML = `<div class="inner"><h2>${tr("Select a contact")}</h2><input aria-label="${tr("Search contacts")}" type="search" placeholder="${tr("Name or number")}"><div></div><button class="secondary" type="button">${tr("Cancel")}</button></div>`;
    document.body.append(picker);
    const input = picker.querySelector("input"),
      rows = picker.querySelector(".inner > div");
    function draw() {
      const q = input.value.trim().toLowerCase();
      rows.replaceChildren();
      for (const item of list
        .filter((c) => (c.name + " " + c.phone).toLowerCase().includes(q))
        .slice(0, 100)) {
        const b = document.createElement("button");
        b.className = "row";
        b.textContent = [item.name, item.phone].filter(Boolean).join(" · ");
        b.onclick = () => {
          picker.close();
          contact(item, supplier, existing);
        };
        rows.append(b);
      }
    }
    picker.querySelector(".secondary").onclick = () => picker.close();
    const dismiss = () => picker.close();
    window.addEventListener("hashchange", dismiss);
    picker.onclose = () => {
      window.removeEventListener("hashchange", dismiss);
      picker.remove();
    };
    draw();
    input.oninput = draw;
    picker.showModal();
  }
  async function importContact(supplier, existing) {
    if (navigator.contacts?.select && window.top === window) {
      try {
        const people = await navigator.contacts.select(
          ["name", "tel", "email"],
          { multiple: false },
        );
        if (people.length)
          contact(
            {
              name: people[0].name?.[0],
              phone: people[0].tel?.[0],
              email: people[0].email?.[0],
            },
            supplier,
            existing,
          );
        return;
      } catch (e) {
        if (e.name === "AbortError") return;
      }
    }
    file(supplier, existing);
  }
  function file(supplier, existing) {
    const originalForm = $("#modal form");
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".vcf,.vcard,.csv,text/vcard,text/csv";
    input.onchange = async () => {
      if (!input.files.length) return;
      if (input.files[0].size > 2000000)
        return error("Choose a contacts file under 2 MB.");
      try {
        const list = contactsFromText(await input.files[0].text());
        if (originalForm === $("#modal form"))
          contacts(list, supplier, existing);
      } catch {
        error("Choose a vCard or a CSV with Name and Phone columns.");
      }
    };
    input.click();
  }
  async function approve(id) {
    if (!user)
      return show(
        tr("Device login"),
        `<p>${tr("Open Sprint Camera on a device where you are signed in, then scan the code again.")}</p>`,
      );
    try {
      const { digits } = await request("pair-inspect", { id });
      form(
        "Approve device?",
        pair("Account", esc(user.email)) +
          '<strong class="compare">' +
          esc(digits) +
          `</strong><p>${tr("Approve only if you requested this login on your other device and the numbers match. This grants access to all your businesses.")}</p>`,
        "Approve matching device",
        async () => {
          await request("pair-approve", { id, digits });
          show(
            tr("Device approved"),
            `<p>${tr("Finish signing in on the other device. You can revoke access from Settings.")}</p>`,
          );
        },
        "Check the code on your other screen.",
      );
    } catch (e) {
      error(e.message);
    }
  }
  function documentDate(raw) {
    const m = String(raw || "").match(
      /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})$/,
    );
    if (!m) return "";
    const [year, day] = m[1].length === 4 ? [m[1], m[3]] : [m[3], m[1]];
    return year + "-" + m[2].padStart(2, "0") + "-" + day.padStart(2, "0");
  }
  function lines(data) {
    if (hidden) return error("Show balances before reviewing stock prices.");
    const suppliers = db.parties
      .map((p, i) =>
        p.supplier
          ? '<option value="' +
            i +
            '" ' +
            (key(p.name) === key(data.name) ? "selected" : "") +
            ">" +
            esc(p.name) +
            "</option>"
          : "",
      )
      .join("");
    const purchase = suppliers
      ? `<details><summary>${tr("Record supplier purchase")}</summary><label><input type="checkbox" name="purchase">${tr("Also post this purchase to the supplier and cash books")}</label><label>${tr("Supplier")}<select name="supplier"><option value="">${tr("Choose supplier")}</option>` +
        suppliers +
        "</select></label>" +
        field("Paid in cash", "paid", priceAttrs, "0") +
        field("Due date", "due", 'type="date"') +
        field(
          "Invoice reference",
          "reference",
          'maxlength="32"',
          data.reference,
        ) +
        "</details>"
      : "";
    form(
      "Review stock",
      choice(
        "category",
        "Default category for new items",
        Object.fromEntries(businessTypes.map((c) => [c, c])),
        db.profile?.type,
      ) +
        '<div id="presetLists">' +
        suggestions(db.profile?.type, db.stock) +
        "</div>" +
        data.items
          .map((item, i) => {
            const known = db.stock[stockIndex(db.stock, item)];
            const p = { ...known, ...item };
            return (
              `<fieldset class="stock-line"><legend>${tr("Item")} ` +
              (i + 1) +
              "</legend>" +
              (known ? pair("Restock", esc(productTitle(known))) : "") +
              field(
                "Product",
                "n" + i,
                'required maxlength="48"',
                item.name || known?.name,
              ) +
              measurements(field, i, p) +
              '<div class="inline">' +
              field("Quantity", "q" + i, qtyAttrs, item.qty) +
              field(
                tr("Selling price (") + label + ")",
                "a" + i,
                'inputmode="decimal" required',
                known ? known.price / 100 : item.amount,
              ) +
              "</div>" +
              field(
                tr("Unit cost (") + label + ")",
                "cost" + i,
                priceAttrs,
                item.amount,
              ) +
              field("Batch", "batch" + i, 'maxlength="32"', p.batch) +
              field(
                "Barcode",
                "barcode" + i,
                'maxlength="48"',
                item.barcode || known?.barcode,
              ) +
              `<button class="link bad" type="button" data-remove>${tr("Remove item")}</button></fieldset>`
            );
          })
          .join("") +
        (data.amount ? pair("Invoice total", esc(data.amount)) : "") +
        '<div id="purchaseSum"></div>' +
        purchase,
      "Save stock",
      (d) => {
        const items = data.items.flatMap((item, i) =>
          d["n" + i]
            ? [
                {
                  name: d["n" + i],
                  qty: d["q" + i],
                  amount: d["a" + i],
                  unit: d["unit" + i],
                  size: d["size" + i],
                  batch: d["batch" + i],
                  barcode: d["barcode" + i],
                  cost: d["cost" + i] || undefined,
                  category:
                    db.stock[stockIndex(db.stock, item)]?.category ||
                    item.category ||
                    d.category,
                },
              ]
            : [],
        );
        if (d.purchase && d.supplier === "") throw Error("Choose a supplier.");
        return update(
          "stock-list",
          {
            items,
            ...(d.purchase
              ? {
                  purchase: true,
                  supplier: +d.supplier,
                  paid: d.paid,
                  due: d.due,
                  reference: d.reference,
                }
              : {}),
          },
          "Stock saved",
          "inventory",
        );
      },
      "Review counts, units, sizes and both prices. Only matching variants restock. Only record a purchase here if you have not already posted it.",
    );
    const category = $("#modal [name=category]");
    category.onchange = () =>
      ($("#presetLists").innerHTML = suggestions(category.value, db.stock));
    const sum = () => {
      try {
        let value = 0;
        for (const line of document.querySelectorAll("#modal .stock-line")) {
          const cost = line.querySelector('[name^="cost"]').value;
          value += extended(
            line.querySelector('[name^="q"]').value,
            toPaisa(cost),
          );
        }
        $("#purchaseSum").textContent =
          tr("Item costs:") +
          " " +
          (value / 100).toFixed(2) +
          (data.amount && toPaisa(data.amount) !== value
            ? " " + tr("· Differs from invoice. Check fees, tax and discounts.")
            : "");
      } catch {
        $("#purchaseSum").textContent = tr("Check each quantity and cost.");
      }
    };
    $("#modal form").oninput = sum;
    document.querySelectorAll("[data-remove]").forEach(
      (b) =>
        (b.onclick = () => {
          b.closest("fieldset").remove();
          sum();
        }),
    );
    sum();
  }
  function product(data) {
    const id = stockIndex(db.stock, data);
    if (id !== -1 && hidden)
      return error("Show balances to restock an existing product.");
    stockForm(id === -1 ? undefined : id, data);
    fill({
      name: data.name,
      qty: data.qty,
      amount: id < 0 ? data.amount : "",
      barcode: db.stock[id]?.barcode || data.barcode,
    });
  }
  function scan(target = "auto") {
    const mode =
      {
        customer: "contact",
        supplier: "contact",
        in: "receipt",
        out: "receipt",
        party: "receipt",
        bill: "stock",
      }[target] || target;
    camera({
      stock: db.stock,
      mode,
      target,
      hidden,
      validate: (data) => {
        const known =
          data.kind === "stock" && db.stock[stockIndex(db.stock, data)];
        if (known && conflicts(known, data))
          return "Scanned code conflicts with the saved unit, size or batch. Check the label.";
        if (target === "bill" && stockIndex(db.stock, data) < 0)
          return "Unknown product. Scan another item or add this barcode in Inventory.";
      },
      accept: (data, destination, includeID) => {
        if (data.kind === "pair") return approve(data.id);
        if (destination === "bill") return addToCart(data);
        if (destination === "stock")
          return data.kind === "receipt" ? lines(data) : product(data);
        if (data.kind === "receipt") {
          if (target === "auto") cashForm(destination === "in");
          return fill({
            amount: data.amount,
            name: data.name,
            note: data.name,
            reference: data.reference,
            documentDate: documentDate(data.date),
          });
        }
        contact(
          data,
          destination === "supplier",
          target === "supplier" || target === "customer",
          includeID,
        );
      },
    });
  }
  function settings() {
    form(
      "Special settings",
      choice(
        "camera",
        "Preferred camera",
        { environment: "Rear camera", user: "Front camera" },
        preference("camera") || "environment",
      ) +
        choice(
          "ocr",
          "Document language",
          { eng: "English", dual: "English + Urdu" },
          preference("ocr") || "eng",
        ) +
        choice(
          "autoText",
          "Read printed text",
          { on: "Automatically after framing", off: "When I press Capture" },
          preference("autoText") || "on",
        ) +
        choice(
          "cnic",
          "Fill CNIC numbers",
          { off: "Exclude ID numbers", on: "Fill for review with permission" },
          preference("cnic") || "off",
        ) +
        '<p class="notice">' +
        tr(
          "Saving a CNIC adds it to the contact and your JSON backups. Only collect it with consent.",
        ) +
        "</p>",
      "Save preferences",
      (d) => {
        for (const key in d) preference(key, d[key]);
        $("#modal").close();
      },
      "Preferences apply to this browser. Camera images are processed locally.",
    );
  }
  async function devices() {
    try {
      const info = await request("access-info", {});
      const linked = new Map(info.identities.map((i) => [i.provider, i.label]));
      show(
        tr("Sign-in & devices"),
        pair("Active sessions", info.devices) +
          (info.password ? go("password", "Change password") : "") +
          (linked.has("google")
            ? pair("Google", esc(linked.get("google")))
            : info.google && !info.firebase
              ? go("link-google", "Link Google")
              : "") +
          (linked.has("firebase")
            ? pair("Firebase", esc(linked.get("firebase")))
            : info.firebase
              ? go("link-firebase", "Link Google or email")
              : "") +
          (linked.has("phone")
            ? pair("Phone", esc(linked.get("phone")))
            : info.phone && !(info.firebasePhone && linked.has("firebase"))
              ? go("link-phone", "Link mobile number")
              : "") +
          `<p class="notice">${tr("On a new device choose QR sign-in. Scan that code here to approve it.")}</p>` +
          scanButton("pair", "Scan sign-in QR") +
          btn("revoke", "Sign out other devices", "primary"),
      );
    } catch (e) {
      error(e.message);
    }
  }
  async function share() {
    const v = (s) => String(s || "").replace(/([\\,;])/g, "\\$1");
    const p = db.profile || {};
    show(
      tr("Business QR"),
      `<p>${tr("Share your business name, owner, phone and address. The QR contains no balances.")}</p><canvas class="scan-qr" id="business-qr"></canvas>` +
        pair("Business", esc(db.name)) +
        pair("Phone", esc(p.phone || tr("Add in Business setup"))) +
        go("print", "Print / Save PDF"),
    );
    await qr(
      $("#business-qr"),
      [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "FN:" + v(db.name),
        "ORG:" + v(db.name),
        "N:" + v(db.owner) + ";;;;",
        "TEL:" + v(p.phone),
        "ADR:;;" + v(p.address) + ";;;;",
        "END:VCARD",
      ].join("\r\n"),
    );
  }
  return {
    scan,
    approve,
    settings,
    importContact,
    file,
    devices,
    share,
    startGoogle,
  };
}
