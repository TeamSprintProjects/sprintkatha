import { createRemoteJWKSet, jwtVerify, errors } from "jose";
import { Problem } from "./store.js";

// Publish only the web app identifiers. Never echo the full Pages environment.
export function firebaseConfig(env) {
  try {
    const { projectId, apiKey, appId, authDomain } = JSON.parse(
      env.FIREBASE_WEB_CONFIG || "null",
    );
    if (
      !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId || "") ||
      authDomain !== projectId + ".firebaseapp.com" ||
      typeof appId !== "string" ||
      !appId ||
      typeof apiKey !== "string" ||
      !apiKey
    )
      return null;
    return { projectId, apiKey, appId, authDomain };
  } catch {
    return null;
  }
}

const keys = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

export async function firebaseIdentity(env, token) {
  const config = firebaseConfig(env);
  if (!config) throw new Problem(503, "Firebase sign-in is unavailable.");
  const invalid = new Problem(401, "Please sign in to Firebase again.");
  if (typeof token !== "string" || !token || token.length > 4000) throw invalid;
  const { projectId } = config;
  let claims;
  try {
    const result = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      issuer: "https://securetoken.google.com/" + projectId,
      audience: projectId,
      requiredClaims: ["exp", "iat", "auth_time", "sub"],
      maxTokenAge: "5m",
      clockTolerance: 5,
    });
    claims = result.payload;
  } catch (err) {
    if (err instanceof errors.JOSEError && !(err instanceof errors.JWKSTimeout))
      throw invalid;
    throw new Problem(503, "Unable to verify Firebase sign-in. Please retry.");
  }
  const now = Date.now() / 1000;
  const { sub, auth_time, email, firebase, phone_number } = claims;
  if (
    claims.aud !== projectId ||
    firebase?.tenant ||
    typeof sub !== "string" ||
    !sub ||
    sub.length > 128 ||
    !Number.isInteger(auth_time) ||
    auth_time > now + 5 ||
    auth_time < now - 300
  )
    throw invalid;
  const subject = projectId + "/" + sub;
  if (firebase?.sign_in_provider === "phone") {
    if (
      env.FIREBASE_PHONE_ENABLED !== "true" ||
      typeof phone_number !== "string" ||
      !/^\+923\d{9}$/.test(phone_number)
    )
      throw invalid;
    return { subject, label: phone_number };
  }
  if (
    !["password", "google.com"].includes(firebase?.sign_in_provider) ||
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.toLowerCase().endsWith("@phone.sprint.invalid")
  )
    throw invalid;
  if (claims.email_verified !== true)
    throw new Problem(403, "Verify your email before signing in.");
  const label = email.toLowerCase();
  if (label === env.OWNER_GOOGLE_EMAIL?.trim().toLowerCase()) {
    return {
      subject,
      label,
      ownerSubject: await confirmOwner(env, token, claims),
    };
  }
  if (firebase.sign_in_provider === "password") {
    const account = await lookupAccount(config, token, claims, invalid);
    const since = Math.max(
      Number(account.validSince || 0) * 1000,
      Number(account.passwordUpdatedAt || 0),
    );
    if (!Number.isFinite(since) || since < 0 || since > Date.now() + 5000)
      throw invalid;
    return { subject, label, validAfter: Math.trunc(since) };
  }
  return { subject, label };
}

// An email on its own never grants access. Check the specific Google account
// behind this fresh Firebase login against the live Firebase provider record.
async function confirmOwner(env, token, claims) {
  const config = firebaseConfig(env);
  const expected = env.OWNER_GOOGLE_EMAIL?.trim().toLowerCase();
  const google = claims.firebase?.identities?.["google.com"];
  const denied = new Problem(403, "Please sign in again with Google.");
  if (
    !expected ||
    !config ||
    claims.email?.toLowerCase() !== expected ||
    claims.firebase?.sign_in_provider !== "google.com" ||
    !Array.isArray(google) ||
    google.length !== 1 ||
    !google[0] ||
    Date.now() / 1000 - claims.auth_time > 120
  )
    throw denied;
  const account = await lookupAccount(config, token, claims, denied);
  const provider = account.providerUserInfo?.find(
    (p) => p.providerId === "google.com",
  );
  if (
    !provider ||
    provider.rawId !== google[0] ||
    provider.email?.toLowerCase() !== expected
  )
    throw denied;
  return google[0];
}

async function lookupAccount(config, token, claims, denied) {
  let account;
  try {
    const response = await fetch(
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
        encodeURIComponent(config.apiKey),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) throw denied;
    account = (await response.json()).users?.[0];
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(503, "Could not confirm the account. Please try again.");
  }
  if (
    !account ||
    account.disabled ||
    account.localId !== claims.sub ||
    account.emailVerified !== true ||
    account.email?.toLowerCase() !== claims.email.toLowerCase() ||
    (account.validSince && Number(account.validSince) > claims.auth_time)
  )
    throw denied;
  return account;
}
