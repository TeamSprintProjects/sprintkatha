import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { workbook } from "../client/xlsx.js";
test("Excel keeps signed minor units, localized names, and untrusted formula text separate", () => {
  const files = unzipSync(
    workbook(
      ["Customer", "Cash AED"],
      [
        ["=1+1", -42],
        ["سپرنٹ & <test>", 20001],
        ["0019", 0],
      ],
      true,
    ),
  );
  const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  assert.equal(Object.keys(files).length, 5);
  assert.doesNotMatch(sheet, /<f>|<hyperlink/);
  for (const text of [
    'rightToLeft="1"',
    ">=1+1<",
    ">-0.42<",
    ">200.01<",
    ">0019<",
    "سپرنٹ &amp; &lt;test&gt;",
  ])
    assert.ok(sheet.includes(text));
  assert.throws(() => workbook(["Amount"], [[0.123]]));
  assert.throws(() => workbook(["First", "Last"], [["one"]]));
});
