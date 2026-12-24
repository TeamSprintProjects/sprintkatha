// Canvas, code and document readers. Only local scripts and language files
// are fetched. No frame or recognized text is sent to a remote service.
function surface(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas.getContext("2d", { willReadFrequently: true });
}

// Match the visible object-fit: cover preview, including digital zoom.
// For a file or another canvas the entire image is visible.
export function frame(source, limit, zoom = 1) {
  const w = source.videoWidth || source.naturalWidth || source.width;
  const h = source.videoHeight || source.naturalHeight || source.height;
  if (!w || !h) throw Error("Waiting for the camera to focus…");
  const ratio =
    source.videoWidth && source.clientHeight
      ? source.clientWidth / source.clientHeight
      : w / h;
  const width = Math.min(w, h * ratio) / zoom,
    height = Math.min(h, w / ratio) / zoom;
  const scale = Math.min(1, limit / Math.max(width, height));
  const ctx = surface(width * scale, height * scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawImage(
    source,
    (w - width) / 2,
    (h - height) / 2,
    width,
    height,
    0,
    0,
    ctx.canvas.width,
    ctx.canvas.height,
  );
  return ctx.canvas;
}

export async function photoFrame(file) {
  if (file.size > 15000000) throw Error("Choose a photo under 15 MB.");
  if (typeof createImageBitmap === "function") {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return frame(bitmap, 2400);
    } catch {
      // Some mobile browsers can display a photo but can't create a bitmap.
    } finally {
      bitmap?.close();
    }
  }
  try {
    const image = new Image();
    image.src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    await image.decode();
    return frame(image, 2400);
  } catch {
    throw Error("Could not open this photo. Try JPEG or PNG.");
  }
}

export function sample(canvas) {
  const ctx = surface(80, 60);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, 80, 60);
  const pixels = ctx.getImageData(0, 0, 80, 60).data;
  const values = new Uint8Array(4800);
  for (let i = 0; i < values.length; i++)
    values[i] = (pixels[4 * i] + 2 * pixels[4 * i + 1] + pixels[4 * i + 2]) / 4;
  return values;
}

export function quality(current, previous) {
  let sum = 0,
    edges = 0,
    changed = 0;
  for (let i = 0; i < current.length; i++) {
    sum += current[i];
    if (i % 80 && Math.abs(current[i] - current[i - 1]) > 10) edges++;
    if (previous && Math.abs(current[i] - previous[i]) > 18) changed++;
  }
  if (edges < current.length * 0.006)
    return sum / current.length < 45 ? "dark" : "blank";
  return !previous || changed > current.length * 0.04 ? "moving" : "steady";
}

// Estimate the paper brightness locally, compensating for shadows across
// a receipt. Keep grey edges on letters and enlarge small print for OCR.
function documentImage(canvas) {
  const scale = Math.min(2, 2000 / Math.max(canvas.width, canvas.height));
  const ctx = surface(canvas.width * scale, canvas.height * scale);
  const { width, height } = ctx.canvas;
  const paper = surface(width / 80, height / 80);
  // WebKit can use a single pixel instead of an area average on very
  // large downscales. Sample each patch explicitly so text strokes do
  // not become part of the shadow map and erase other letters.
  const cols = paper.canvas.width,
    rows = paper.canvas.height;
  const input = canvas
    .getContext("2d")
    .getImageData(0, 0, canvas.width, canvas.height).data;
  const patches = paper.createImageData(cols, rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let sum = 0;
      for (let j = 0; j < 12; j++) {
        const row = Math.floor(((y + (j + 0.5) / 12) * canvas.height) / rows);
        for (let k = 0; k < 12; k++) {
          const col = Math.floor(((x + (k + 0.5) / 12) * canvas.width) / cols);
          sum += input[(row * canvas.width + col) * 4 + 1];
        }
      }
      const index = (y * cols + x) * 4;
      patches.data.fill(sum / 144, index, index + 3);
      patches.data[index + 3] = 255;
    }
  }
  paper.putImageData(patches, 0, 0);
  ctx.drawImage(paper.canvas, 0, 0, width, height);
  const bg = ctx.getImageData(0, 0, width, height).data;
  ctx.drawImage(canvas, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height),
    pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const light = (bg[i] + 2 * bg[i + 1] + bg[i + 2]) / 4;
    const ink = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4;
    pixels[i] =
      pixels[i + 1] =
      pixels[i + 2] =
        255 - ((light - ink) * 375) / Math.max(80, light);
  }
  ctx.putImageData(image, 0, 0);
  return ctx.canvas;
}

function timed(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export function codeReader() {
  let native,
    worker,
    cancel,
    closed = false,
    retryAt = 0;
  try {
    if (window.BarcodeDetector) native = new BarcodeDetector();
  } catch {
    /* use ZXing */
  }
  function reset() {
    worker?.terminate();
    worker = null;
    cancel?.([]);
    cancel = null;
  }
  return {
    close() {
      closed = true;
      reset();
    },
    async read(canvas, thorough) {
      if (native) {
        try {
          const results = await timed(
            native.detect(canvas),
            1400,
            "Detector unavailable.",
          );
          if (results.length)
            return results.map(({ rawValue, format }) => ({
              text: rawValue,
              format,
            }));
        } catch {
          native = null;
        }
      }
      if (closed) return [];
      const message =
        "Code reader unavailable. Check your connection and try again.";
      if (!thorough && performance.now() < retryAt) throw Error(message);
      try {
        worker ??= new Worker("/js/code-worker.js");
        const image = canvas
          .getContext("2d")
          .getImageData(0, 0, canvas.width, canvas.height);
        const codes = await timed(
          new Promise((resolve, reject) => {
            cancel = resolve;
            worker.onmessage = ({ data }) => (data ? resolve(data) : reject());
            worker.onerror = (e) => {
              e.preventDefault();
              reject();
            };
            worker.postMessage({ image, thorough }, [image.data.buffer]);
          }),
          8000,
          message,
        );
        cancel = null;
        return codes;
      } catch {
        reset();
        retryAt = performance.now() + 5000;
        throw Error(message);
      }
    },
  };
}

let loading;
async function loadTextLibrary() {
  if (window.Tesseract) return;
  loading ??= new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = "/vendor/tesseract.js";
    tag.onload = () => (window.Tesseract ? resolve() : reject());
    tag.onerror = reject;
    document.head.append(tag);
  }).catch((e) => {
    loading = null;
    throw e;
  });
  await loading;
}

export function textReader(language, progress) {
  let worker,
    stopped = false,
    cancel;
  // Tesseract reports some initialization errors only to errorHandler.
  // Terminating a worker can also leave its outstanding job unresolved.
  const interrupted = new Promise((_, reject) => {
    cancel = reject;
  });
  async function recognize(canvas, alternate) {
    if (!worker) {
      await loadTextLibrary();
      if (stopped) return;
      const root = location.origin + "/vendor/";
      worker = await Tesseract.createWorker(language, 1, {
        workerBlobURL: false,
        workerPath: root + "worker.min.js",
        corePath: root + "tesseract-core-lstm.js",
        langPath: root,
        logger: (m) => {
          if (!stopped && m.status === "recognizing text")
            progress(Math.round(m.progress * 100));
        },
        errorHandler: cancel,
      });
      if (stopped) {
        worker.terminate();
        return;
      }
    }
    const input = alternate ? canvas : documentImage(canvas);
    const { data } = await worker.recognize(
      input,
      {
        tessedit_pageseg_mode: alternate ? "11" : "6",
        rotateAuto: !alternate,
      },
      { text: true, blocks: true },
    );
    const lines = [];
    for (const block of data.blocks || [])
      for (const paragraph of block.paragraphs || [])
        for (const line of paragraph.lines || []) {
          const box = line.bbox;
          if (!box || !line.text?.trim()) continue;
          lines.push({
            text: line.text.trim(),
            confidence: line.confidence,
            x: box.x0 / input.width,
            y: box.y0 / input.height,
            width: (box.x1 - box.x0) / input.width,
            height: (box.y1 - box.y0) / input.height,
          });
        }
    return { text: data.text.trim(), confidence: data.confidence, lines };
  }
  function close() {
    if (stopped) return;
    stopped = true;
    cancel();
    worker?.terminate();
  }
  return {
    close,
    async read(canvas, alternate = false) {
      const message =
        "Could not load or run the text reader. Check your connection, retry or paste details.";
      try {
        return await timed(
          Promise.race([recognize(canvas, alternate), interrupted]),
          60000,
          message,
        );
      } catch {
        close();
        throw Error(message);
      }
    },
  };
}
