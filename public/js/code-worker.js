// One decode at a time. Keep WASM and pixel processing off the UI thread.
importScripts("/vendor/zxing.js");

let ready;
self.onmessage = async ({ data: { image, thorough } }) => {
  try {
    ready ??= ZXingWASM.prepareZXingModule({
      overrides: { locateFile: () => "/vendor/zxing_reader.wasm" },
      fireImmediately: true,
    });
    await ready;
    const codes = await ZXingWASM.readBarcodes(image, {
      maxNumberOfSymbols: 5,
      tryHarder: thorough,
      tryRotate: true,
      tryInvert: true,
      tryDenoise: thorough,
      minLineCount: 3,
    });
    self.postMessage(codes.map(({ text, format }) => ({ text, format })));
  } catch {
    self.postMessage(null);
  }
};
