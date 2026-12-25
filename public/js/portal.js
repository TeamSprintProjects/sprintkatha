const root = document.querySelector("#statement");
const [shop, id, token] = location.hash.slice(1).split("/");
window.onhashchange = () => location.reload();
function login() {
  root.replaceChildren();
  document.title = "Sprint Katha";
  element("h1", "Sign in to open this link");
  element(
    "p",
    "Sign in to Sprint Katha in another tab, then return here and refresh.",
  );
  const a = element("a", "Sign in");
  a.href = "/#login";
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.className = "primary share";
  element("button", "Refresh").onclick = () => location.reload();
}
if (typeof BroadcastChannel === "function") {
  const channel = new BroadcastChannel("sk-session");
  channel.onmessage = (e) => {
    if (e.data === "session") {
      root.replaceChildren();
      location.reload();
    }
  };
}
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
window.addEventListener("pagehide", () => root.replaceChildren());

function element(tag, text, parent = root) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}
async function load(reply, revision) {
  try {
    root.replaceChildren();
    const response = await fetch("/api/statement", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shop, id: Number(id), token, reply, revision }),
    });
    if (response.status === 401) return login();
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    const money = (v) => data.currency + " " + (v / 100).toFixed(2);
    element("h1", data.business);
    element("h2", "Statement for " + data.customer);
    element("p", "Opening balance · " + money(data.opening));
    for (const entry of data.history) {
      const box = element("section", "");
      element("h3", entry.day + " · " + entry.type, box);
      if (entry.lines) {
        for (const l of entry.lines)
          element(
            "p",
            [l.name, l.size, "×", l.qty, l.unit, "·", money(l.total)].join(" "),
            box,
          );
        element("p", "Paid · " + money(entry.paid), box);
      }
      element(
        "p",
        "Change · " +
          money(entry.change) +
          " / Balance · " +
          money(entry.balance),
        box,
      );
    }
    element(
      "h2",
      (data.balance < 0 ? "Advance" : "Amount due") +
        " · " +
        money(Math.abs(data.balance)),
    );
    if (data.due) element("p", "Due " + data.due);
    element("button", "Print / Save PDF").onclick = () => window.print();
    if (data.reply) element("p", "Link holder response · " + data.reply);
    else
      for (const [label, action] of [
        ["Acknowledge balance", "Acknowledged"],
        ["Dispute balance", "Disputed"],
      ]) {
        element("button", label).onclick = () => {
          if (confirm(label + "? The business will see your response."))
            load(action, data.revision);
        };
      }
  } catch (e) {
    element("p", e.message);
    element("button", "Reload").onclick = () => load();
  }
}
if (shop === "catalog") browse();
else load();

async function browse() {
  try {
    const res = await fetch("/api/catalog", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shop: id, token }),
    });
    if (res.status === 401) return login();
    const data = await res.json();
    if (!res.ok) throw Error(data.error);
    document.title = data.business + " · Catalog";
    root.replaceChildren();
    element("h1", data.business);
    if (!data.products.length)
      return element("p", "No items currently available.");
    element(
      "p",
      "Request items by WhatsApp. The shop must confirm quantity, taxes and final prices. This does not reserve stock or take payment.",
    );
    const form = element("form", "");
    const fields = data.products.map((p) => {
      const name = [p.brand, p.name, p.size, p.unit].filter(Boolean).join(" ");
      const label = element(
        "label",
        name + " · " + data.currency + " " + (p.price / 100).toFixed(2),
        form,
      );
      const input = element("input", "", label);
      input.type = "number";
      input.min = "0";
      input.step = "0.001";
      input.max = "99999";
      input.placeholder = "Quantity";
      return { input, name };
    });
    const button = element("button", "Review order", form);
    button.className = "primary";
    const review = element("div", "");
    form.oninput = () => review.replaceChildren();
    form.onsubmit = (e) => {
      e.preventDefault();
      review.replaceChildren();
      const lines = fields
        .filter((r) => +r.input.value > 0)
        .map((r) => r.name + " × " + r.input.value);
      if (!lines.length || lines.length > 25)
        return element("p", "Select 1 to 25 items.", review);
      for (const line of lines) element("p", line, review);
      const a = element("a", "Open draft in WhatsApp", review);
      a.className = "primary share";
      a.target = "_blank";
      a.rel = "noreferrer noopener";
      a.href =
        "https://wa.me/" +
        data.phone +
        "?text=" +
        encodeURIComponent(
          ["Order request for " + data.business, ...lines].join("\n"),
        );
    };
  } catch (e) {
    root.textContent = e.message;
  }
}
