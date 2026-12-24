import { esc, btn, icon, pair, go } from "./ui.js";
import { camera } from "./camera.js";
import { contactsFromText, stockIndex } from "./extract.js";
import { preference, request } from "./session.js";
import { startGoogle, qr } from "./access.js";
const $ = (s) => document.querySelector(s);
export const scanButton = (mode = "auto", text = "Sprint Camera") =>
  btn("scan:" + mode, icon("scan", 18) + text, "secondary scanner");
export const choice = (id, label, options, value) =>
  "<label>" +
  label +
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
        esc(v) +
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
      "Review the detected fields before saving. " +
      (user ? "Account business." : "Saved on this browser only.");
  }
  function contact(data, supplier, existing = false) {
    if (!existing) partyForm(supplier);
    const target = $("#modal form");
    if (!target) return;
    for (const name of ["name", "phone", "email", "address", "cnic"]) {
      const input = target.elements.namedItem(name);
      if (input) input.value = "";
    }
    $("#error").textContent = "";
    const include = preference("cnic") === "on";
    fill({
      name: data.name,
      email: data.email,
      address: data.address,
      phone: data.phone,
      cnic: include ? data.cnic : "",
    });
    if (data.cnic && !include)
      $("#modal form .quiet").textContent =
        "CNIC detected. Number excluded by your privacy settings. Check the name and contact details.";
    if (target.elements.namedItem("amount") && data.phone) {
      const key = data.phone.replace(/\D/g, "").slice(-10);
      const known = db.parties.findIndex(
        (p) =>
          p.supplier === supplier &&
          p.phone?.replace(/\D/g, "").slice(-10) === key,
      );
      if (known >= 0)
        $("#error").textContent =
          "This phone is already listed for " +
          db.parties[known].name +
          ". Check before adding another account.";
    }
  }
  function contacts(list, supplier, existing) {
    if (!list.length) return error("No names or numbers found in the file.");
    if (list.length === 1) return contact(list[0], supplier, existing);
    const picker = document.createElement("dialog");
    picker.innerHTML =
      '<div class="inner"><h2>Select a contact</h2><input aria-label="Search contacts" type="search" placeholder="Name or number"><div></div><button class="secondary" type="button">Cancel</button></div>';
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
        "Device login",
        "<p>Open Sprint Camera on a device where you are signed in, then scan the code again.</p>",
      );
    try {
      const { digits } = await request("pair-inspect", { id });
      form(
        "Approve device?",
        pair("Account", esc(user.email)) +
          '<strong class="compare">' +
          esc(digits) +
          "</strong><p>Approve only if you requested this login on your other device and the numbers match. This grants access to all your businesses.</p>",
        "Approve matching device",
        async () => {
          await request("pair-approve", { id, digits });
          show(
            "Device approved",
            "<p>Finish signing in on the other device. You can revoke access from Settings.</p>",
          );
        },
        "Check the code on your other screen.",
      );
    } catch (e) {
      error(e.message);
    }
  }
  function lines(data) {
    if (hidden) return error("Show balances before reviewing stock prices.");
    form(
      "Review stock",
      data.items
        .map((item, i) => {
          const known = db.stock.find(
            (p) => p.name.toLowerCase() === item.name.toLowerCase(),
          );
          return (
            '<fieldset class="stock-line"><legend>Item ' +
            (i + 1) +
            "</legend>" +
            field("Product", "n" + i, 'required maxlength="48"', item.name) +
            '<div class="inline">' +
            field(
              "Quantity",
              "q" + i,
              'type="number" min="1" max="99999" required',
              item.qty,
            ) +
            field(
              "Selling price (" + label + ")",
              "a" + i,
              'inputmode="decimal" required',
              known ? known.price / 100 : item.amount,
            ) +
            "</div>" +
            '<button class="link bad" type="button" data-remove>Remove item</button></fieldset>'
          );
        })
        .join(""),
      "Save stock",
      (d) => {
        const items = data.items.flatMap((_, i) =>
          d["n" + i]
            ? [{ name: d["n" + i], qty: d["q" + i], amount: d["a" + i] }]
            : [],
        );
        return update("stock-list", { items }, "Stock saved", "inventory");
      },
      "Check every price. Matching product names will be restocked. This does not post a cash entry.",
    );
    document
      .querySelectorAll("[data-remove]")
      .forEach((b) => (b.onclick = () => b.closest("fieldset").remove()));
  }
  function product(data) {
    const id = stockIndex(db.stock, data);
    if (id !== -1 && hidden)
      return error("Show balances to restock an existing product.");
    stockForm(id === -1 ? undefined : id);
    fill({
      name: data.name,
      qty: data.qty,
      amount: id < 0 ? data.amount : "",
      barcode: db.stock[id]?.barcode || data.barcode,
    });
  }
  function receipt(data) {
    show(
      "Review bill",
      pair("Business", esc(data.name || "Not detected")) +
        pair(
          "Total",
          hidden
            ? "Hidden"
            : data.amount
              ? esc(label + " " + data.amount)
              : "Check amount",
        ) +
        pair("Items found", data.items.length) +
        '<div class="inline"><button id="receipt-in" class="secondary">Cash in</button><button id="receipt-out" class="secondary">Cash out</button></div>' +
        '<button id="receipt-stock" class="primary">Add to stock</button><p class="notice">Choose what to record. You’ll review the details next.</p>',
    );
    for (const side of ["in", "out"])
      $("#receipt-" + side).onclick = () => {
        cashForm(side === "in");
        fill({ amount: data.amount, name: data.name });
      };
    $("#receipt-stock").onclick = () =>
      data.items.length ? lines(data) : product({ name: "", qty: "1" });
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
      mode,
      target,
      validate: (data) => {
        if (target === "bill" && stockIndex(db.stock, data) < 0)
          return "Unknown product. Scan another item or add this barcode in Inventory.";
        if (
          data.kind === "cnic" &&
          !data.name &&
          !data.phone &&
          !data.email &&
          !data.address &&
          preference("cnic") !== "on"
        )
          return "CNIC numbers are excluded in Special settings. Include the name in the scan.";
      },
      accept: (data, selected) => {
        if (data.kind === "pair") return approve(data.id);
        if (["in", "out", "party"].includes(target)) {
          if (!data.amount)
            return error(
              "No total detected. Try another image or enter the amount.",
            );
          return fill({
            amount: data.amount,
            name: data.name,
            note: data.name,
          });
        }
        if (target === "bill") return addToCart(data);
        if (target === "customer" || target === "supplier") {
          if (!["contact", "cnic"].includes(data.kind))
            return error("Scan a contact, business card or CNIC.");
          return contact(data, target === "supplier", true);
        }
        if (data.kind === "receipt") {
          if ((target === "stock" || selected === "stock") && data.items.length)
            return lines(data);
          return receipt(data);
        }
        if (selected === "stock" || data.kind === "stock") return product(data);
        contact(data, false);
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
        '<p class="notice">Saving a CNIC adds it to the contact and your JSON backups. Only collect it with consent.</p>',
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
        "Sign-in & devices",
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
          '<p class="notice">On a new device choose QR sign-in. Scan that code here to approve it.</p>' +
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
      "Business QR",
      '<p>Share your business name, owner, phone and address. The QR contains no balances.</p><canvas class="scan-qr" id="business-qr"></canvas>' +
        pair("Business", esc(db.name)) +
        pair("Phone", esc(p.phone || "Add in Business setup")) +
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
