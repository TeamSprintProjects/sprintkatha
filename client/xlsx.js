// Write-only Office Open XML. Never parse user-supplied workbooks or turn
// names, notes, dates or references into executable formulas or hyperlinks.
import { zipSync, strToU8 } from "fflate";
export const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xml = (s) =>
  strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s);
const links = (type, target) =>
  xml(
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
      rel +
      "/" +
      type +
      '" Target="' +
      target +
      '"/></Relationships>',
  );
function cell(value) {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw Error("Check this value.");
    // Monetary values enter as signed integer minor units.
    return '<c t="n"><v>' + (value / 100).toFixed(2) + "</v></c>";
  }
  const literal = String(value ?? "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replace(/_x[\da-f]{4}_/gi, (m) => "_x005F_" + m.slice(1))
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  if (literal.length > 32767) throw Error("Check this value.");
  return (
    '<c t="inlineStr"><is><t xml:space="preserve">' + literal + "</t></is></c>"
  );
}
export function workbook(columns, rows, rtl = false) {
  if (rows.length > 1048575 || !columns.length || columns.length > 64)
    throw Error("Select a shorter report period.");
  const row = (values) => {
    if (values.length !== columns.length) throw Error("Check this value.");
    return "<row>" + values.map(cell).join("") + "</row>";
  };
  const types = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
  return zipSync(
    {
      "[Content_Types].xml": xml(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
          types +
          'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' +
          types +
          'worksheet+xml"/></Types>',
      ),
      "_rels/.rels": links("officeDocument", "xl/workbook.xml"),
      "xl/workbook.xml": xml(
        '<workbook xmlns="' +
          main +
          '" xmlns:r="' +
          rel +
          '"><sheets><sheet name="Sprint Katha" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      "xl/_rels/workbook.xml.rels": links("worksheet", "worksheets/sheet1.xml"),
      "xl/worksheets/sheet1.xml": xml(
        '<worksheet xmlns="' +
          main +
          '"><sheetViews><sheetView workbookViewId="0" rightToLeft="' +
          (rtl ? 1 : 0) +
          '"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="' +
          columns.length +
          '" width="24" customWidth="1"/></cols><sheetData>' +
          row(columns) +
          rows.map(row).join("") +
          "</sheetData></worksheet>",
      ),
    },
    { level: 3 },
  );
}
