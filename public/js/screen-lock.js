import { seal, openBackup } from "./encrypted.js";
import { preference } from "./session.js";
import { go } from "./ui.js";
// Privacy screen only. Browser storage remains accessible to this device's
// owner. This verifier is never a substitute for server authentication.
let current = "",
  last = Date.now(),
  overlay;
const read = () => JSON.parse(preference(current) || "null");
const secret = (pin) => "Sprint Katha privacy screen " + pin;
export function protect(state) {
  const next = "screen." + (state.user?.id || "guest");
  if (current === next) return;
  current = next;
  last = Date.now();
  cover();
}
function cover() {
  if (!current || overlay?.open || !read()) return;
  const el = (overlay = document.createElement("dialog"));
  el.setAttribute("aria-label", "Unlock Sprint Katha");
  el.innerHTML =
    '<form class="inner"><h2>Sprint Katha</h2><label>Device PIN<input type="password" inputmode="numeric" autocomplete="off" maxlength="12" required></label><button class="primary">Unlock</button><p role="alert"></p></form>';
  document.body.append(el);
  el.oncancel = (e) => e.preventDefault();
  el.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const pin = el.querySelector("input");
    const value = pin.value;
    pin.value = "";
    try {
      await openBackup(read(), secret(value));
      el.close();
      el.remove();
      last = Date.now();
    } catch {
      el.querySelector("p").textContent = "Incorrect PIN.";
    }
  };
  el.showModal();
}
if (typeof document !== "undefined") {
  for (const event of ["keydown", "pointerdown", "touchstart"])
    document.addEventListener(
      event,
      () => {
        if (!overlay?.open) last = Date.now();
      },
      true,
    );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cover();
  });
  setInterval(() => {
    if (current && Date.now() - last >= 300000) cover();
  }, 10000);
  document.addEventListener(
    "beforetoggle",
    (e) => {
      if (
        overlay?.open &&
        e.target !== overlay &&
        e.target.tagName === "DIALOG" &&
        e.newState === "open"
      )
        e.preventDefault();
    },
    true,
  );
}
export function privacy({ form, field, modal }) {
  const enabled = read(),
    attrs =
      'type="password" inputmode="numeric" pattern="[0-9]{6,12}" required autocomplete="off"';
  form(
    "Privacy screen",
    field(
      enabled ? "Current PIN" : "Choose a PIN (6–12 digits)",
      "password",
      attrs,
    ) + (enabled ? "" : field("Repeat PIN", "current", attrs)),
    enabled ? "Disable PIN" : "Enable PIN",
    async (d) => {
      if (enabled) await openBackup(enabled, secret(d.password));
      else if (d.password !== d.current) throw Error("PINs differ.");
      const value = enabled
        ? ""
        : JSON.stringify(await seal(true, secret(d.password)));
      preference(current, value);
      if (preference(current) !== value)
        throw Error("This device cannot save the setting.");
      modal.close();
      cover();
    },
    "Locks on reload, leaving the tab or five minutes of inactivity. This local screen does not encrypt browser storage. A forgotten PIN requires clearing this site's storage, including guest data. Back up first.",
    go("desk:privateExport", "Encrypted backup"),
  );
}
