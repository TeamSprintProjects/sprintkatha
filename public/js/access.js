import { hasGuestBooks } from "./link-guest.js";
import { tr } from "./language.js";
import { client, mountFirebase, authMessage } from "./firebase-access.js";
import { request, load } from "./session.js";
import { esc, icon } from "./ui.js";
const $ = (selector) => document.querySelector(selector);
export async function qr(canvas, text) {
  const { default: make } = await import("../vendor/qr.js");
  make.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));
  const code = make(0, "M");
  code.addData(text);
  code.make();
  const n = code.getModuleCount(),
    scale = 8;
  canvas.width = canvas.height = (n + 8) * scale;
  const c = canvas.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = "#101119";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (code.isDark(y, x))
        c.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
}
export function pairingId(text) {
  const prefix = location.origin + "/#approve/";
  return text.startsWith(prefix) &&
    /^[a-f0-9]{64}$/.test(text.slice(prefix.length))
    ? text.slice(prefix.length)
    : null;
}
function proceed(result) {
  if (typeof BroadcastChannel === "function")
    new BroadcastChannel("sk-session").postMessage("session");
  history.replaceState(
    null,
    "",
    result.owner
      ? "#owner"
      : result.linked
        ? "#settings"
        : result.created && !hasGuestBooks()
          ? "#setup"
          : "#home",
  );
  location.reload();
}
export async function startGoogle(link = false) {
  const { url, id, secret } = await request("google-start", { link });
  sessionStorage.setItem("sk.oauth", JSON.stringify({ id, secret }));
  location.assign(url);
}
export async function callback(query) {
  const state = JSON.parse(sessionStorage.getItem("sk.oauth") || "null");
  sessionStorage.removeItem("sk.oauth");
  if (!state || state.id !== query.get("state") || !query.get("code"))
    throw Error("Google sign-in was cancelled or expired. Try again.");
  proceed(
    await request("google-finish", { ...state, code: query.get("code") }),
  );
}

// Used only on password-only installations. Production Firebase auth
// never falls back to password verification by the local server.
function passwordLogin(form, box, fail) {
  const submit = form.querySelector("button");
  const [create, reset] = document.querySelectorAll(".signin [data-mode]");
  const extra = document.createElement("div");
  submit.before(extra);
  let action;
  function field(name, label, attrs) {
    return (
      '<label class="phone-label">' +
      esc(tr(label)) +
      '<span class="phone-field"><input required name="' +
      name +
      '" ' +
      attrs +
      "></span></label>"
    );
  }
  function mode(next) {
    action = next;
    const login = next === "login",
      signup = next === "signup";
    box.textContent = "";
    form.password.value = "";
    form.password.minLength = 12;
    form.password.autocomplete = login ? "current-password" : "new-password";
    extra.innerHTML = login
      ? ""
      : signup
        ? field("owner", "Your name", 'maxlength="48"') +
          field("name", "Business name", 'maxlength="48"') +
          field("amount", "Opening cash (Rs)", 'inputmode="decimal" value="0"')
        : field("code", "Recovery code", 'maxlength="64" autocomplete="off"');
    submit.textContent = tr(
      login ? "Sign in" : signup ? "Create account" : "Reset password",
    );
    document.querySelector(".signin h1").textContent = submit.textContent;
    document.querySelector("#firebase-message").textContent = tr(
      login
        ? "Open your businesses on this device."
        : signup
          ? "Use a password with 12 to 128 characters."
          : "Use the private code you saved when you set your password.",
    );
    create.textContent = tr(login ? "Create account" : "Back to sign in");
    reset.hidden = !login;
  }
  mode("login");
  create.onclick = () => mode(action === "login" ? "signup" : "login");
  reset.onclick = () => mode("reset");
  submit.disabled = false;
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = create.disabled = reset.disabled = true;
    try {
      const result = await request(
        action,
        Object.fromEntries(new FormData(form)),
      );
      if (!box.isConnected) return;
      if (!result.recovery) return proceed(result);
      const panel = document.querySelector(".signin");
      panel.innerHTML =
        "<h1>" +
        esc(tr("Save your recovery code")) +
        '</h1><p class="subtitle">' +
        esc(
          tr(
            "Store this code somewhere private. You’ll need it to reset your password. It’s shown only once.",
          ),
        ) +
        '</p><code class="recovery"></code><button class="choice phone">' +
        esc(tr("I’ve saved my code")) +
        "</button>";
      panel.querySelector("code").textContent = result.recovery;
      panel.querySelector("button").onclick = () => proceed(result);
    } catch (e) {
      fail(e);
    } finally {
      submit.disabled = create.disabled = reset.disabled = false;
    }
  };
}

let stop = () => {};
export function leaveAccess() {
  stop();
  stop = () => {};
}
export async function activate(screen, query) {
  const form = $(".signin form"),
    box = $("#access-error");
  const fail = (e) => {
    if (!box?.isConnected) return;
    if (screen === "google" || screen === "oauth")
      $(".signin .subtitle").textContent = tr(
        "Could not finish Google sign-in.",
      );
    box.textContent = authMessage(e);
  };
  try {
    if (screen === "oauth") {
      await callback(query);
      return;
    }
    if (screen === "login") {
      const current = await load();
      if (!box.isConnected) return;
      if (current.owner) {
        location.replace("#owner");
        return;
      }
      if (current.user) {
        location.replace("#home");
        return;
      }
    }
    const accounts = [
      "login",
      "email",
      "google",
      "phone",
      "link-phone",
      "firebase-email",
      "firebase-create",
      "firebase-reset",
      "firebase-link",
    ];
    const config = accounts.includes(screen)
      ? await request("providers", {})
      : {};
    if (!box?.isConnected) return;
    if (screen === "email") {
      if (config.firebase) {
        location.replace("#firebase-email");
        return;
      }
      return passwordLogin(form, box, fail);
    }
    if (screen === "login") {
      const google = $(".signin .google");
      if (!config.google) google.hidden = true;

      if (config.firebase) {
        $(".signin a[href='#email']").href = "#firebase-email";
        // Keep the popup in the click event, including on mobile Safari.
        const sdk = await client(config.firebase);
        if (!box.isConnected) return;
        google.onclick = async (event) => {
          event.preventDefault();
          if (google.ariaBusy === "true") return;
          google.ariaBusy = "true";
          box.textContent = "";
          try {
            const { token } = await sdk.googleLogin();
            if (box.isConnected && token)
              proceed(await request("firebase", { token }));
          } catch (e) {
            fail(e);
          } finally {
            google.ariaBusy = "false";
          }
        };
      }
      return;
    }
    if (
      screen === "firebase-email" ||
      screen === "firebase-create" ||
      screen === "firebase-reset" ||
      screen === "firebase-link" ||
      (screen === "google" && config.firebase)
    ) {
      if (!config.firebase) throw Error("Firebase sign-in is unavailable.");
      if (screen === "google") {
        $(".signin .subtitle").textContent = tr(
          "Choose a Google account to continue.",
        );
        box.insertAdjacentHTML(
          "beforebegin",
          '<button class="choice google" id="firebase-google" disabled>' +
            tr("Continue with Google") +
            "</button>",
        );
      }
      const sdk = await client(config.firebase);
      if (box.isConnected) mountFirebase(sdk, screen, proceed);
      return;
    }
    if (screen === "google") {
      await startGoogle();
      return;
    }
    if (screen === "phone" || screen === "link-phone") {
      const link = screen === "link-phone";
      if (!config.phone) {
        form.hidden = true;
        $(".signin .subtitle").textContent = tr(
          "This service is currently unavailable. Please sign in with Google or email, or use a QR code.",
        );
        box.insertAdjacentHTML(
          "beforebegin",
          '<div class="methods"><a class="choice phone" href="#login">' +
            tr("Back to sign in") +
            "</a></div>",
        );
        return;
      }
      form.hidden = false;
      $(".signin .subtitle").textContent = tr(
        "We’ll send a verification code by SMS. Carrier charges may apply.",
      );
      const sdk = config.firebasePhone ? await client(config.firebase) : null;
      let proof;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const button = form.querySelector("button");
        if (button.disabled) return;
        button.disabled = true;
        box.textContent = "";
        try {
          if (proof) {
            if (sdk) {
              const { token } = await proof(form.code.value);
              return proceed(await request("firebase", { token, link }));
            }
            const auth = await request("phone-finish", {
              ...proof,
              code: form.code.value,
            });
            return proceed(auth);
          }
          const phone = form.phone.value;
          if (sdk) {
            const captcha = document.createElement("div");
            form.append(captcha);
            try {
              proof = await sdk.phoneStart(phone, captcha);
            } finally {
              captcha.remove();
            }
          } else proof = await request("phone-start", { phone, link });
          if (!form.isConnected) return;
          form.innerHTML =
            `<label class="phone-label" for="sms">${tr("6-digit code sent to")} ` +
            esc(phone) +
            "</label>" +
            '<div class="phone-field"><input id="sms" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required maxlength="6"></div>' +
            '<button class="choice phone">' +
            tr("Verify number") +
            `</button><button type="button" class="link" id="again" disabled>${tr("Resend in 60s")}</button>`;
          form.code.focus();
          let seconds = 60;
          const again = $("#again");
          again.onclick = () => location.reload();
          const timer = setInterval(() => {
            if (!--seconds || !form.isConnected) {
              clearInterval(timer);
              again.disabled = false;
              again.textContent = tr("Request another code");
              return;
            }
            again.textContent = tr("Resend in") + " " + seconds + tr("s");
          }, 1000);
          stop = () => clearInterval(timer);
        } catch (e) {
          fail(e);
        } finally {
          button.disabled = false;
        }
      };
      return;
    }
    if (screen === "device") {
      const canvas = $("#device-qr");
      const { id, secret, digits, ttl } = await request("pair-start", {});
      if (!canvas.isConnected) return;
      const credentials = { id, secret };
      let closed = false,
        timer;
      stop = () => {
        closed = true;
        clearTimeout(timer);
        request("pair-cancel", credentials).catch(() => {});
      };
      await qr(canvas, location.origin + "/#approve/" + id);
      if (closed) return;
      $("#compare").textContent = digits;
      const expires = Date.now() + ttl;
      const poll = async () => {
        if (closed) return;
        try {
          const seconds = Math.ceil((expires - Date.now()) / 1000);
          if (seconds < 1) throw Error("Code expired. Start again.");
          $("#pair-status").textContent =
            tr("Waiting for approval ·") + " " + seconds + tr("s");
          const result = await request("pair-status", credentials);
          if (closed) return;
          if (result.approved) {
            canvas.hidden = true;
            $("#pair-status").textContent =
              tr("Approved for") + " " + result.account;
            const finish = $("#pair-finish");
            finish.hidden = false;
            finish.onclick = async () => {
              finish.disabled = true;
              try {
                proceed(await request("pair-finish", credentials));
              } catch (e) {
                fail(e);
                finish.disabled = false;
              }
            };
          } else timer = setTimeout(poll, 2000);
        } catch (e) {
          if (!closed) {
            canvas.hidden = true;
            $("#pair-status").textContent = "";
            fail(e);
          }
        }
      };
      poll();
      return;
    }
  } catch (e) {
    fail(e);
  }
}
export const phoneScreen = (
  link = false,
) => `<h1>${link ? tr("Link mobile number") : tr("Phone sign-in")}</h1>
<p class="subtitle" role="status">${tr("Checking availability…")}</p>
<form hidden><label class="phone-label" for="mobile-number">${tr("Mobile number")}</label>
<div class="phone-field"><span>+92</span><input id="mobile-number" type="tel" name="phone" autocomplete="tel-national" inputmode="tel" placeholder="${tr("Mobile number")}" maxlength="18" required></div>
<button class="choice phone">${tr("Send code")} ${icon("arrow-right", 18)}</button></form>`;
export const deviceScreen = () => `<h1>${tr("Connect this device")}</h1>
<p class="subtitle">${tr("On your signed-in phone, open Sprint Camera and scan this QR. Compare the six digits before approving.")}</p>
<canvas class="scan-qr" id="device-qr" aria-label="${tr("One-time sign-in QR")}"></canvas>
<strong class="compare" id="compare"></strong><p id="pair-status" role="status"></p>
<button class="choice phone" id="pair-finish" hidden>${tr("Sign in on this device")}</button>
<button class="link" id="refresh-pair" type="button">${tr("Get a new code")}</button>`;
