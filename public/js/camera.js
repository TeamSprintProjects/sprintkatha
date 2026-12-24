import { title, icon } from "./ui.js";
import { preference } from "./session.js";
import { extract } from "./extract.js";
import { pairingId } from "./access.js";

const assets = new Map();
function script(file) {
  if (!assets.has(file))
    assets.set(
      file,
      new Promise((resolve, reject) => {
        const tag = document.createElement("script");
        tag.src = "/vendor/" + file + ".js";
        tag.onload = resolve;
        tag.onerror = () => {
          assets.delete(file);
          reject(Error("Scanner files unavailable. Check your connection."));
        };
        document.head.append(tag);
      }),
    );
  return assets.get(file);
}
let reader;
async function barcode(canvas) {
  await script("zxing");
  reader ??= ZXingWASM.prepareZXingModule({
    overrides: { locateFile: () => "/vendor/zxing_reader.wasm" },
    fireImmediately: true,
  });
  await reader;
  const image = canvas
    .getContext("2d")
    .getImageData(0, 0, canvas.width, canvas.height);
  return (
    await ZXingWASM.readBarcodes(image, {
      maxNumberOfSymbols: 1,
      tryHarder: true,
    })
  )[0];
}
export function camera({ mode = "auto", accept }) {
  const panel = document.createElement("dialog");
  panel.className = "camera-panel";
  panel.setAttribute("aria-label", "Sprint Camera");
  panel.innerHTML =
    title(
      "Sprint Camera",
      '<button class="tool" id="stop" aria-label="Close camera">' +
        icon("x") +
        "</button>",
    ) +
    `<div class="inner"><div class="viewfinder"><video autoplay muted playsinline></video><div></div></div>
    <p class="scan-status" role="status">Allow camera access, or choose an image.</p>
    <div class="inline"><button type="button" id="capture" class="primary" disabled>${icon("scan")} Capture</button>
    <button id="upload" type="button" class="secondary">Choose photo</button></div>
    <input id="photo" type="file" accept="image/*" hidden>
    <label>Read as<select id="mode">${Object.entries({
      auto: "Automatic",
      contact: "Contact or CNIC",
      stock: "Product or barcode",
      receipt: "Bill or receipt",
      pair: "Sign-in QR only",
    })
      .map(
        ([key, label]) => '<option value="' + key + '">' + label + "</option>",
      )
      .join("")}</select></label>
    <details><summary>Paste text or a code</summary><textarea rows="4" maxlength="30000" aria-label="Scanned text"></textarea>
    <button id="paste" class="secondary" type="button">Read details</button></details>
    <p class="quiet">Images stay on this device. Review details before saving. Keep bank cards out of view.</p></div>`;
  document.body.append(panel);
  const $ = (s) => panel.querySelector(s),
    video = $("video"),
    status = $(".scan-status"),
    capture = $("#capture");
  $("#mode").value = mode;
  if (mode === "pair") $("#mode").closest("label").hidden = true;
  let stream,
    timer,
    worker,
    reading = false,
    autoAt = Infinity,
    closed = false,
    picking = false,
    queued = false;
  const stop = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    worker?.terminate();
    window.removeEventListener("hashchange", close);
    window.removeEventListener("pagehide", close);
    document.removeEventListener("visibilitychange", background);
    panel.remove();
  };
  const close = () => {
    panel.close();
    stop();
  };
  const background = () => {
    if (document.hidden && stream && !picking) close();
  };
  window.addEventListener("hashchange", close);
  window.addEventListener("pagehide", close);
  document.addEventListener("visibilitychange", background);
  panel.onclose = stop;
  $("#stop").onclick = close;
  panel.showModal();
  function result(raw, format) {
    if (closed) return;
    const mode = $("#mode").value;
    const id = pairingId(raw);
    if (mode === "pair" && !id)
      throw Error("Scan the sign-in QR from this Sprint Katha site.");
    const data = id ? { kind: "pair", id } : extract(raw, format);
    if (!id && mode === "contact" && !["cnic", "contact"].includes(data?.kind))
      throw Error(
        "No contact details found. Try a clearer photo or another mode.",
      );
    if (!id && mode === "receipt" && !data?.amount && !data?.items?.length)
      throw Error(
        "Could not find a total. Include the whole bill and try again.",
      );
    if (!data)
      throw Error(
        "No supported details found. Try better lighting or paste text.",
      );
    close();
    accept(data, mode);
  }
  function frame(source) {
    const w = source.videoWidth || source.width,
      h = source.videoHeight || source.height;
    if (!w || !h) throw Error("Camera is starting.");
    const canvas = document.createElement("canvas"),
      scale = Math.min(1, 1800 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas
      .getContext("2d", { willReadFrequently: true })
      .drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  let readingId = 0;
  async function recognize(canvas, id) {
    status.textContent = "Reading text on this device…";
    await script("tesseract");
    if (closed) return;
    const root = location.origin + "/vendor/";
    const language = preference("ocr") === "dual" ? "eng+urd" : "eng";
    if (!worker) {
      worker = await Tesseract.createWorker(language, 1, {
        workerBlobURL: false,
        workerPath: root + "worker.min.js",
        corePath: root + "tesseract-core-lstm.wasm.js",
        langPath: root,
        errorHandler: () => {
          status.textContent =
            "Could not load the text reader. Try again or paste text.";
        },
        logger: (m) => {
          if (m.status === "recognizing text")
            status.textContent =
              "Reading text · " + Math.round(m.progress * 100) + "%";
        },
      });
      if (closed) {
        worker.terminate();
        return;
      }
      await worker.setParameters({ tessedit_pageseg_mode: "6" });
    }
    const { data } = await worker.recognize(canvas);
    if (!closed && readingId === id) result(data.text, "text");
  }
  async function read(source, manual = false) {
    if (reading || closed) return;
    reading = true;
    try {
      const canvas = frame(source);
      const mode = $("#mode").value;
      const auto =
        performance.now() >= autoAt && preference("autoText") !== "off";
      const code = await barcode(canvas);
      if (closed) return;
      if (code?.text) {
        const parsed = extract(code.text, code.format);
        const compatible =
          mode === "auto" ||
          mode === "stock" ||
          (mode === "contact" && ["contact", "cnic"].includes(parsed?.kind)) ||
          (mode === "receipt" && parsed?.kind === "receipt");
        if (pairingId(code.text) || (compatible && parsed))
          return result(code.text, code.format);
      }
      if (mode === "pair") {
        if (manual)
          throw Error("No matching QR found. Keep the whole square visible.");
        return;
      }
      if (manual || auto) {
        autoAt = Infinity;
        capture.disabled = $("#upload").disabled = true;
        let timeout;
        try {
          await Promise.race([
            recognize(canvas, ++readingId),
            new Promise((_, reject) => {
              timeout = setTimeout(
                () =>
                  reject(
                    Error(
                      "Text reading timed out. Close the camera and try again.",
                    ),
                  ),
                60000,
              );
            }),
          ]);
        } finally {
          readingId++;
          clearTimeout(timeout);
        }
      }
    } catch (e) {
      autoAt = Infinity;
      status.textContent =
        e.message || "Could not read this image. Try another photo.";
    } finally {
      reading = false;
      capture.disabled = !video.videoWidth;
      $("#upload").disabled = false;
    }
  }
  const tick = async () => {
    if (closed) return;
    if (!picking && !video.paused && video.readyState >= 2) {
      const captureNow = queued;
      queued = false;
      await read(video, captureNow);
    }
    if (!closed) timer = setTimeout(tick, 300);
  };
  capture.onclick = () => {
    if (!reading) read(video, true);
    else queued = true;
  };
  $("#upload").onclick = () => {
    picking = true;
    $("#photo").click();
  };
  $("#photo").oncancel = () => {
    picking = false;
  };
  $("textarea").onfocus = () => {
    autoAt = Infinity;
  };
  $("#photo").onchange = async (e) => {
    picking = false;
    autoAt = Infinity;
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || closed) return;
    if (file.size > 15000000) {
      status.textContent = "Choose an image under 15 MB.";
      return;
    }
    try {
      const image = await createImageBitmap(file);
      while (reading && !closed) await new Promise((r) => setTimeout(r, 60));
      await read(image, true);
      image.close();
    } catch {
      status.textContent = "Unsupported image. Try a JPG or PNG.";
    }
  };
  $("#paste").onclick = () => {
    try {
      const raw = $("textarea").value.trim();
      result(raw, /^[\w.-]+$/.test(raw) ? "code" : "text");
    } catch (e) {
      status.textContent = e.message;
    }
  };
  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: preference("camera") || "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      if (closed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.srcObject = stream;
      await video.play();
      capture.disabled = false;
      autoAt = performance.now() + 2800;
      status.textContent =
        mode === "pair"
          ? "Point at the QR on your other device."
          : "Hold steady. Codes are read automatically.";
      tick();
    } catch {
      status.textContent =
        "Camera unavailable. Allow access on HTTPS, choose a photo or paste text.";
      $(".viewfinder").hidden = true;
    }
  })();
}
