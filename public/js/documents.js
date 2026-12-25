import { embedArt } from "./invoice-render.js";
import { esc, btn } from "./ui.js";
import { tr } from "./language.js";
import { request } from "./session.js";

export async function permit(state, db, format) {
  if (state.hidden) throw Error(tr("Show balances before exporting."));
  if (!state.user) return;
  const result = await request(
    format === "json" ? "v1/backups" : "v1/exports",
    { shop: db.id, revision: db.revision, format },
  );
  if (state.hidden) throw Error(tr("Show balances before exporting."));
  return result.data;
}
export function printTools(modal, db) {
  const print = modal.querySelector('[data-action="print"]');
  if (!print) return;
  const logo = db.profile?.logo;
  const profile = db.profile || {};
  const target = modal.querySelector(".inner");
  const labels = !!target.querySelector("figure");
  const invoice = !!target.querySelector(".invoice-panel");
  const logoTag = /^data:image\/(?:png|webp|jpeg);base64,[\w+/]+=*$/.test(
    logo || "",
  )
    ? '<img src="' + esc(logo) + '" alt="">'
    : "";
  target.insertAdjacentHTML(
    "afterbegin",
    `<div class="doc-heading">${logoTag}<div><strong dir="auto">${esc(db.name || "Sprint Katha")}</strong><p dir="auto">${esc(profile.address || "")} <bdi>${esc(profile.phone || "")}</bdi></p></div><bdi>${esc(profile.currency || "PKR")}</bdi></div>`,
  );
  print.insertAdjacentHTML(
    "beforebegin",
    `<div class="paper-tools"><label>${tr("Paper")}<select id="paper"><option value="a4">A4${invoice ? " · " + tr("Invoice") : ""}${labels ? " · " + tr("Labels") : ""}</option>${invoice && target.querySelector(".receipt") ? '<option value="receipt">A4 · ' + tr("Receipt") + "</option>" : ""}<option value="58">58 mm</option><option value="80">80 mm</option></select></label>${btn("save-print", "Save printable copy", "link")}</div>`,
  );
}
let active;
function clearPrint() {
  active?.remove();
  active = null;
  document.querySelector("#page-rule")?.remove();
}
if (typeof window !== "undefined") {
  window.addEventListener("afterprint", clearPrint);
  document.addEventListener(
    "close",
    (e) => {
      if (e.target.id === "modal") clearPrint();
    },
    true,
  );
}

export async function outputDocument(state, db, modal, save) {
  const source = modal.querySelector(".inner"),
    selected = modal.querySelector("#paper")?.value || "a4",
    format = selected === "receipt" ? "a4" : selected;
  if (!["a4", "58", "80"].includes(format)) return;
  await permit(state, db, "print");
  if (
    !source?.isConnected ||
    !modal.open ||
    state.hidden ||
    document.body.classList.contains("hide-amounts")
  )
    return;
  clearPrint();
  const sheet = document.createElement("section");
  active = sheet;
  sheet.id = "print-sheet";
  sheet.className = "paper-" + format;
  const copy = source.cloneNode(true);
  const pages = selected === "a4" ? copy.querySelector(".invoice-pages") : null;
  copy.querySelector(".invoice-panel")?.remove();
  const labels = copy.querySelector("figure");
  const canvases = source.querySelectorAll("canvas");
  copy.querySelectorAll("canvas").forEach((canvas, i) => {
    const img = document.createElement("img");
    img.src = canvases[i].toDataURL();
    img.alt = "QR";
    canvas.replaceWith(img);
  });
  copy
    .querySelectorAll(
      "button:not(.row),a,.paper-tools,label,input,textarea,select,#error,svg,.face,.quiet,[hidden]",
    )
    .forEach((el) => el.remove());
  copy.querySelectorAll(".row").forEach((el) => {
    const item = document.createElement("div");
    item.className = "row";
    item.append(...el.childNodes);
    el.replaceWith(item);
  });
  const title = document.createElement("h1");
  title.textContent = modal.querySelector("h2").textContent;
  if (pages) {
    sheet.classList.add("styled-invoice");
    sheet.append(...pages.children);
    try {
      await embedArt(sheet);
    } catch (e) {
      if (active === sheet) clearPrint();
      throw e;
    }
    if (active !== sheet || !source.isConnected || !modal.open || state.hidden)
      return;
  } else if (labels) {
    sheet.classList.add("labels");
    sheet.append(...copy.querySelectorAll("figure"));
  } else {
    const heading = copy.querySelector(".doc-heading");
    heading.remove();
    sheet.append(heading, title, ...copy.childNodes);
    sheet.insertAdjacentHTML(
      "beforeend",
      "<footer>Sprint Katha · Team Sprint<span>" +
        tr("Authorized signature") +
        "</span></footer>",
    );
  }
  document.body.append(sheet);
  await Promise.allSettled(
    Array.from(sheet.querySelectorAll("img"), (img) => img.decode()),
  );
  await document.fonts?.ready;
  if (
    !source.isConnected ||
    !modal.open ||
    active !== sheet ||
    document.body.classList.contains("hide-amounts")
  ) {
    sheet.remove();
    return;
  }
  const rule = document.createElement("style");
  rule.id = "page-rule";
  rule.textContent =
    format === "a4"
      ? pages
        ? "@page{size:A4;margin:8mm} #print-sheet.styled-invoice{width:100%;max-width:190mm;margin:0 auto} #print-sheet .invoice-page{width:100%;height:auto;break-inside:avoid;page-break-inside:avoid} #print-sheet .invoice-page+.invoice-page{break-before:page;page-break-before:always}"
        : "@page{size:A4;margin:12mm}"
      : "@page{size:" +
        format +
        "mm " +
        Math.ceil((sheet.scrollHeight * 25.4) / 96 + 12) +
        "mm;margin:0}";
  document.head.append(rule);
  if (!save && typeof window.print === "function") {
    try {
      window.print();
      return;
    } catch {
      /* Use a portable local document below. */
    }
  }
  const { lang, dir } = document.documentElement;
  const html =
    '<!doctype html><html lang="' +
    esc(lang) +
    '" dir="' +
    esc(dir) +
    '"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><title>Sprint Katha</title><style>' +
    rule.textContent +
    document.querySelector("#print-style").textContent +
    "</style><body>" +
    sheet.outerHTML +
    "</body></html>";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([html], { type: "text/html;charset=utf-8" }),
  );
  a.download = "Sprint-Katha-" + (pages ? "invoice-" : "") + format + ".html";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  clearPrint();
}
