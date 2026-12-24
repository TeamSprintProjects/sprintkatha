import { tr } from "./language.js";
import { productTitle } from "./units.js";
import { itemsMatchTotal } from "./extract.js";
import { esc } from "./ui.js";

const destinations = {
  customer: "Customer",
  supplier: "Supplier",
  setup: "Business setup",
  in: "Cash in",
  out: "Cash out",
  party: "Current entry",
  stock: "Inventory",
  bill: "Current bill",
};
export function scanDestinations(data, target, mode) {
  if (target && target !== "auto") return [target];
  if (data.kind === "receipt") {
    if (mode === "stock") return ["stock"];
    return [
      ...(data.amount ? ["out", "in"] : []),
      ...(data.items.length ? ["stock"] : []),
    ];
  }
  return data.kind === "stock" ? ["stock"] : ["customer", "supplier"];
}

// Coordinates are normalized to the recognized frame, including its crop and zoom.
export function highlight(image, lines) {
  const ctx = image.getContext("2d");
  ctx.fillStyle = "rgba(0, 163, 255, .16)";
  ctx.strokeStyle = "rgba(2, 105, 202, .85)";
  ctx.lineWidth = Math.max(1, image.width / 500);
  for (const { x, y, width, height } of lines) {
    const rect = [
      x * image.width,
      y * image.height,
      width * image.width,
      height * image.height,
    ];
    ctx.fillRect(...rect);
    ctx.strokeRect(...rect);
  }
}

export function reviewScan({
  data,
  target,
  mode,
  image,
  output,
  hidden,
  includeID,
  confirm,
  retake,
}) {
  const pane = document.createElement("section");
  pane.className = "inner scan-review";
  const labels = {
    cnic: "CNIC",
    contact: "Contact",
    receipt: "Bill",
    stock: "Product",
  };
  const choices = scanDestinations(data, target, mode);
  const fields = [
    [data.kind === "receipt" ? "Business" : "Name", data.name],
    ["Phone", data.phone],
    ["Email", data.email],
    ["Address", data.address],
    ["Barcode", data.barcode],
    ["Unit", data.unit],
    ["Size", data.size],
    ["Batch", data.batch],
    ["Date", data.date],
    ["Invoice", data.reference],
    ["Quantity", data.qty],
    [
      data.kind === "stock" ? "Price" : "Total",
      hidden && data.amount ? tr("Hidden") : data.amount,
    ],
  ];
  const idOption = data.cnic && target !== "setup";
  pane.innerHTML = `
    <h3 tabindex="-1">${tr(labels[data.kind] + " detected")}</h3>
    <div class="read-frame"></div>
    <dl>${fields
      .filter(([, value]) => value)
      .map(
        ([label, value]) =>
          "<dt>" + tr(label) + '</dt><dd dir="auto">' + esc(value) + "</dd>",
      )
      .join("")}</dl>
    ${idOption ? '<label class="id-permission"><input type="checkbox" ' + (includeID ? "checked" : "") + `>${tr("Include CNIC with permission")}<span></span></label>` : ""}
    ${data.items?.length ? `<details class="read-items"><summary>${data.items.length} ${tr(data.items.length === 1 ? "bill item" : "bill items")}</summary>${data.items.map((i) => "<p>" + esc(productTitle(i)) + " × " + esc(i.qty) + (i.amount && !hidden ? " · " + esc(i.amount) + " " + tr("each") : "") + "</p>").join("")}</details>` : ""}
    ${output?.text && !hidden ? `<details><summary>${tr("Detected text")}</summary><pre dir="auto">${esc(output.text.slice(0, 30000))}</pre></details>` : ""}
    ${!hidden && itemsMatchTotal(data) === false ? `<p class="notice">${tr("Items and total differ. Check for missed lines, tax or discounts.")}</p>` : ""}
    <p class="quiet">${output?.disagreement ? tr("Two readings differed. Verify the fields against the image.") + " " : output?.confidence < 65 ? tr("Check unclear text carefully.") + " " : ""}${tr("Confirm where to fill these details. You can edit before saving.")}</p>
    <div class="read-actions">
      ${choices.map((route) => '<button type="button" class="' + (choices.length === 1 ? "primary" : "secondary") + '" data-destination="' + route + '">' + (choices.length === 1 ? tr("Confirm ·") + " " : "") + tr(destinations[route]) + "</button>").join("")}
    </div>
    <button type="button" id="retake" class="link">${tr("Scan again")}</button>`;
  if (image && !hidden) {
    highlight(image, output?.lines || []);
    image.setAttribute(
      "aria-label",
      tr("Scanned frame with detected text highlighted"),
    );
    pane.querySelector(".read-frame").append(image);
  }
  const consent = pane.querySelector("input");
  if (consent) {
    const draw = () => {
      pane.querySelector(".id-permission span").textContent = consent.checked
        ? data.cnic
        : tr("Excluded");
      for (const b of pane.querySelectorAll("[data-destination]"))
        b.disabled =
          !consent.checked &&
          !data.name &&
          !data.phone &&
          !data.email &&
          !data.address;
    };
    consent.onchange = draw;
    draw();
  }
  for (const b of pane.querySelectorAll("[data-destination]"))
    b.onclick = () => confirm(b.dataset.destination, !!consent?.checked);
  pane.querySelector("#retake").onclick = retake;
  return pane;
}
