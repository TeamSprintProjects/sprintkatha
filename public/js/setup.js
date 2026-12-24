import { icon, themeButton } from "./ui.js";

// A visual walkthrough. All field values belong to this view only.
const steps = [
  ["name", "Business name", "store", "e.g. Iqbal Traders", 48],
  ["owner", "Owner name", "user", "Full name", 48],
  ["phone", "Phone number", "phone", "+92 300 1234567", 24],
  [
    "type",
    "Business type",
    "briefcase-business",
    [
      "Retail shop",
      "Grocery store",
      "Wholesale",
      "Distributor",
      "Food & dining",
      "Services",
      "Online store",
      "Freelancer",
      "Other",
    ],
  ],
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
    return `<div class="entry-step" data-step="logo" hidden><h2>${label}</h2>
 <label class="logo-drop">${icon(symbol, 26)}<span><strong>Choose a logo</strong><small>PNG, JPG or WebP · Optional</small></span>
 <input aria-label="Business logo" type="file" id="setup-logo" accept="image/png,image/jpeg,image/webp"></label>
 <button id="remove-logo" type="button" hidden>Remove logo</button>
 <p id="logo-error" role="alert"></p></div>`;
  const input = Array.isArray(hint)
    ? `<select id="setup-${id}">${id === "type" ? '<option value="">Select business type</option>' : ""}${hint.map((x) => `<option>${x}</option>`).join("")}</select>`
    : `<input id="setup-${id}" type="${id === "phone" ? "tel" : "text"}" maxlength="${max}" placeholder="${hint}" autocomplete="off">`;
  return `<div class="entry-step" data-step="${id}" hidden><label for="setup-${id}">${label}</label><div class="setup-input">${icon(symbol, 20)}${input}</div></div>`;
}
function businessCard() {
  const text = (id) =>
    `<span dir="auto" data-value="${id}">${placeholders[id]}</span>`;
  return `<section class="sprint-card" aria-label="Sprint business card">
 <svg class="guilloche" viewBox="0 0 500 260" preserveAspectRatio="none" aria-hidden="true">
 ${Array.from({ length: 31 }, (_, i) => `<path d="M${125 + i * 5} 280 C${470 - i * 4} ${215 - i * 4} ${335 + i * 9} ${155 - i * 7} 546 ${-10 + i * 6}" />`).join("")}
 </svg>
 <div class="card-brand"><span class="logo-place">${icon("store", 28)}<img hidden alt="Business logo preview"></span>
 <span class="issuer"><img src="assets/sprint.svg" alt="">Sprint Katha</span></div>
 <div class="card-name">${text("name")}${text("type")}</div>
 <div class="card-lines">
 <div>${icon("user", 15)}${text("owner")}</div>
 <div>${icon("phone", 15)}${text("phone")}</div>
 <div class="address">${icon("map-pin", 15)}${text("address")}</div>
 <div class="code">${text("currency")}</div></div>
 </section>`;
}
export function mountSetup(host, brand) {
  host.innerHTML = `<div class="welcome-shell setup-shell">
 <div class="welcome-bar">${brand}<div class="top-actions">${themeButton()}<a class="back" href="#home">Skip setup${icon("arrow-right", 16)}</a></div></div>
 <main class="setup">
 <div class="setup-heading"><h1>Business setup</h1><span class="tag">Preview</span></div>
 ${businessCard()}
 <div class="setup-form">
 <div class="progress-head"><span aria-live="polite" id="step-counter"></span><span class="step-track">${steps.map(() => "<i></i>").join("")}</span></div>
 ${steps.map(field).join("")}
 <div class="entry-step review" hidden><h2>Your card is ready</h2><p>This preview won’t change your saved businesses.</p></div>
 <div class="step-actions"><button type="button" class="secondary" id="previous">${icon("arrow-left", 18)} Back</button>
 <button type="button" class="primary" id="next"><span>Next</span>${icon("arrow-right", 18)}</button>
 <a href="#home" class="primary" id="finish" hidden>Open demo dashboard ${icon("arrow-right", 17)}</a></div>
 </div>
 <p class="setup-hint">${icon("monitor", 15)}Your card is only visible during this preview.</p>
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
      ? "Review"
      : `Step ${step + 1} of ${steps.length}`;
    $("#next").hidden = done;
    $("#finish").hidden = !done;
    $("#next span").textContent = step === steps.length - 1 ? "Review" : "Next";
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
        id === "currency" ? value.slice(0, 3) : value || placeholders[id];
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
    $(".logo-drop strong").textContent = "Choose a logo";
    $("#logo-error").textContent = "";
  }
  remove.onclick = clearLogo;
  logo.onchange = () => {
    const file = logo.files[0];
    if (!file) return;
    clearLogo();
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      $("#logo-error").textContent = "Choose a PNG, JPG or WebP file.";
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
        $(".logo-drop strong").textContent = "Change logo";
      } catch {
        if (token === revision)
          $("#logo-error").textContent = "Choose another image.";
      }
    };
    reader.onerror = () =>
      ($("#logo-error").textContent = "Could not open this file.");
    reader.readAsDataURL(file);
  };
  move(0, false);
}
