import { firebaseConfig, firebaseIdentity } from "./firebase.js";
import { Problem, insertShop } from "./store.js";
import { newBusiness } from "../public/js/ledger.js";

const bytes = new TextEncoder();
export const hex = (data) =>
  Array.from(new Uint8Array(data), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
export const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async (text) =>
  hex(await crypto.subtle.digest("SHA-256", bytes.encode(text)));
const pkce = async (verifier) =>
  btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.digest("SHA-256", bytes.encode(verifier)),
      ),
    ),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
function requireValue(value, message, status = 400) {
  if (!value) throw new Problem(status, message);
}
const expired = "This request expired or was already used. Start again.";
const sessionOwner = `SELECT o.id,o.generation,o.email FROM sessions s JOIN owners o ON o.id=s.owner_id
  WHERE s.token=? AND s.generation=o.generation AND s.expires>?`;
const challengeId = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export function providers(env) {
  const firebase = firebaseConfig(env);
  const firebasePhone = !!firebase && env.FIREBASE_PHONE_ENABLED === "true";
  return {
    firebase,
    firebasePhone,
    google: !!firebase || !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    phone:
      firebasePhone ||
      !!(
        env.TWILIO_ACCOUNT_SID &&
        env.TWILIO_AUTH_TOKEN &&
        env.TWILIO_VERIFY_SERVICE_SID
      ),
  };
}
async function external(url, options) {
  try {
    const res = await fetch(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) return await res.json();
    if (res.status === 429)
      throw new Problem(429, "Provider limit reached. Please try later.");
  } catch (e) {
    if (e instanceof Problem) throw e;
  }
  throw new Problem(
    502,
    "The provider could not verify this request. Check your details or try later.",
  );
}
function twilio(env, endpoint, fields) {
  const {
    TWILIO_ACCOUNT_SID: sid,
    TWILIO_AUTH_TOKEN: token,
    TWILIO_VERIFY_SERVICE_SID: service,
  } = env;
  return external(
    "https://verify.twilio.com/v2/Services/" +
      encodeURIComponent(service) +
      "/" +
      endpoint,
    {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(sid + ":" + token) },
      body: new URLSearchParams(fields),
    },
  );
}

// Only verified provider identities can reach this point. A legacy email
// login is never automatically linked on the basis of a matching address.
async function identity(ctx, provider, subject, label, issuer, validAfter) {
  const { db, sql, user, hash, issue } = ctx;
  requireValue(
    typeof subject === "string" && subject.length > 0 && subject.length <= 255,
    "Missing verified identity.",
  );
  const existing = await sql(
    `SELECT o.id,o.generation FROM identities i JOIN owners o ON i.owner_id=o.id
    WHERE i.provider=? AND i.subject=?`,
    provider,
    subject,
  ).first();
  const link = (id) =>
    sql(
      "INSERT INTO identities(provider,subject,owner_id,label) VALUES(?,?,?,?)",
      provider,
      subject,
      id,
      label,
    );
  if (issuer) {
    requireValue(user && issuer === hash, "Sign in again before linking.", 403);
    requireValue(
      !existing || user.id === existing.id,
      "This sign-in is already in use.",
      409,
    );
    if (!existing) await link(user.id).run();
    return { linked: true };
  }
  requireValue(!user, "Sign out before switching accounts.", 409);
  if (existing) return issue(existing, [], false, validAfter);
  const email =
    provider === "phone" || (provider === "firebase" && !label.includes("@"))
      ? label + "@phone.sprint.invalid"
      : label;
  requireValue(
    !(await sql("SELECT id FROM owners WHERE email=?", email).first()),
    "This account already exists. Use your original sign-in method, then link the new method under Settings → Sign-in & devices.",
    409,
  );
  const owner = { id: crypto.randomUUID(), generation: 1 };
  const shop = newBusiness("My business", "Owner");
  return issue(
    owner,
    [
      sql(
        "INSERT INTO owners(id,email,password,recovery) VALUES(?,?,?,?)",
        owner.id,
        email,
        "!",
        "!",
      ),
      link(owner.id),
      ...insertShop(sql, owner.id, crypto.randomUUID(), shop),
    ],
    true,
  );
}

export async function access(ctx) {
  const { action, data, env, user, hash, db, sql, origin, issue, throttle } =
    ctx;
  const now = Date.now();
  const { id, secret } = data;
  const issuer = data.link ? hash : null;
  const start = async (kind, details, ttl, authorizer = null) => {
    const id = random(),
      secret = random();
    await db.batch([
      sql("DELETE FROM challenges WHERE expires<=?", now),
      sql(
        "INSERT INTO challenges(kind,id,proof,expires,issuer,details) VALUES(?,?,?,?,?,?)",
        kind,
        id,
        await digest(secret),
        now + ttl,
        authorizer,
        JSON.stringify(details),
      ),
    ]);
    return { id, secret, ttl };
  };
  async function take(kind, op = "DELETE FROM") {
    requireValue(challengeId(id) && challengeId(secret), expired);
    const row = await sql(
      `${op} challenges ${op === "UPDATE" ? "SET attempts=attempts+1" : ""}
      WHERE kind=? AND id=? AND proof=? AND expires>? AND attempts<5 RETURNING *`,
      kind,
      id,
      await digest(secret),
      now,
    ).first();
    requireValue(row, expired, 410);
    return { ...row, details: JSON.parse(row.details) };
  }
  if (action === "providers") return providers(env);
  if (action === "access-info") {
    requireValue(user, "Sign in first.", 401);
    const owner = await sql(
      "SELECT password FROM owners WHERE id=?",
      user.id,
    ).first();
    const identities = await sql(
      "SELECT provider,label FROM identities WHERE owner_id=?",
      user.id,
    ).run();
    const count = await sql(
      "SELECT count(*) AS n FROM sessions WHERE owner_id=? AND expires>?",
      user.id,
      now,
    ).first();
    return {
      ...providers(env),
      identities: identities.results,
      password: owner.password !== "!",
      devices: count.n,
    };
  }
  if (action === "revoke-others") {
    requireValue(user, "Sign in first.", 401);
    await db.batch([
      sql("DELETE FROM sessions WHERE owner_id=? AND token<>?", user.id, hash),
      sql("DELETE FROM challenges WHERE issuer=?", hash),
    ]);
    return { ok: true };
  }
  if (action === "pair-start") {
    requireValue(!user, "Sign out before connecting another account.");
    await throttle("qr:" + ctx.ip);
    const digits = String(
      crypto.getRandomValues(new Uint32Array(1))[0] % 1000000,
    ).padStart(6, "0");
    return { ...(await start("qr", { digits }, 120000)), digits };
  }
  if (action === "pair-approve" || action === "pair-inspect") {
    requireValue(user, "Sign in on your trusted device first.", 401);
    requireValue(challengeId(id), expired);
    const row = await sql(
      "SELECT details FROM challenges WHERE kind='qr' AND id=? AND expires>? AND issuer IS NULL",
      id,
      now,
    ).first();
    requireValue(row, expired, 410);
    const { digits } = JSON.parse(row.details);
    if (action === "pair-inspect") return { digits };
    requireValue(data.digits === digits, "Confirm the matching code.");
    requireValue(
      await sql(
        `UPDATE challenges SET issuer=? WHERE kind='qr' AND id=? AND expires>? AND issuer IS NULL RETURNING id`,
        hash,
        id,
        now,
      ).first(),
      expired,
      410,
    );
    return { ok: true };
  }
  if (
    action === "pair-status" ||
    action === "pair-finish" ||
    action === "pair-cancel"
  ) {
    requireValue(!user, "Already signed in.");
    if (action === "pair-cancel") {
      await take("qr");
      return { ok: true };
    }
    requireValue(challengeId(id) && challengeId(secret), expired);
    const row =
      action === "pair-finish"
        ? await take("qr")
        : await sql(
            "SELECT issuer FROM challenges WHERE kind='qr' AND id=? AND proof=? AND expires>?",
            id,
            await digest(secret),
            now,
          ).first();
    requireValue(row, expired, 410);
    if (!row.issuer && action === "pair-status") return { waiting: true };
    const owner =
      row.issuer && (await sql(sessionOwner, row.issuer, now).first());
    requireValue(owner, expired, 410);
    if (action === "pair-status")
      return {
        approved: true,
        account: owner.email.replace(/@phone\.sprint\.invalid$/, ""),
      };
    return issue(owner);
  }
  if (data.link) requireValue(user, "Sign in first.", 401);
  if (action === "firebase") {
    await throttle("firebase:" + ctx.ip, 30, 60);
    const { subject, label, ownerSubject, validAfter } = await firebaseIdentity(
      env,
      data.token,
    );
    // Exchange a recently issued ID token only once, including for linking.
    const key = await digest(data.token);
    await sql(
      "DELETE FROM challenges WHERE kind='firebase' AND expires<=?",
      now,
    ).run();
    const used = await sql(
      "INSERT OR IGNORE INTO challenges(kind,id,proof,expires,details) VALUES('firebase',?,'',?,'{}') RETURNING id",
      key,
      now + 360000,
    ).first();
    requireValue(used, "Please sign in again.", 401);
    if (ownerSubject) {
      requireValue(!user && !data.link, "Sign out before using Google.", 403);
      return ctx.issueOwner(ownerSubject);
    }
    return identity(ctx, "firebase", subject, label, issuer, validAfter);
  }
  if (action === "google-start" || action === "google-finish") {
    requireValue(
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
      "Google sign-in needs the site owner’s OAuth configuration.",
      503,
    );
    const redirect = origin + "/";
    if (action === "google-start") {
      await throttle("google:" + ctx.ip);
      const verifier = random();
      const state = await start(
        "google",
        { verifier, redirect },
        600000,
        issuer,
      );
      const params = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: redirect,
        response_type: "code",
        scope: "openid email",
        state: state.id,
        code_challenge: await pkce(verifier),
        code_challenge_method: "S256",
        prompt: "select_account",
      });
      return {
        ...state,
        url: "https://accounts.google.com/o/oauth2/v2/auth?" + params,
      };
    }
    const row = await take("google");
    requireValue(
      data.code && row.details.redirect === redirect,
      "Incorrect Google response.",
    );
    const token = await external("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        code: data.code,
        code_verifier: row.details.verifier,
        grant_type: "authorization_code",
        redirect_uri: redirect,
      }),
    });
    requireValue(token.access_token, "Missing Google authorization.");
    const info = await external(
      "https://openidconnect.googleapis.com/v1/userinfo",
      { headers: { Authorization: "Bearer " + token.access_token } },
    );
    requireValue(
      info.email_verified === true &&
        typeof info.email === "string" &&
        info.email.includes("@"),
      "Google email must be verified.",
    );
    return identity(
      ctx,
      "google",
      info.sub,
      info.email.toLowerCase(),
      row.issuer,
    );
  }
  if (action === "phone-start" || action === "phone-finish") {
    requireValue(
      env.TWILIO_ACCOUNT_SID &&
        env.TWILIO_AUTH_TOKEN &&
        env.TWILIO_VERIFY_SERVICE_SID,
      "SMS sign-in needs the site owner’s Twilio Verify configuration.",
      503,
    );
    if (action === "phone-start") {
      const phone = String(data.phone)
        .replace(/[\s()-]/g, "")
        .replace(/^(?:\+?92|0)?(3\d{9})$/, "+92$1");
      requireValue(
        /^\+923\d{9}$/.test(phone),
        "Enter a Pakistani mobile number, like 300 1234567.",
      );
      await throttle("phone:" + phone, 5, 20);
      const lock = await digest(phone);
      requireValue(
        await sql(
          `INSERT INTO challenges(kind,id,proof,expires,details) VALUES('cooldown',?,'',?,'{}')
        ON CONFLICT(kind,id) DO UPDATE SET expires=excluded.expires WHERE challenges.expires<=? RETURNING id`,
          lock,
          now + 60000,
          now,
        ).first(),
        "Please wait a minute before requesting another code.",
        429,
      );
      const result = await twilio(env, "Verifications", {
        To: phone,
        Channel: "sms",
      });
      requireValue(
        result.status === "pending" && result.sid,
        "Failed to send code.",
      );
      return start("phone", { phone, sid: result.sid }, 300000, issuer);
    }
    requireValue(/^\d{6}$/.test(data.code), "Enter six digits.");
    const row = await take("phone", "UPDATE");
    const { phone, sid } = row.details;
    const result = await twilio(env, "VerificationCheck", {
      VerificationSid: sid,
      Code: data.code,
    });
    requireValue(
      result.status === "approved" && result.to === phone && result.sid === sid,
      "Incorrect or expired code.",
    );
    requireValue(
      await sql(
        "DELETE FROM challenges WHERE kind='phone' AND id=? AND expires>? RETURNING id",
        id,
        Date.now(),
      ).first(),
      expired,
      410,
    );
    return identity(ctx, "phone", phone, phone, row.issuer);
  }
  throw new Problem(404, "Endpoint not found.");
}
