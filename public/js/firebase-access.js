import { tr } from "./language.js";
import { request } from "./session.js";

export const firebaseForm = (link = false) => `
<h1>${link ? tr("Link Firebase") : tr("Email sign-in")}</h1>
<p class="subtitle" id="firebase-message" role="status">${link ? tr("Use Google or a verified email to add Firebase to this account.") : tr("Use your verified email and password.")}</p>
<form class="firebase-form" method="post">
<label class="phone-label" for="fb-email">${tr("Email")}</label>
<div class="phone-field"><input type="email" name="email" id="fb-email" required maxlength="254" autocomplete="username"></div>
<div id="password-group">
<label class="phone-label" for="fb-password">${tr("Password")}</label>
<div class="phone-field"><input name="password" id="fb-password" type="password" required maxlength="128" autocomplete="current-password"></div>
</div>
<button class="choice phone" disabled>${tr("Sign in")}</button>
</form>
<div class="auth-links"><button class="link" data-mode="create">${tr("Create account")}</button><button class="link" data-mode="reset">${tr("Forgot password?")}</button></div>
${link ? `<button class="choice google" id="firebase-google" disabled>${tr("Link Google")}</button>` : ""}`;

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
  tr(
    messages[e.code] ||
      (e.code?.startsWith("auth/")
        ? "Could not sign in. Please try again."
        : e.message),
  );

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
  const switches = document.querySelectorAll(".signin [data-mode]");
  const heading = document.querySelector(".signin h1");
  let mode = "sign-in";
  function switchMode(next) {
    mode = next;
    const reset = mode === "reset",
      create = mode === "create";
    box.textContent = "";
    heading.textContent = reset
      ? tr("Reset password")
      : create
        ? tr("Create account")
        : link
          ? tr("Link Firebase")
          : tr("Email sign-in");
    form.password.value = "";
    form.password.disabled = reset;
    form.password.autocomplete = create ? "new-password" : "current-password";
    form.password.minLength = create ? 12 : 1;
    form.querySelector("#password-group").hidden = reset;
    submit.textContent = reset
      ? tr("Send reset email")
      : create
        ? tr("Create account")
        : link
          ? tr("Link email")
          : tr("Sign in");
    switches[0].textContent =
      create || reset ? tr("Back to sign in") : tr("Create account");
    switches[0].dataset.mode = create || reset ? "sign-in" : "create";
    switches[1].hidden = reset || create;
    message.textContent = create
      ? tr(
          "Use at least 12 characters. We’ll send a verification link before you can sign in.",
        )
      : reset
        ? tr(
            "Verify ownership of your email with a one-time link. You’ll choose a new password after opening it.",
          )
        : link
          ? tr("Sign in to the Firebase account you want to link.")
          : tr("Use your verified email and password.");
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
      if (result.sent) {
        const reset = result.sent === "reset";
        form.password.value = "";
        form.hidden = true;
        switches[0].parentElement.hidden = true;
        if (google) google.hidden = true;
        heading.textContent = reset
          ? tr("Check your inbox")
          : tr("Verify your email");
        message.textContent = reset
          ? tr(
              "If this address has an account, open the one-time link we sent to",
            ) +
            " " +
            form.email.value.trim() +
            " " +
            tr("and set a new password. Then return here to sign in.")
          : tr("Open the verification link sent to") +
            " " +
            form.email.value.trim() +
            tr(". After confirmation, come back here and sign in.");
        const panel = document.createElement("div");
        panel.className = "methods";
        panel.innerHTML = `<button class="choice phone">${tr("Back to sign in")}</button><p class="subtitle"></p>`;
        panel.querySelector("p").textContent = reset
          ? tr(
              "Check spam if the message is missing. After signing in, use Settings → Sign-in & devices to sign out other devices.",
            )
          : tr(
              "Check your spam folder. To request another link, sign in again with the same email and password.",
            );
        panel.querySelector("button").onclick = () => {
          panel.remove();
          form.hidden = false;
          switches[0].parentElement.hidden = false;
          if (google) google.hidden = false;
          switchMode("sign-in");
          form.password.focus();
        };
        message.after(panel);
        heading.focus();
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
    switchMode(
      screen === "firebase-create"
        ? "create"
        : screen === "firebase-reset"
          ? "reset"
          : mode,
    );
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
