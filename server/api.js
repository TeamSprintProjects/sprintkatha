import { teamReads } from "./team.js";
import { statement, catalog } from "./statement.js";
import { operation } from "./operations.js";
import { reads, resources, exportData } from "./resources.js";
import { grant, issueOwner, ownerRead } from "./owner.js";
import { access, random, digest, hex } from "./access.js";
import { createShop } from "../public/js/commands.js";
import {
  insertShop,
  Problem,
  snapshot,
  stale,
  validate,
  rememberShop,
} from "./store.js";

const utf8 = new TextEncoder();
const lifetime = 7 * 86400;
const invalid = () => new Problem(401, "Sign in again to access your records.");
export const limit = 1500000;
async function passwordHash(
  password,
  salt = crypto.randomUUID(),
  iterations = 600000,
) {
  const key = await crypto.subtle.importKey(
    "raw",
    utf8.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: utf8.encode(salt), hash: "SHA-256", iterations },
    key,
    256,
  );
  return [iterations, salt, hex(bits)].join(":");
}
async function matches(password, hash) {
  if (hash === "!") return false;
  const [rounds, salt] = hash.split(":");
  const actual = await passwordHash(password, salt, Number(rounds));
  let diff = 0;
  for (let i = 0; i < actual.length; i++)
    diff |= actual.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0 && actual.length === hash.length;
}
async function rateLimit(db, sql, ip, email, perAccount = 15, perAddress = 60) {
  const now = Date.now(),
    expiry = now + 900000;
  const bucket = async (value) =>
    sql(
      `INSERT INTO attempts VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits`,
      await digest(value),
      expiry,
    );
  const [, , address, account] = await db.batch([
    sql("DELETE FROM attempts WHERE expires<=?", now),
    sql("DELETE FROM sessions WHERE expires<=?", now),
    await bucket("ip:" + ip),
    await bucket("email:" + email),
  ]);
  if (
    address.results[0].hits > perAddress ||
    account.results[0].hits > perAccount
  )
    throw new Problem(429, "Too many attempts. Try again in 15 minutes.");
}
function credentials(data) {
  const email =
    typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Problem(400, "Enter a valid email address.");
  if (
    typeof data.password !== "string" ||
    data.password.length < 12 ||
    data.password.length > 128
  )
    throw new Problem(400, "Use a password with 12 to 128 characters.");
  if (email.endsWith("@phone.sprint.invalid"))
    throw new Problem(400, "Use phone sign-in.");
  return email;
}
async function auth(db, sql, ip, action, data, session) {
  const email = credentials(data);
  await rateLimit(db, sql, ip, email);
  let user = await sql("SELECT * FROM owners WHERE email=?", email).first();
  const writes = [];
  let recovery;
  if (action === "signup") {
    const shop = validate(() => createShop(data));
    if (user)
      throw new Problem(
        409,
        "This email is already registered. Try signing in.",
      );
    user = { id: crypto.randomUUID(), email, generation: 1 };
    recovery = random();
    writes.push(
      sql(
        "INSERT INTO owners(id,email,password,recovery) VALUES(?,?,?,?)",
        user.id,
        email,
        await passwordHash(data.password),
        await digest(recovery),
      ),
      ...insertShop(sql, user.id, crypto.randomUUID(), shop),
    );
  } else if (action === "login") {
    const valid = await matches(
      data.password,
      user?.password || "600000:unknown:" + "0".repeat(64),
    );
    if (!user || !valid) throw new Problem(401, "Incorrect email or password.");
  } else {
    if (action === "reset") {
      if (
        !user ||
        typeof data.code !== "string" ||
        (await digest(data.code.trim())) !== user.recovery
      )
        throw new Problem(400, "Check your email and recovery code.");
    } else if (
      !user ||
      session?.id !== user.id ||
      typeof data.current !== "string" ||
      !(await matches(data.current, user.password))
    ) {
      throw new Problem(400, "Check your current password.");
    }
    recovery = random();
    writes.push(
      sql(
        `UPDATE owners SET password=?,recovery=?,
      generation=CASE WHEN generation=? THEN generation+1 ELSE 0 END WHERE id=?`,
        await passwordHash(data.password),
        await digest(recovery),
        user.generation,
        user.id,
      ),
      sql("DELETE FROM sessions WHERE owner_id=?", user.id),
    );
    user.generation++;
  }
  const token = random();
  writes.push(
    sql(
      "INSERT INTO sessions VALUES(?,?,?,?)",
      await digest(token),
      user.id,
      user.generation,
      Date.now() + lifetime * 1000,
    ),
  );
  await db.batch(writes);
  return {
    token,
    body: { ...(await snapshot(db, sql, user, "", -1)), recovery },
  };
}
async function body(request, max) {
  if (Number(request.headers.get("content-length")) > max)
    throw new Problem(413, "Request too large.");
  if (!request.body) throw new Problem(400, "Missing request.");
  const reader = request.body.getReader(),
    decoder = new TextDecoder();
  let size = 0,
    value = "";
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > max) throw new Problem(413, "Request too large.");
    value += decoder.decode(part.value, { stream: true });
  }
  const data = validate(() => JSON.parse(value + decoder.decode()));
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Problem(400, "Check your request.");
  return data;
}

export async function handle(request, db, ip, env = {}) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  });
  const requestId = crypto.randomUUID();
  headers.set("X-Request-ID", requestId);
  const reply = (data, status = 200) => {
    if (versioned) {
      const ok = status < 400;
      data = {
        success: ok,
        data: ok ? data.data : null,
        message: ok ? "OK" : data.error,
        meta: { requestId, ...data.meta },
      };
    }
    return Response.json(data, { status, headers });
  };
  const url = new URL(request.url),
    action = url.pathname.slice(5);
  const versioned = action.startsWith("v1/"),
    resource = action.slice(3);
  const local =
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const name = local ? "sk_session" : "__Host-sk_session";
  function cookie(token, ttl = lifetime) {
    headers.set(
      "Set-Cookie",
      name +
        "=" +
        token +
        "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
        (token ? ttl : 0) +
        (local ? "" : "; Secure"),
    );
  }
  try {
    if (!db)
      throw new Problem(
        503,
        "Account storage is not configured. Connect the DB binding.",
      );
    const sql = (query, ...args) => db.prepare(query).bind(...args);
    const write = request.method === "POST";
    if (
      write &&
      (request.headers.get("origin") !== url.origin ||
        request.headers.get("content-type")?.split(";")[0] !==
          "application/json")
    )
      throw new Problem(403, "Use the Sprint Katha website to submit changes.");
    if (
      versioned &&
      !(
        write
          ? [
              "commands",
              "backups",
              "exports",
              "draft-key",
              "team-export",
              "select-shop",
            ]
          : [...reads, ...teamReads]
      ).includes(resource)
    )
      throw new Problem(404, "Resource not available.");
    if (env.SK_PREVIEW_LOCK === "true" && write && action !== "providers")
      throw new Problem(403, "Sign-in is disabled on this preview.");
    if (
      !write &&
      (request.method !== "GET" || (action !== "state" && !versioned))
    )
      throw new Problem(405, "Method not available.");
    const token = request.headers
      .get("cookie")
      ?.split(/;\s*/)
      .find((x) => x.startsWith(name + "="))
      ?.slice(name.length + 1);
    const hash = token ? await digest(token) : "";
    const privileged = token?.startsWith("owner.")
      ? await grant(sql, env, url.origin, hash)
      : null;
    if (privileged) {
      if (versioned) throw new Problem(403, "Use a business account.");
      if (!write)
        return reply({ user: null, owner: true, expires: privileged.expires });
      if (action === "logout") {
        await db.batch([
          sql("DELETE FROM owner_sessions WHERE token_hash=?", hash),
          sql(
            "INSERT INTO owner_activity(occurred,actor,action) VALUES(?,?,'logout')",
            Date.now(),
            privileged.actor,
          ),
        ]);
        cookie("");
        return reply({ user: null });
      }
      if (action !== "owner")
        throw new Problem(403, "Sign out before switching accounts.");
      const data = await body(request, 4096);
      return reply(await ownerRead({ db, sql, data, access: privileged }));
    }
    if (action === "owner") throw new Problem(403, "Access unavailable.");
    const user = hash
      ? await sql(
          `SELECT o.id,o.email FROM owners o JOIN sessions s ON s.owner_id=o.id
      WHERE s.token=? AND s.expires>? AND s.generation=o.generation`,
          hash,
          Date.now(),
        ).first()
      : null;
    if (write && ["catalog", "statement"].includes(action) && !user)
      throw invalid();
    if (write && action === "catalog") {
      const input = await body(request, 4096);
      await rateLimit(
        db,
        sql,
        "catalog:" + ip,
        "catalog:" + String(input.shop).slice(0, 64),
        1200,
        180,
      );
      return reply(await catalog(db, sql, input));
    }
    if (write && action === "statement") {
      const input = await body(request, 4096);
      await rateLimit(
        db,
        sql,
        "portal:" + ip,
        "statement:" +
          String(input.shop).slice(0, 64) +
          ":" +
          String(input.id).slice(0, 12),
        60,
        120,
      );
      return reply(await statement(db, sql, input));
    }
    if (versioned) {
      if (!user) throw invalid();
      const ctx = { db, sql, user, hash, requestId };
      if (!write)
        return reply(await resources(ctx, resource, url.searchParams));
      if (url.search) throw new Problem(400, "Unexpected query parameters.");
      const data = await body(request, resource === "commands" ? limit : 4096);
      if (resource === "select-shop") {
        if (data.user !== user.id)
          throw new Problem(403, "Check your signed-in account.");
        if (
          typeof data.shop !== "string" ||
          Object.keys(data).some((k) => !["user", "shop"].includes(k))
        )
          throw new Problem(400, "Choose a business.");
        const selected = await rememberShop(sql, user.id, data.shop).first();
        if (!selected) throw new Problem(404, "Business not found.");
        return reply({ data: selected });
      }
      if (resource === "commands") {
        const saved = await operation(
          db,
          sql,
          user,
          data,
          request.headers.get("Idempotency-Key"),
          requestId,
          false,
          hash,
        );
        headers.set("X-Request-ID", saved.requestId);
        return reply({ data: saved, meta: { requestId: saved.requestId } });
      }
      return reply({ data: await exportData(ctx, resource, data) });
    }
    if (!write) {
      if (!user) return reply({ user: null });
      const revision = Number(url.searchParams.get("revision") ?? -1);
      if (!Number.isSafeInteger(revision))
        throw new Problem(400, "Invalid revision.");
      return reply(
        await snapshot(
          db,
          sql,
          user,
          url.searchParams.get("shop") || "",
          revision,
        ),
      );
    }
    if (action === "logout") {
      await sql("DELETE FROM sessions WHERE token=?", hash).run();
      cookie("");
      return reply({ user: null });
    }
    const data = await body(request, action === "command" ? limit : 4096);
    if (["signup", "login", "reset", "password"].includes(action)) {
      if (env.FIREBASE_WEB_CONFIG || env.OWNER_GOOGLE_EMAIL)
        throw new Problem(
          403,
          "Use verified email sign-in or the reset link sent to your inbox.",
        );
      const result = await auth(db, sql, ip, action, data, user);
      cookie(result.token);
      return reply(result.body);
    }
    if (action === "command") {
      if (!user) throw invalid();
      const key = request.headers.get("Idempotency-Key");
      return reply(
        await operation(db, sql, user, data, key, requestId, !key, hash, true),
      );
    }
    const issue = async (
      owner,
      writes = [],
      created = false,
      validAfter = 0,
    ) => {
      // Fixed seven-day expiry lets us recover each session's creation time.
      // A verified password sign-in retires sessions issued before the reset.
      if (validAfter)
        writes.push(
          sql(
            "DELETE FROM sessions WHERE owner_id=? AND expires<=?",
            owner.id,
            validAfter + lifetime * 1000,
          ),
        );
      const session = random();
      await db.batch([
        ...writes,
        sql(
          "INSERT INTO sessions VALUES(?,?,?,?)",
          await digest(session),
          owner.id,
          owner.generation,
          Date.now() + lifetime * 1000,
        ),
      ]);
      cookie(session);
      return { signedIn: true, created };
    };
    return reply(
      await access({
        action,
        db,
        sql,
        user,
        hash,
        data,
        env,
        ip,
        origin: url.origin,
        issue,
        issueOwner: (subject) =>
          issueOwner({ db, sql, cookie, env, origin: url.origin }, subject),
        throttle: (key, max, net) => rateLimit(db, sql, ip, key, max, net),
      }),
    );
  } catch (err) {
    if (err instanceof Problem)
      return reply({ error: err.message }, err.status);
    if (/UNIQUE constraint failed: shop_members/.test(err.message))
      return reply(
        {
          error:
            "This staff member or account already has an invitation or access.",
        },
        409,
      );
    if (/fresh_revision|CHECK constraint failed: generation/.test(err.message))
      return reply({ error: stale().message }, 409);
    if (err.message.includes("UNIQUE constraint failed: shops."))
      return reply({ error: "A business already uses this name." }, 400);
    if (err.message.includes("UNIQUE constraint failed: identities."))
      return reply({ error: "This method is already linked." }, 409);
    if (err.message.includes("UNIQUE constraint failed: owners.email"))
      return reply({ error: "This email is already registered." }, 409);
    console.error("Counter API error", action, err.name);
    return reply(
      {
        error:
          "Could not confirm the request. Refresh and check your records before retrying.",
      },
      500,
    );
  }
}
