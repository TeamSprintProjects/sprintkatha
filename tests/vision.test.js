import test from "node:test";
import assert from "node:assert/strict";
import { frame, quality, codeReader } from "../public/js/vision.js";

test("only stable textured frames are ready for automatic text capture", () => {
  const blank = new Uint8Array(4800).fill(235);
  const text = blank.map((value, i) => (i % 13 === 0 ? 40 : value));
  assert.equal(quality(blank), "blank");
  assert.equal(quality(new Uint8Array(4800), blank), "dark");
  assert.equal(quality(text), "moving");
  assert.equal(quality(text, blank), "moving");
  assert.equal(
    quality(
      text,
      text.map((v) => v + 2),
    ),
    "steady",
  );
});

test("the scanned region matches the portrait preview and digital zoom", (t) => {
  let crop;
  t.after(() => {
    delete globalThis.document;
  });
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return {
            canvas: this,
            fillRect() {},
            drawImage(source, ...dimensions) {
              crop = dimensions;
            },
          };
        },
      };
    },
  };
  const video = {
    videoWidth: 1000,
    videoHeight: 1800,
    clientWidth: 300,
    clientHeight: 360,
  };
  frame(video, 900);
  assert.deepEqual(crop, [0, 300, 1000, 1200, 0, 0, 750, 900]);
  frame(video, 900, 2);
  assert.deepEqual(crop, [250, 600, 500, 600, 0, 0, 500, 600]);
});

test("a broken native detector falls back and closing cancels a pending scan", async (t) => {
  t.after(() => {
    delete globalThis.window;
    delete globalThis.BarcodeDetector;
    delete globalThis.Worker;
  });
  const canvas = {
    getContext: () => ({ getImageData: () => ({ data: new Uint8Array(4) }) }),
  };
  globalThis.window = globalThis;
  let nativeCalls = 0,
    terminated = false;
  globalThis.BarcodeDetector = class {
    async detect() {
      nativeCalls++;
      throw Error("Unsupported format");
    }
  };
  const expected = [{ format: "EAN-13", text: "5901234123457" }];
  globalThis.Worker = class {
    postMessage({ thorough }) {
      if (thorough) this.onmessage({ data: expected });
    }
    terminate() {
      terminated = true;
    }
  };
  const reader = codeReader();
  assert.deepEqual(await reader.read(canvas, true), expected);
  const pending = reader.read(canvas, false);
  reader.close();
  assert.deepEqual(await pending, []);
  assert.equal(nativeCalls, 1);
  assert.equal(terminated, true);
});
