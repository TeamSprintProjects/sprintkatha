import { change, createShop, restore } from "./commands.js";
import { newBusiness } from "./ledger.js";

// Keep the old snapshot untouched. It can contain personal entries made in
// the former example shops. Only user-created shops belong in the live view.
const previousKey = "sprint-katha.v1";
export const guestKey = "sprint-katha.v2";
function emptyGuest() {
  return { businesses: [newBusiness("", "")], active: 0, hidden: false };
}
export function guest() {
  try {
    const stored =
      localStorage.getItem(guestKey) ?? localStorage.getItem(previousKey);
    if (stored === null) return emptyGuest();
    const state = JSON.parse(stored);
    const selected = state.businesses[state.active];
    const businesses = state.businesses.filter((shop) => shop.demo !== true);
    if (!businesses.length) return { ...emptyGuest(), hidden: !!state.hidden };
    return {
      businesses,
      active: Math.max(0, businesses.indexOf(selected)),
      hidden: !!state.hidden,
    };
  } catch {
    return { ...emptyGuest(), temporary: true };
  }
}

export function saveGuest(state, action, data) {
  const next = structuredClone(state);
  if (action === "import")
    next.active = next.businesses.push(restore(data.file, data.name)) - 1;
  else if (action === "create") {
    next.active = next.businesses.push(createShop(data)) - 1;
  } else if (action === "switch") next.active = data.index;
  else if (action === "hide") next.hidden = !next.hidden;
  else if (action === "seen") next.businesses[next.active].seen = data.count;
  else change(next.businesses[next.active], action, data);
  if (!next.temporary) {
    try {
      localStorage.setItem(guestKey, JSON.stringify(next));
    } catch {
      throw Error("Could not save. Check your browser storage and try again.");
    }
  }
  return next;
}
export function preference(name, value) {
  try {
    if (value == null) return localStorage.getItem("sk." + name);
    localStorage.setItem("sk." + name, String(value));
  } catch {
    /* The preferences are optional. */
  }
}
// Only these operations are safe to repeat after a lost response. In particular,
// never replay a ledger command, sign-in exchange or QR approval automatically.
const repeatable = new Set(["state", "providers", "access-info"]);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function send(endpoint, data, timeout, key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let response, result;
  try {
    response = await fetch("/api/" + endpoint, {
      method: data ? "POST" : "GET",
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
      headers: data
        ? {
            "Content-Type": "application/json",
            ...(key ? { "Idempotency-Key": key } : {}),
          }
        : {},
      body: data ? JSON.stringify(data) : undefined,
    });
    result = await response.json();
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw new Error();
  } catch {
    // An HTML gateway response is not a decision from the account API.
    // In particular, keep the session and the draft intact.
    const offline = globalThis.navigator?.onLine === false;
    const message = offline
      ? "You’re offline. Reconnect to sync your records."
      : response
        ? "The server returned an unexpected response. Please try again."
        : "The server didn’t respond. Check your connection and try again.";
    throw Object.assign(new Error(message), {
      temporary: true,
      offline,
      rateLimited: response?.status === 429,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok)
    throw Object.assign(
      new Error(
        result.error || result.message || "Could not complete the request.",
      ),
      {
        status: response.status,
        temporary:
          response.status >= 500 || [408, 429].includes(response.status),
        rateLimited: response.status === 429,
      },
    );
  return result;
}

export async function request(endpoint, data, timeout = 20000, key) {
  const action = endpoint.split("?")[0];
  const read = repeatable.has(action) && (action !== "state" || !data);
  const started = Date.now();
  for (let attempt = 0; ; attempt++) {
    try {
      return await send(endpoint, data, timeout, key);
    } catch (error) {
      if (
        (action === "command" || endpoint === "v1/commands") &&
        error.temporary &&
        error.status !== 429
      ) {
        error.uncertain = true;
        error.message =
          "Save not confirmed. Check your records before entering this change again.";
      }
      if (
        !read ||
        !error.temporary ||
        error.offline ||
        error.rateLimited ||
        attempt >= 2 ||
        Date.now() - started >= 10000
      )
        throw error;
      await wait(attempt === 0 ? 400 : 1400);
    }
  }
}
export async function load(shop, revision = -1) {
  const result = await request(
    "state?" + new URLSearchParams({ shop: shop || "", revision }),
    undefined,
    revision < 0 ? 20000 : 10000,
  );
  if (result.user === null) return result;
  const active =
    Array.isArray(result.shops) &&
    result.shops.find((s) => s.id === result.active);
  if (
    !result.user?.id ||
    !active ||
    (shop && shop !== active.id) ||
    (result.shop
      ? result.shop.id !== active.id
      : revision < 0 || active.revision !== revision)
  )
    throw new Error("Could not verify these records. Refresh and try again.");
  return result;
}

export function loadPreferred() {
  return load();
}

export async function switchShop(user, shop) {
  const result = await load(shop);
  if (result.user?.id !== user.id)
    throw Object.assign(Error("Sign in again to continue."), { status: 401 });
  const selected = await request("v1/select-shop", { user: user.id, shop });
  if (selected.data?.shop !== shop) throw Error("Choose a business.");
  return result;
}

export function connected(result, previous) {
  const { shops, user, active } = result;
  const index = shops.findIndex((b) => b.id === active);
  const current = result.shop || previous.businesses[previous.active];
  current.seen = Number(preference("seen." + active) || 0);
  shops[index] = current;

  return {
    user,
    businesses: shops,
    active: index,
    hidden: preference("hidden." + user.id) === "true",
  };
}
