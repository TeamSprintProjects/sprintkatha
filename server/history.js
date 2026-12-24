// Only an owner can read this history. Keep contact details, notes, IDs,
// photos and file contents out of the second copy of each record.
const personal = new Set([
  "file",
  "bank",
  "prefix",
  "registration",
  "payment",
  "tracking",
  "query",
  "location",
  "terms",
  "hash",
  "email",
  "phone",
  "address",
  "cnic",
  "secondary",
  "city",
  "emergency",
  "logo",
  "description",
  "note",
  "reference",
  "account",
]);
function value(key, v) {
  if (v === undefined) return null;
  if (personal.has(key)) return "[private]";
  // Nested arrays can include free text. Preserve counts and expose the
  // actual financial changes through their corresponding entry records.
  if (Array.isArray(v)) return { count: v.length };
  if (v && typeof v === "object") return { fields: Object.keys(v).length };
  return v;
}
export function history(ctx) {
  const rows = [];
  return {
    add(kind, position, old, next) {
      const diff = [];
      for (const key of new Set([
        ...Object.keys(old || {}),
        ...Object.keys(next || {}),
      ])) {
        const a = old?.[key],
          b = next?.[key];
        if (JSON.stringify(a) === JSON.stringify(b)) continue;
        diff.push({ field: key, before: value(key, a), after: value(key, b) });
      }
      if (diff.length) rows.push({ kind, position: String(position), diff });
    },
    statements(sql, shop, revision) {
      const chunks = [];
      let batch = [],
        size = 0;
      const push = () => {
        if (!batch.length) return;
        chunks.push(
          sql(
            `INSERT INTO record_history(shop,revision,kind,position,actor,role,action,recorded,request_id,diff)
       SELECT ?,?,json_extract(value,'$.kind'),json_extract(value,'$.position'),?,?,?,?,?,json_extract(value,'$.diff') FROM json_each(?)`,
            shop,
            revision,
            ctx.actor,
            ctx.role,
            ctx.action,
            ctx.now,
            ctx.requestId,
            JSON.stringify(batch),
          ),
        );
        batch = [];
        size = 0;
      };
      for (const row of rows) {
        const length = JSON.stringify(row).length;
        if (length + size > 320000) push();
        size += length;
        batch.push(row);
      }
      push();
      return chunks;
    },
  };
}
