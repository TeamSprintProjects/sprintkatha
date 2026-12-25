import { tr } from "./language.js";

// Keep status text in the login card so it never covers sign-in controls
// or the instructions for recovering an old book on a narrow screen.
function installNotice(message) {
  const panel = document.querySelector("#welcome:not([hidden]) .signin");
  if (panel) {
    let status = panel.querySelector(".install-status");
    if (!status) {
      status = document.createElement("p");
      status.className = "notice install-status";
      status.setAttribute("role", "status");
      panel.append(status);
    }
    status.textContent = tr(message);
    return;
  }
  const toast = document.querySelector("#toast");
  const text = tr(message);
  toast.textContent = text;
  setTimeout(() => {
    if (toast.textContent === text) toast.textContent = "";
  }, 8000);
}

if ("serviceWorker" in navigator && isSecureContext) {
  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", {
        updateViaCache: "none",
      });
      const ready = () => {
        if (reg.waiting && navigator.serviceWorker.controller)
          installNotice(
            "Update ready. Close all Sprint Katha tabs to install.",
          );
      };
      ready();
      function observe() {
        const worker = reg.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "redundant" && !reg.active)
            installNotice("Offline files unavailable. Stay connected.");
          ready();
        });
      }
      observe();
      reg.addEventListener("updatefound", observe);
    } catch {
      installNotice("Offline files unavailable. Stay connected.");
    }
  });
}
