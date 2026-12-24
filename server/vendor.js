// Ship camera libraries and language packs from the app's origin only.
import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/vendor", { recursive: true });
const files = {
  "fflate-LICENSE.txt": "fflate/LICENSE",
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
  entryPoints: ["client/firebase.js", "client/xlsx.js"],
  bundle: true,
  minify: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  outdir: "public/vendor",
  legalComments: "eof",
});

// Fingerprint only published code, artwork and local OCR assets. Never add
// local data, Functions routes, source maps or runtime responses here.
const { readFileSync, readdirSync, writeFileSync } = await import("node:fs");
const { createHash } = await import("node:crypto");
const worker = readFileSync("server/offline-worker.js", "utf8");
const version = createHash("sha256").update(worker);
const shellAssets = [
  "/",
  ...["", "js/", "assets/", "vendor/"].flatMap((dir) =>
    readdirSync("public/" + dir)
      .filter(
        (f) =>
          f !== "sw.js" &&
          (dir !== "vendor/" ||
            Object.hasOwn(files, f) ||
            ["firebase.js", "xlsx.js"].includes(f)) &&
          /^[\w.-]+\.(?:woff2|js|css|png|webp|jpeg|wasm|gz|svg|webmanifest)$/.test(
            f,
          ),
      )
      .map((f) => "/" + dir + f),
  ),
].sort();
for (const path of shellAssets)
  version
    .update(path)
    .update(readFileSync(path === "/" ? "public/index.html" : "public" + path));
writeFileSync(
  "public/sw.js",
  "const VERSION='sk-shell-" +
    version.digest("hex").slice(0, 16) +
    "', ASSETS=" +
    JSON.stringify(shellAssets) +
    ";\n" +
    worker,
);
