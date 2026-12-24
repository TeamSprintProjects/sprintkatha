import { tr } from "./language.js";
import { businessTypes } from "./catalog.js";
import { esc, icon, themeButton } from "./ui.js";

import { loadPreferred, request, guest, saveGuest } from "./session.js";
import { camera } from "./camera.js";
const steps = [
  ["name", "Business name", "store", "Enter your business name", 48],
  ["owner", "Owner name", "user", "Full name", 48],
  ["phone", "Phone number", "phone", "Business phone number", 24],
  ["type", "Business type", "briefcase-business", businessTypes],
  ["address", "Business address", "map-pin", "Street, area and city", 100],
  [
    "currency",
    "Currency",
    "banknote",
    [
      "PKR · Pakistani rupee",
      "USD · US dollar",
      "AED · UAE dirham",
      "SAR · Saudi riyal",
      "GBP · British pound",
      "EUR · Euro",
    ],
  ],
  ["logo", "Business logo", "image-up"],
];
const placeholders = {
  name: "Your business",
  owner: "Owner name",
  phone: "Phone number",
  type: "Business type",
  address: "Business address",
  currency: "PKR",
};
function field([id, label, symbol, hint, max]) {
  if (id === "logo")
    return `<div class="entry-step" data-step="logo" hidden><h2>${tr(label)}</h2>
 <label class="logo-drop">${icon(symbol, 26)}<span><strong>${tr("Choose a logo")}</strong><small>${tr("PNG, JPG or WebP · Optional")}</small></span>
 <input aria-label="${tr("Business logo")}" type="file" id="setup-logo" accept="image/png,image/jpeg,image/webp"></label>
 <button id="remove-logo" type="button" hidden>${tr("Remove logo")}</button>
 <p id="logo-error" role="alert"></p></div>`;
  const input = Array.isArray(hint)
    ? `<select id="setup-${id}">${id === "type" ? '<option value="">' + tr("Select business type") + "</option>" : ""}${hint.map((x) => `<option value="${esc(x)}">${esc(tr(x))}</option>`).join("")}</select>`
    : `<input id="setup-${id}" type="${id === "phone" ? "tel" : "text"}" maxlength="${max}" placeholder="${tr(hint)}" autocomplete="off">`;
  return `<div class="entry-step" data-step="${id}" hidden><label for="setup-${id}">${tr(label)}</label><div class="setup-input">${icon(symbol, 20)}${input}</div></div>`;
}
function businessCard() {
  const text = (id) =>
    `<span dir="auto" data-value="${id}">${tr(placeholders[id])}</span>`;
  return `<section class="sprint-card" aria-label="${tr("Sprint business card")}">
 <svg class="guilloche" viewBox="0 0 500 260" preserveAspectRatio="none" aria-hidden="true">
 ${Array.from({ length: 31 }, (_, i) => `<path d="M${125 + i * 5} 280 C${470 - i * 4} ${215 - i * 4} ${335 + i * 9} ${155 - i * 7} 546 ${-10 + i * 6}" />`).join("")}
 </svg>
 <div class="card-brand"><span class="logo-place">${icon("store", 28)}<img hidden alt="${tr("Business logo preview")}"></span>
 <span class="issuer"><img src="assets/sprint.svg" alt="">Sprint Katha</span></div>
 <div class="card-name">${text("name")}${text("type")}</div>
 <div class="card-lines">
 <div>${icon("user", 15)}${text("owner")}</div>
 <div>${icon("phone", 15)}${text("phone")}</div>
 <div class="address">${icon("map-pin", 15)}${text("address")}</div>
 <div class="code">${text("currency")}</div></div>
 </section>`;
}
export async function mountSetup(host, brand) {
  const editing = location.hash === "#card";
  const route = location.hash;
  let live;
  try {
    live = await loadPreferred();
  } catch (error) {
    if (location.hash !== route) return;
    // Never turn a failed account lookup into a local-only business.
    host.innerHTML = `<section class="card unavailable">
    <h1>${tr("Business setup")}</h1><p class="notice" role="alert">${esc(tr(error.message))}</p>
    <button type="button" class="primary">${tr("Retry")}</button>
    <a href="#login" class="secondary">${tr("Back to sign in")}</a></section>`;
    host.querySelector("button").onclick = () => location.reload();
    return;
  }
  if (location.hash !== route) return;
  if (live.owner) {
    location.replace("#owner");
    return;
  }
  const local = guest();
  const current = live.shop || local.businesses[local.active];
  // Complete the current book if the guest entered records before setup.
  const edit = !!live.user || editing || !current.name;
  const existing = edit ? current.profile || {} : {};

  host.innerHTML = `<div class="welcome-shell setup-shell">
 <div class="welcome-bar">${brand}<div class="top-actions">${themeButton()}<a class="back" href="#home">${current.name ? tr("Open dashboard") : tr("Skip setup")}${icon("arrow-right", 16)}</a></div></div>
 <main class="setup">
 <div class="setup-heading"><h1>${tr("Business setup")}</h1><button class="tag" id="read-card">${icon("scan", 16)} ${tr("Scan card")}</button></div>
 ${businessCard()}
 <div class="setup-form">
 <div class="progress-head"><span aria-live="polite" id="step-counter"></span><span class="step-track">${steps.map(() => "<i></i>").join("")}</span></div>
 ${steps.map(field).join("")}
 <div class="entry-step review" hidden><h2>${tr("Your card is ready")}</h2><p>${tr("Check your details before saving your business card.")}</p></div>
 <div class="step-actions"><button type="button" class="secondary" id="previous">${icon("arrow-left", 18)} ${tr("Back")}</button>
 <button type="button" class="primary" id="next"><span>${tr("Next")}</span>${icon("arrow-right", 18)}</button>
 <button class="primary" type="button" id="finish" hidden>${tr("Save business")} ${icon("arrow-right", 17)}</button></div>
 </div>
 <p class="setup-hint">${icon("monitor", 15)}${live.user ? tr("Saved to your account when you finish.") : tr("Local records stay on this device.")}</p>
 </main></div>`;
  const $ = (s) => host.querySelector(s);
  const fields = Array.from(host.querySelectorAll(".entry-step"));
  const bars = Array.from(host.querySelectorAll(".step-track i"));
  let step = 0;
  function move(index, focus = true) {
    if (index < 0) {
      location.hash = "login";
      return;
    }
    step = index;
    const done = step === steps.length;
    fields.forEach((el, i) => (el.hidden = i !== step));
    bars.forEach((el, i) => el.classList.toggle("filled", i <= step));
    $("#step-counter").textContent = done
      ? tr("Review")
      : tr("Step") + " " + (step + 1) + " / " + steps.length;
    $("#next").hidden = done;
    $("#finish").hidden = !done;
    $("#next span").textContent =
      step === steps.length - 1 ? tr("Review") : tr("Next");
    if (focus)
      (done ? $("#finish") : fields[step].querySelector("input,select")).focus({
        preventScroll: true,
      });
  }
  for (const [id] of steps.slice(0, -1)) {
    const input = $("#setup-" + id);
    const draw = () => {
      const output = $('[data-value="' + id + '"]');
      const value = input.value.trim();
      output.textContent =
        id === "currency"
          ? value.slice(0, 3)
          : (id === "type" ? tr(value) : value) || tr(placeholders[id]);
      output.title = output.textContent;
    };
    input.addEventListener("input", draw);
    if (input.tagName === "INPUT")
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          move(step + 1);
        }
      });
  }
  $("#previous").onclick = () => move(step - 1);
  $("#next").onclick = () => move(step + 1);
  const logo = $("#setup-logo"),
    picture = $(".logo-place img"),
    remove = $("#remove-logo");
  let revision = 0;
  function clearLogo() {
    revision++;
    logo.value = "";
    picture.hidden = remove.hidden = true;
    picture.removeAttribute("src");
    $(".logo-place svg").style.display = "";
    $(".logo-drop strong").textContent = tr("Choose a logo");
    $("#logo-error").textContent = "";
  }
  remove.onclick = clearLogo;
  logo.onchange = () => {
    const file = logo.files[0];
    if (!file) return;
    clearLogo();
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      $("#logo-error").textContent = tr("Choose a PNG, JPG or WebP file.");
      return;
    }
    const reader = new FileReader(),
      token = revision;
    reader.onload = async () => {
      if (token !== revision) return;
      picture.src = reader.result;
      try {
        await picture.decode();
        if (token !== revision) return;
        picture.hidden = remove.hidden = false;
        $(".logo-place svg").style.display = "none";
        $(".logo-drop strong").textContent = tr("Change logo");
      } catch {
        if (token === revision)
          $("#logo-error").textContent = tr("Choose another image.");
      }
    };
    reader.onerror = () =>
      ($("#logo-error").textContent = tr("Could not open this file."));
    reader.readAsDataURL(file);
  };
  if (edit) {
    for (const [key, value] of Object.entries({
      ...existing,
      name: current.name,
      owner: current.owner,
    })) {
      const input = $("#setup-" + key);
      if (!input || key === "logo") continue;
      input.value =
        key === "currency"
          ? Array.from(input.options).find((o) => o.value.startsWith(value))
              ?.value
          : value;
      input.dispatchEvent(new Event("input"));
    }
    if (existing.logo) {
      picture.src = existing.logo;
      picture.hidden = remove.hidden = false;
      $(".logo-place svg").style.display = "none";
    }
    if (
      current.opening ||
      current.stock.length ||
      current.parties.length ||
      current.entries.length
    )
      $("#setup-currency").disabled = true;
  }
  $("#read-card").onclick = () =>
    camera({
      mode: "contact",
      target: "setup",
      accept: (data) => {
        if (!["cnic", "contact"].includes(data.kind)) {
          $(".setup-hint").textContent = tr(
            "Choose a business card or contact.",
          );
          return;
        }
        for (const [key, value] of Object.entries({
          name: data.kind === "cnic" ? null : data.name,
          owner: data.kind === "cnic" ? data.name : null,
          phone: data.phone,
          address: data.address,
        })) {
          const input = $("#setup-" + key);
          if (!value) continue;
          input.value = value.slice(0, input.maxLength);
          input.dispatchEvent(new Event("input"));
        }
        move(0);
      },
    });
  $("#finish").onclick = async () => {
    const button = $("#finish");
    if (button.disabled) return;
    button.disabled = true;
    try {
      const read = (id) => $("#setup-" + id).value.trim();
      if (!read("name") || !read("owner")) {
        move(read("name") ? 1 : 0);
        throw Error(tr("Business and owner names are required."));
      }
      let logo = "";
      if (!picture.hidden) {
        await picture.decode();
        const c = document.createElement("canvas");
        const scale = Math.min(
          1,
          240 / Math.max(picture.naturalWidth, picture.naturalHeight),
        );
        c.width = Math.max(1, picture.naturalWidth * scale);
        c.height = Math.max(1, picture.naturalHeight * scale);
        c.getContext("2d").drawImage(picture, 0, 0, c.width, c.height);
        logo = c.toDataURL("image/webp", 0.8);
      }
      const data = {
        name: read("name"),
        owner: read("owner"),
        amount: "0",
        profile: {
          phone: read("phone"),
          type: read("type"),
          address: read("address"),
          currency: read("currency").slice(0, 3),
          logo,
        },
      };
      if (live.user) {
        await request(
          "v1/commands",
          {
            user: live.user.id,
            shop: current.id,
            revision: current.revision,
            action: "profile",
            data,
          },
          20000,
          crypto.randomUUID(),
        );
      } else {
        if (local.temporary) throw Error("Allow browser storage first.");
        const latest = guest();
        if (JSON.stringify(local) !== JSON.stringify(latest))
          throw Error("Browser records changed. Reload setup to continue.");
        if (
          local.businesses.some(
            (b) =>
              (!edit || b !== current) &&
              b.name.toLowerCase() === data.name.toLowerCase(),
          )
        )
          throw Error("Choose a different business name.");
        saveGuest(local, edit ? "profile" : "create", data);
      }
      history.replaceState(null, "", "#home");
      location.reload();
    } catch (e) {
      $(".setup-hint").textContent = tr(e.message);
      button.disabled = false;
    }
  };
  move(0, false);
}
