// This file is bundled into the site's vendor directory during npm run build.
import { initializeApp } from "@firebase/app";
import {
  initializeAuth,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
} from "@firebase/auth";

let auth;
export function prepare(config) {
  auth ??= initializeAuth(initializeApp(config), {
    persistence: inMemoryPersistence,
  });
}
async function complete(operation, create = false) {
  try {
    const { user } = await operation;
    if (create || (!user.emailVerified && user.email)) {
      await sendEmailVerification(user, {
        url: location.origin + "/#firebase-email",
      });
      return {
        sent: "verify",
      };
    }
    return { token: await user.getIdToken() };
  } finally {
    await signOut(auth);
  }
}

export function googleLogin() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return complete(
    signInWithPopup(auth, provider, browserPopupRedirectResolver),
  );
}
export async function emailLogin(mode, email, password) {
  if (mode === "reset") {
    try {
      await sendPasswordResetEmail(auth, email, {
        url: location.origin + "/#firebase-email",
      });
    } catch (e) {
      if (!["auth/user-not-found", "auth/user-disabled"].includes(e.code))
        throw e;
    }
    return { sent: "reset" };
  }
  return mode === "create"
    ? complete(createUserWithEmailAndPassword(auth, email, password), true)
    : complete(signInWithEmailAndPassword(auth, email, password));
}
export async function phoneStart(phone, container) {
  const number = phone
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+?92|0)?(3\d{9})$/, "+92$1");
  if (!/^\+923\d{9}$/.test(number))
    throw Error("Enter a Pakistani mobile number.");
  const verifier = new RecaptchaVerifier(auth, container, {
    size: "invisible",
  });
  try {
    const confirmation = await signInWithPhoneNumber(auth, number, verifier);
    return (code) => complete(confirmation.confirm(code));
  } finally {
    verifier.clear();
  }
}
