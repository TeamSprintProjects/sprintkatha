import { request } from "./session.js";

export const firebaseForm = (link = false) => `
<h1>${link ? "Link Firebase" : "Email sign-in"}</h1>
<p class="subtitle" id="firebase-message" role="status">${link ? "Use Google or a verified email to add Firebase to this account." : "Use your verified email and password."}</p>
<form class="firebase-form">
<label class="phone-label" for="fb-email">Email</label>
<div class="phone-field"><input type="email" name="email" id="fb-email" required maxlength="254" autocomplete="username"></div>
<div id="password-group">
<label class="phone-label" for="fb-password">Password</label>
<div class="phone-field"><input name="password" id="fb-password" type="password" required maxlength="128" autocomplete="current-password"></div>
</div>
<button class="choice phone" disabled>Sign in</button>
</form>
<div class="auth-links"><button class="link" data-mode="create">Create account</button><button class="link" data-mode="reset">Forgot password?</button></div>
${link ? '<button class="choice google" id="firebase-google" disabled>Link Google</button>' : '<a href="#email" class="back">Use an existing Sprint Katha password</a>'}`;

const messages = {
  "auth/invalid-credential": "Check your email and password.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/weak-password": "Choose a stronger password.",
  "auth/email-already-in-use":
    "This email is already registered. Try signing in.",
  "auth/too-many-requests": "Please wait before trying again.",
  "auth/popup-closed-by-user":
    "Google sign-in was cancelled. You can try again.",
  "auth/popup-blocked": "Allow popups for this site and try again.",
  "auth/unauthorized-domain": "This site needs to be authorized in Firebase.",
  "auth/operation-not-allowed":
    "This sign-in method is not enabled in Firebase.",
  "auth/network-request-failed": "Check your connection and try again.",
  "auth/invalid-verification-code": "Check the code and try again.",
};

export const authMessage = (e) =>
  messages[e.code] ||
  (e.code?.startsWith("auth/")
    ? "Could not sign in. Please try again."
    : e.message);

export async function client(config) {
  const sdk = await import("../vendor/firebase.js");
  sdk.prepare(config);
  return sdk;
}

export function mountFirebase(sdk, screen, proceed) {
  const link = screen === "firebase-link";
  const box = document.querySelector("#access-error");
  const form = document.querySelector(".firebase-form");
  const google = document.querySelector("#firebase-google");
  const message = document.querySelector("#firebase-message");
  const submit = form?.querySelector("button");
  const switches = document.querySelectorAll("[data-mode]");
  let mode = "sign-in";
  function switchMode(next) {
    mode = next;
    const reset = mode === "reset",
      create = mode === "create";
    box.textContent = "";
    form.password.value = "";
    form.password.disabled = reset;
    form.password.autocomplete = create ? "new-password" : "current-password";
    form.password.minLength = create ? 12 : 1;
    form.querySelector("#password-group").hidden = reset;
    submit.textContent = reset
      ? "Send reset email"
      : create
        ? "Create account"
        : link
          ? "Link email"
          : "Sign in";
    switches[0].textContent =
      create || reset ? "Back to sign in" : "Create account";
    switches[0].dataset.mode = create || reset ? "sign-in" : "create";
    switches[1].hidden = reset || create;
    message.textContent = create
      ? "Use at least 12 characters. Verify your email before signing in."
      : reset
        ? "Enter your email to receive a reset link."
        : link
          ? "Sign in to the Firebase account you want to link."
          : "Use your verified email and password.";
  }
  const buttons = [...switches, google, submit].filter(Boolean);
  function lock(busy) {
    for (const button of buttons) button.disabled = busy;
  }
  async function run(operation) {
    box.textContent = "";
    lock(true);
    try {
      const result = await operation();
      if (!box.isConnected) return;
      if (result.message) {
        switchMode("sign-in");
        message.textContent = result.message;
        return;
      }
      proceed(await request("firebase", { token: result.token, link }));
    } catch (err) {
      box.textContent = authMessage(err);
    } finally {
      lock(false);
    }
  }
  if (google) google.onclick = () => run(() => sdk.googleLogin());
  if (form) {
    switchMode(mode);
    for (const btn of switches)
      btn.onclick = () => switchMode(btn.dataset.mode);
    form.onsubmit = (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      run(() =>
        sdk.emailLogin(mode, form.email.value.trim(), form.password.value),
      );
    };
  }
  lock(false);
}
