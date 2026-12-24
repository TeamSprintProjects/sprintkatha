import { request, load } from "./session.js";
import { change } from "./commands.js";
import { tr } from "./language.js";
// One unresolved intent per shop. Never rebase an operation against new
// stock or different ledger balances without the operator's decision.
const allowed = new Set([
  "party",
  "office",
  "balance",
  "archive",
  "bulk",
  "staff",
  "present-all",
  "supplierReturn",
  "in",
  "out",
  "sale",
  "credit",
  "settle",
  "transfer",
  "attendance",
  "wages",
  "adjust",
  "utility",
  "return",
  "stock",
  "stock-list",
  "order",
  "receive",
  "quote",
  "convert",
  "plan",
  "repeat",
]);
let database;
function table() {
  return (database ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("sprint-katha-pending", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("intents");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  }));
}
async function transact(scope, mode, record) {
  const db = await table();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "intents",
      mode === "read" ? "readonly" : "readwrite",
    );
    const store = tx.objectStore("intents"),
      req = store.get(scope);
    req.onsuccess = () => {
      if (mode === "add") store.add(record, scope);
      if (mode === "remove" && req.result?.id === record.id)
        store.delete(scope);
    };
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
const encoder = new TextEncoder();
let current;
export function forgetDrafts() {
  current = undefined;
}
export function pendingCount() {
  return current?.draft ? 1 : 0;
}
export function status() {
  return current?.status;
}
export function pendingInfo() {
  return current?.draft?.input;
}
export async function prepareDrafts(user, shop, notify) {
  if (!user || !shop?.id) {
    forgetDrafts();
    return;
  }
  const scope = user.id + "/" + shop.id;
  if (current?.scope === scope && current.status !== "unavailable") return;
  const context = (current = { scope, status: "opening" });
  try {
    const stored = await transact(scope, "read");
    context.stored = !!stored;
    const res = await request("v1/draft-key", { shop: shop.id });
    if (current !== context) return;
    const bytes = Uint8Array.from(res.data.material.match(/../g), (x) =>
      parseInt(x, 16),
    );
    context.key = await crypto.subtle.importKey(
      "raw",
      bytes,
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );

    if (stored) {
      const raw = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: stored.iv,
          additionalData: encoder.encode(scope + "/" + stored.id),
        },
        context.key,
        stored.cipher,
      );
      context.draft = {
        id: stored.id,
        input: JSON.parse(new TextDecoder().decode(raw)),
      };
    }
    context.status = "ready";
  } catch {
    context.status = "unavailable";
  }
  if (current === context) notify();
}
export async function post(input, id = crypto.randomUUID()) {
  const receipt = await request("v1/commands", input, 20000, id);
  let result;
  try {
    result = await load(receipt.data.shop);
  } catch (e) {
    if (e.temporary) e.uncertain = true;
    throw e;
  }
  if (receipt.data.operation !== id || result.user?.id !== input.user)
    throw new Error(tr("Sign in again to continue."));
  return result;
}
export async function submit(input, shop) {
  const context = current;
  if (
    !context ||
    context.scope !== input.user + "/" + input.shop ||
    context.status === "opening"
  )
    throw new Error(tr("Checking…"));
  // Another open tab can have saved a draft since the last render.
  if (context.status === "ready" && !context.draft) {
    let other;
    try {
      other = await transact(context.scope, "read");
    } catch {
      context.status = "unavailable";
    }
    if (other) {
      context.status = "unavailable";
      throw new Error(tr("Review your pending change first."));
    }
  }
  if (context.draft || context.stored)
    throw new Error(tr("Review your pending change first."));
  const id = crypto.randomUUID();
  try {
    return await post(input, id);
  } catch (error) {
    if (
      !error.temporary ||
      !allowed.has(input.action) ||
      context?.status !== "ready" ||
      context !== current ||
      context.scope !== input.user + "/" + input.shop
    )
      throw error;
    // Validate with the same fixed-point command code used at the server.
    change(structuredClone(shop), input.action, input.data);
    if (
      !confirm(
        tr(
          "Save one encrypted draft on this device? Check it after reconnecting. It may already have reached the server.",
        ),
      )
    )
      throw error;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: encoder.encode(context.scope + "/" + id),
      },
      context.key,
      encoder.encode(JSON.stringify(input)),
    );
    try {
      await transact(context.scope, "add", { id, iv, cipher });
    } catch {
      throw new Error(
        tr("Could not save this draft. Reconnect and check your records."),
      );
    }
    context.stored = true;
    context.draft = { input, id };
    return null;
  }
}
export async function resolveDraft(discard = false) {
  const context = current,
    draft = context?.draft;
  if (!draft) throw new Error(tr("No pending changes."));
  const result = discard ? null : await post(draft.input, draft.id);
  await transact(context.scope, "remove", draft);
  context.draft = undefined;
  context.stored = false;
  return result;
}
