import { title, icon } from "./ui.js";
import { preference } from "./session.js";
import { extract, acceptsScan } from "./extract.js";
import { pairingId } from "./access.js";
import {
  codeReader,
  textReader,
  frame,
  photoFrame,
  sample,
  quality,
} from "./vision.js";

const modes = {
  auto: "Automatic",
  contact: "Contact or CNIC",
  stock: "Product or barcode",
  receipt: "Bill or receipt",
  pair: "Sign-in QR only",
};
const tips = {
  auto: "Frame a code, card or receipt. Hold steady.",
  contact: "Keep the name and number in view. Hold steady.",
  stock: "Center the barcode, product label or invoice.",
  receipt: "Show the whole bill, including the total.",
  pair: "Point at the sign-in QR on your other device.",
};

export function camera({ mode = "auto", target, accept, validate }) {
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
    `<div class="inner">
    <div class="viewfinder"><video muted autoplay playsinline></video><div class="scan-guide"></div></div>
    <div class="lens" hidden>
      <button type="button" id="zoom" aria-label="Change zoom">1×</button>
      <button type="button" id="torch" aria-pressed="false" hidden>Light</button>
      <button type="button" id="flip" hidden>Switch camera</button>
    </div>
    <p class="scan-status" role="status">Allow camera access, or choose a photo.</p>
    <div class="inline"><button type="button" id="capture" class="primary" disabled>${icon("scan")} Capture</button>
    <button id="upload" type="button" class="secondary">Choose photo</button></div>
    <input id="photo" type="file" accept="image/*" hidden>
    <input id="take" type="file" accept="image/*" capture="environment" hidden>
    <button type="button" class="link" id="retry" hidden>Retry live camera</button>
    <label>Read as<select id="mode">${Object.entries(modes)
      .map(
        ([key, label]) => '<option value="' + key + '">' + label + "</option>",
      )
      .join("")}</select></label>
    <details><summary>Paste text or a code</summary>
    <div class="still" hidden><div></div><button type="button" id="rotate" class="secondary">Rotate &amp; retry</button></div>
    <textarea rows="4" maxlength="30000" autocomplete="off" spellcheck="false" aria-label="Scanned text"></textarea>
    <button id="paste" class="secondary" type="button">Read details</button></details>
    <p class="quiet">Images stay on this device. Review details before saving. Keep bank cards out of view.</p></div>`;
  document.body.append(panel);
  const $ = (s) => panel.querySelector(s);
  const video = $("video"),
    view = $(".viewfinder"),
    status = $(".scan-status"),
    capture = $("#capture"),
    selector = $("#mode"),
    details = $("details"),
    paste = $("textarea"),
    torch = $("#torch"),
    flip = $("#flip");
  selector.value = mode;
  // A specific form only accepts details that belong to that form.
  selector.closest("label").hidden = mode !== "auto";
  const autoText = preference("autoText") !== "off";
  const language = preference("ocr") === "dual" ? "eng+urd" : "eng";
  let closed = false,
    stream,
    devices = [],
    lensId = 0,
    zoom = 1;
  let reading = 0,
    busy = false,
    picking = false,
    timer,
    codes = codeReader(),
    ocr;
  let previous,
    stableSince = 0,
    nextText = 0;
  const say = (message) => {
    if (!closed && status.textContent !== message) status.textContent = message;
  };
  const live = () => stream && video.readyState >= 2 && video.videoWidth > 0;
  const current = (id) => !closed && reading === id;
  function resetFrame() {
    previous = null;
    stableSince = 0;
    nextText = performance.now() + 1300;
  }
  function controls(lock) {
    busy = lock;
    capture.disabled = lock || (!live() && $("#retry").hidden);
    $("#upload").disabled = lock;
    $("#rotate").disabled = lock;
    $("#paste").disabled = lock;
    $("#retry").disabled = lock;
    for (const button of $(".lens").children) button.disabled = lock;
  }
  function interrupt() {
    reading++;
    clearTimeout(timer);
    codes.close();
    ocr?.close();
    ocr = null;
    if (!closed) {
      codes = codeReader();
      resetFrame();
      controls(false);
    }
  }
  function release() {
    lensId++;
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    stream = null;
    $(".lens").hidden = true;
  }
  function close() {
    if (closed) return;
    closed = true;
    interrupt();
    release();
    window.removeEventListener("hashchange", close);
    window.removeEventListener("pagehide", close);
    document.removeEventListener("visibilitychange", background);
    panel.close();
    panel.remove();
  }
  function background() {
    if (document.hidden && !picking) close();
  }
  window.addEventListener("hashchange", close);
  window.addEventListener("pagehide", close);
  document.addEventListener("visibilitychange", background);
  panel.onclose = close;
  $("#stop").onclick = close;
  panel.showModal();

  function parse(raw, format) {
    const selected = selector.value;
    const id = pairingId(raw);
    if (id && ["auto", "pair"].includes(selected)) return { kind: "pair", id };
    if (selected === "pair") return null;
    const data = extract(raw, format, selected);
    return acceptsScan(data, selected, target) ? data : null;
  }
  function finish(data) {
    const problem = validate?.(data);
    if (problem) {
      say(problem);
      return;
    }
    const selected = selector.value;
    close();
    accept(data, selected);
  }
  function mismatch() {
    if (selector.value === "pair")
      return "No matching sign-in QR. Keep the whole square visible.";
    if (selector.value === "receipt")
      return "No readable total. Include the full amount or paste it as “Total 500”.";
    if (selector.value === "contact")
      return "Include a name and phone, email or CNIC number.";
    if (selector.value === "stock")
      return "Show a readable barcode or product label.";
    return "No clear match. Move closer or select a document type.";
  }
  function schedule() {
    clearTimeout(timer);
    if (!closed && stream && !busy && !picking && !details.open)
      timer = setTimeout(() => scan(), 300);
  }
  async function readDocument(image, id, manual, reference) {
    controls(true);
    say("Reading text on this device…");
    ocr ??= textReader(language, (n) => say("Reading text · " + n + "%"));
    let best;
    for (const alternate of [false, true]) {
      const output = await ocr.read(image, alternate);
      if (!current(id)) return;
      if (
        !manual &&
        (!live() ||
          quality(sample(frame(video, 900, zoom)), reference) !== "steady")
      ) {
        resetFrame();
        say("The view changed. Hold steady to try again.");
        return;
      }
      const data = parse(output.text, "text");
      if (!best || output.confidence > best.confidence) best = output;
      if (data && output.confidence >= 55) return finish(data);
    }
    if (manual && (!paste.value || !$(".still").hidden)) {
      $(".still div").replaceChildren(image);
      $(".still").hidden = false;
      paste.value = best.text.slice(0, 30000);
      $("summary").textContent = "Check or correct scanned text";
      details.open = true;
      say("Unclear scan. Rotate the photo, correct the text or try again.");
      $(".still").scrollIntoView({ block: "nearest" });
    } else say(mismatch());
  }
  async function scan(file = null, manual = false) {
    if (closed || busy || picking || (!manual && details.open)) return;
    const id = ++reading;
    if (manual) {
      controls(true);
      say("Checking for codes…");
    }
    try {
      if (!file && !live()) return;
      const image =
        file instanceof HTMLCanvasElement
          ? file
          : file
            ? await photoFrame(file)
            : frame(video, manual ? 2200 : 900, zoom);
      if (!current(id)) return;
      const now = performance.now();
      const pixels = sample(image);
      const state = quality(pixels, previous);
      previous = pixels;
      if (state !== "steady") stableSince = now;
      const pair = selector.value === "pair";
      const documentDue =
        !pair &&
        (manual ||
          (autoText &&
            state === "steady" &&
            now - stableSince >= 900 &&
            now >= nextText));
      const full = documentDue && !manual ? frame(video, 2200, zoom) : image;
      let found = [],
        codeError;
      try {
        found = await codes.read(
          full,
          manual || documentDue || (pair && state === "steady"),
        );
      } catch (e) {
        codeError = e.message;
      }
      if (!current(id)) return;
      const matches = found
        .filter((code) => code.text)
        .map((code) => parse(code.text, code.format))
        .filter(Boolean);
      if (matches.length > 1) {
        say("Multiple codes found. Zoom in on one code.");
        return;
      }
      if (matches.length === 1) return finish(matches[0]);
      if (documentDue) {
        await readDocument(full, id, manual, pixels);
        if (current(id)) nextText = performance.now() + 3200;
      } else if (pair && codeError) say(codeError);
      else if (manual || found.length) say(mismatch());
      else if (state === "dark")
        say("Too dark. Add light or move to a brighter spot.");
      else if (state === "blank")
        say("Move closer and bring the print into focus.");
      else if (state === "moving") say(tips[selector.value]);
      else if (codeError)
        say("Codes unavailable. Capture printed text or try again.");
      else if (!pair && !autoText)
        say("Codes scan automatically. Press Capture for printed text.");
    } catch (e) {
      if (current(id)) {
        ocr?.close();
        ocr = null;
        nextText = performance.now() + 5000;
        say(e.message || "Could not read this image. Try a clearer photo.");
      }
    } finally {
      if (current(id)) {
        controls(false);
        schedule();
      }
    }
  }

  function pick(input) {
    interrupt();
    picking = true;
    input.click();
  }
  for (const input of [$("#photo"), $("#take")]) {
    input.oncancel = () => {
      picking = false;
      if (stream) video.play().catch(() => {});
      schedule();
    };
    input.onchange = () => {
      picking = false;
      const file = input.files[0];
      input.value = "";
      if (stream && video.paused) video.play().catch(() => {});
      if (file) scan(file, true);
      else schedule();
    };
  }
  capture.onclick = () => {
    if (!live()) return pick($("#take"));
    interrupt();
    scan(null, true);
  };
  $("#upload").onclick = () => pick($("#photo"));
  selector.onchange = () => {
    interrupt();
    say(tips[selector.value]);
    schedule();
  };
  details.ontoggle = () => {
    interrupt();
    if (!details.open) {
      $("summary").textContent = "Paste text or a code";
      $(".still div").replaceChildren();
      $(".still").hidden = true;
      paste.value = "";
      if (live()) say(tips[selector.value]);
      schedule();
    }
  };
  $("#rotate").onclick = () => {
    const source = $(".still canvas");
    const rotated = document.createElement("canvas");
    rotated.width = source.height;
    rotated.height = source.width;
    const ctx = rotated.getContext("2d");
    ctx.translate(rotated.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(source, 0, 0);
    $(".still div").replaceChildren(rotated);
    paste.value = "";
    scan(rotated, true);
  };
  $("#paste").onclick = () => {
    const raw = paste.value.trim();
    const data = parse(raw, /^[\w.-]+$/.test(raw) ? "code" : "text");
    if (data) finish(data);
    else say(mismatch());
  };

  function setZoom(value) {
    zoom = value;
    video.style.transform = "scale(" + zoom + ")";
    $("#zoom").textContent = zoom + "×";
    resetFrame();
  }
  $("#zoom").onclick = () => {
    interrupt();
    setZoom(zoom === 1 ? 1.5 : zoom === 1.5 ? 2 : 1);
    schedule();
  };
  torch.onclick = async () => {
    const track = stream?.getVideoTracks()[0];
    const enabled = torch.getAttribute("aria-pressed") !== "true";
    try {
      await track.applyConstraints({ advanced: [{ torch: enabled }] });
      torch.setAttribute("aria-pressed", String(enabled));
      resetFrame();
    } catch {
      say("Light unavailable. Try brighter surroundings.");
    }
  };
  flip.onclick = () => {
    const index = devices.findIndex(
      (d) => d.deviceId === stream.getVideoTracks()[0].getSettings().deviceId,
    );
    start(devices[(index + 1) % devices.length].deviceId);
  };
  function unavailable(message) {
    release();
    view.hidden = true;
    $("#retry").hidden = false;
    capture.textContent = "Take photo";
    controls(busy);
    if (!busy) say(message);
  }
  async function start(deviceId) {
    interrupt();
    release();
    const token = lensId;
    view.hidden = false;
    $("#retry").hidden = true;
    capture.innerHTML = icon("scan") + " Capture";
    capture.disabled = true;
    flip.hidden = torch.hidden = true;
    torch.setAttribute("aria-pressed", "false");
    setZoom(1);
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        return unavailable(
          "Live camera requires HTTPS and a supported browser. Take or choose a photo.",
        );
      const constraints = deviceId
        ? { deviceId: { exact: deviceId } }
        : { facingMode: { ideal: preference("camera") || "environment" } };
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...constraints,
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      if (token !== lensId) return media.getTracks().forEach((t) => t.stop());
      stream = media;
      const track = stream.getVideoTracks()[0];
      track.onended = () => {
        if (token === lensId)
          unavailable("Camera disconnected. Retry or choose a photo.");
      };
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      if (token !== lensId) return;
      $(".lens").hidden = false;
      controls(busy);
      resetFrame();
      if (!busy && !details.open && !picking) say(tips[selector.value]);
      schedule();
      const capabilities = track.getCapabilities?.() || {};
      torch.hidden = !capabilities.torch;
      if (capabilities.focusMode?.includes("continuous"))
        track
          .applyConstraints({ advanced: [{ focusMode: "continuous" }] })
          .catch(() => {});
      navigator.mediaDevices
        .enumerateDevices?.()
        .then((list) => {
          if (token !== lensId) return;
          devices = list.filter((d) => d.kind === "videoinput" && d.deviceId);
          flip.hidden = devices.length < 2;
        })
        .catch(() => {});
    } catch (e) {
      if (token !== lensId) return;
      unavailable(
        e.name === "NotAllowedError"
          ? "Allow camera access in your browser’s site settings, or take a photo."
          : "Camera unavailable. Close other camera apps, retry or choose a photo.",
      );
    }
  }
  video.onresize = () => {
    if (!video.videoWidth) return;
    view.style.aspectRatio = String(
      Math.max(0.84, Math.min(1.9, video.videoWidth / video.videoHeight)),
    );
    resetFrame();
  };
  $("#retry").onclick = () => start();
  start();
}
