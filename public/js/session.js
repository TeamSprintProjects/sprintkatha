import { change, createShop } from "./commands.js";
import { demo } from "./ledger.js";

const key = "sprint-katha.v1";
export function guest() {
  const fallback = {
    businesses: [demo(), demo(0.6)],
    active: 0,
    hidden: false,
  };
  try {
    const state = JSON.parse(localStorage.getItem(key)) || fallback;
    if (!state.businesses?.[state.active]) throw Error();
    return {
      businesses: state.businesses,
      active: state.active,
      hidden: !!state.hidden,
    };
  } catch {
    return { ...fallback, temporary: true };
  }
}

export function saveGuest(state, action, data) {
  const next = structuredClone(state);
  if (action === "create") {
    next.active = next.businesses.push(createShop(data)) - 1;
  } else if (action === "switch") next.active = data.index;
  else if (action === "hide") next.hidden = !next.hidden;
  else if (action === "seen") next.businesses[next.active].seen = data.count;
  else change(next.businesses[next.active], action, data);
  if (!next.temporary) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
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
export async function request(endpoint, data) {
  let response, result;
  try {
    response = await fetch("/api/" + endpoint, {
      method: data ? "POST" : "GET",
      cache: "no-store",
      credentials: "same-origin",
      signal: AbortSignal.timeout(20000),
      headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
    });
    result = await response.json();
  } catch {
    throw Error(
      "Cannot reach the account server. Check your connection and refresh before retrying.",
    );
  }
  if (!response.ok)
    throw Object.assign(
      Error(result.error || "Could not complete the request."),
      { status: response.status },
    );
  return result;
}
export function load(shop, revision = -1) {
  return request(
    "state?" + new URLSearchParams({ shop: shop || "", revision }),
  );
}
export function connected(result, previous) {
  const { shops, user, active } = result;
  const index = shops.findIndex((b) => b.id === active);
  const current = result.shop || previous.businesses[previous.active];
  current.seen = Number(preference("seen." + active) || 0);
  shops[index] = current;
  preference("shop", active);
  return {
    user,
    businesses: shops,
    active: index,
    hidden: preference("hidden." + user.id) === "true",
  };
}
