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
  return { subject, label: email.toLowerCase() };
}
