import { teamFields, principal, permitCommand } from "./team.js";
import { history } from "./history.js";
import { digest } from "./access.js";
import { Problem, execute } from "./store.js";

const stock =
  "name barcode sku qty unit size category batch brand cost supplier wholesale tax minimum expiry amount";
const sale =
  "cart party lineOptions redeem override digital wallet wholesale tax taxIncluded discount discountType";
const fields = {
  ...teamFields,
  catalogLink: "hash days phone",
  share: "id hash days",
  office: "kind values",
  invoice: "document",
  invoiceStyle: "style",
  archive: "kind id archived",
  bulk: "kind rows",
  balance: "id amount type note wallet date",
  correct: "number reason amount name date",
  supplierReturn: "number index qty reason",
  attachment: "kind id file",

  stock: "id " + stock,
  "stock-list": "items purchase supplier paid due reference",
  sale: sale + " paid due tender",
  quote: sale,
  convert: "party id paid due override digital wallet",
  party:
    "id name phone address email cnic secondary city business tag limit earnRate terms amount supplier due",
  credit: "id amount note due override date reference",
  settle: "id amount note due override wallet date reference",
  adjust: "id qty reason note",
  plan: "bill months first",
  repeat: "number next",
  transfer: "from to amount",
  utility: "wallet amount commission category name",
  in: "wallet name amount category next reference documentDate date",
  out: "wallet name amount category next reference documentDate date",
  edit: "name owner",
  profile: "name owner amount profile",
  create: "name owner amount profile",
  import: "file name",
  return: "bill note quantities",
  reverse: "number note reason",
  order: "party lines",
  receive: "party id paid due",
  staff:
    "id name phone address email cnic role payType rate overtimeRate commission joined emergency",
  wages: "id amount payMonth note advance",
  attendance: "id day status hours overtime",
  "present-all": "day",
};
function requireFields(obj, allowed) {
  if (
    !obj ||
    typeof obj !== "object" ||
    Array.isArray(obj) ||
    Object.keys(obj).some((k) => !allowed.split(" ").includes(k))
  )
    throw new Problem(400, "Unexpected fields. Check the form and try again.");
}
function validateCommand(input, legacy) {
  requireFields(input, "user shop revision action data");
  const { action, data: d } = input;
  if (typeof action !== "string" || !Object.hasOwn(fields, action))
    throw new Problem(400, "Unknown action.");
  // Early clients sent these two unused signup fields in the business form.
  requireFields(
    d,
    fields[action] +
      (legacy && ["create", "profile"].includes(action)
        ? " email password"
        : legacy && action === "sale"
          ? " price cash"
          : ""),
  );
  if (d.profile) requireFields(d.profile, "type address phone logo currency");
  if (d.items !== undefined || d.lines !== undefined) {
    const lines = d.items ?? d.lines;
    if (!Array.isArray(lines) || lines.length > 50)
      throw new Problem(400, "Check order lines.");
    for (const line of lines)
      requireFields(line, d.items ? stock : "key qty cost");
  }
  if (["quote", "sale"].includes(action)) {
    if (
      !d.cart ||
      typeof d.cart !== "object" ||
      Array.isArray(d.cart) ||
      Object.keys(d.cart).length > 250 ||
      Object.keys(d.cart).some((k) => !/^(0|[1-9]\d{0,8})$/.test(k))
    )
      throw new Problem(400, "Choose a valid item.");
    if (d.discountType != null && !["flat", "percent"].includes(d.discountType))
      throw new Problem(400, "Check the selected options.");
  }
  if (d.lineOptions !== undefined) {
    requireFields(d.lineOptions, Object.keys(d.cart || {}).join(" "));
    for (const item of Object.values(d.lineOptions)) {
      requireFields(item, "rate discount type");
      if (item.type != null && !["flat", "percent"].includes(item.type))
        throw new Problem(400, "Check the selected options.");
    }
  }
  for (const key of [
    "override",
    "tax",
    "taxIncluded",
    "wholesale",
    "purchase",
  ]) {
    if (
      key in d &&
      typeof d[key] !== "boolean" &&
      !(action === "stock" && ["tax", "wholesale"].includes(key))
    )
      throw new Problem(400, "Check the selected options.");
  }
  if (
    typeof input.shop !== "string" ||
    !input.shop ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 0
  )
    throw new Problem(400, "Check the selected business and revision.");
}
// Compare canonical JSON so property order does not change the retry contract.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    );
  return value;
}
export async function operation(
  db,
  sql,
  user,
  input,
  key,
  requestId,
  legacy,
  sessionHash,
  ownerOnly = false,
) {
  if (input.user !== undefined && input.user !== user.id)
    throw new Problem(403, "Check your signed-in account.");
  if (legacy && input.user !== user.id)
    throw new Problem(403, "Check your signed-in account.");

  if (!key && legacy) key = crypto.randomUUID();
  if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{16,96}$/.test(key))
    throw new Problem(400, "Provide a valid Idempotency-Key.");
  const scope = input.shop;
  if (typeof scope !== "string") throw new Problem(400, "Choose a business.");
  const p = await principal(sql, user, scope);
  validateCommand(input, legacy);
  permitCommand(p, input.action, input.data, ownerOnly);
  const hash = await digest(
    JSON.stringify(canonical({ ...input, user: user.id })),
  );
  const result = (r) => ({
    shop: r.shop,
    revision: r.revision,
    action: r.action,
    operation: r.operation,
    requestId: r.request_id,
  });
  async function previous() {
    const r = await sql(
      "SELECT shop,actor,revision,action,operation,request_id,fingerprint FROM command_receipts WHERE scope=? AND operation=?",
      scope,
      key,
    ).first();
    if (!r) return null;
    if (r.actor !== user.id || r.fingerprint !== hash)
      throw new Problem(
        409,
        "This operation key was already used for different data.",
      );
    return result(r);
  }
  const existing = await previous();
  if (existing) return existing;
  if (input.revision !== p.revision)
    throw new Problem(
      409,
      "Business changed. Review the latest records before retrying.",
    );
  const now = Date.now(),
    log = history({
      actor: user.id,
      role: p.role,
      action: input.action,
      now,
      requestId,
    });
  let receipt;
  const record = (shop, revision, moves) => {
    receipt = {
      shop,
      revision,
      action: input.action,
      operation: key,
      requestId,
    };
    return sql(
      "INSERT INTO command_receipts(scope,operation,actor,fingerprint,request_id,shop,revision,action,recorded,movements) VALUES(?,?,?,?,?,?,?,?,?,?)",
      scope,
      key,
      user.id,
      hash,
      requestId,
      shop,
      revision,
      input.action,
      Date.now(),
      JSON.stringify(moves),
    );
  };
  try {
    const saved = await execute(
      db,
      sql,
      user,
      { ...input, user: user.id },
      record,
      { p, log, now, sessionHash },
    );
    return legacy ? saved : receipt;
  } catch (error) {
    // A second phone can win while this request is preparing the same write.
    const found = await previous();
    if (found) return found;
    if (/command_receipts\.shop|fresh_revision/.test(error.message))
      throw new Problem(
        409,
        "Business changed. Review the latest records before retrying.",
      );
    throw error;
  }
}
