// Ship camera libraries and language packs from the app's origin only.
import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/vendor", { recursive: true });
const files = {
  "qr.js": "qrcode-generator/dist/qrcode.mjs",
  "zxing.js": "zxing-wasm/dist/iife/reader/index.js",
  "zxing_reader.wasm": "zxing-wasm/dist/reader/zxing_reader.wasm",
  "tesseract.js": "tesseract.js/dist/tesseract.min.js",
  "worker.min.js": "tesseract.js/dist/worker.min.js",
  "tesseract-core-lstm.wasm": "tesseract.js-core/tesseract-core-lstm.wasm",
  "tesseract-core-lstm.js": "tesseract.js-core/tesseract-core-lstm.js",
  "tesseract-LICENSE.txt": "tesseract.js/LICENSE.md",
  "zxing-LICENSE.txt": "zxing-wasm/LICENSE",
  "worker-NOTICE.txt": "tesseract.js/dist/worker.min.js.LICENSE.txt",
  "tesseract-NOTICE.txt": "tesseract.js/dist/tesseract.min.js.LICENSE.txt",
  "eng.traineddata.gz":
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "urd.traineddata.gz":
    "@tesseract.js-data/urd/4.0.0_best_int/urd.traineddata.gz",
};
for (const [name, src] of Object.entries(files))
  copyFileSync("node_modules/" + src, "public/vendor/" + name);

const { build } = await import("esbuild");
await build({
  entryPoints: ["client/firebase.js"],
  bundle: true,
  minify: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  outfile: "public/vendor/firebase.js",
  legalComments: "eof",
});
