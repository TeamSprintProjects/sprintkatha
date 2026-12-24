import { tr } from "./language.js";
if ("serviceWorker" in navigator && isSecureContext) {
  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", {
        updateViaCache: "none",
      });
      const ready = () => {
        if (reg.waiting && navigator.serviceWorker.controller)
          document.querySelector("#toast").textContent = tr(
            "Update ready. Close all Sprint Katha tabs to install.",
          );
      };
      ready();
      function observe() {
        const worker = reg.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "redundant" && !reg.active)
            document.querySelector("#toast").textContent = tr(
              "Offline files unavailable. Stay connected.",
            );
          ready();
        });
      }
      observe();
      reg.addEventListener("updatefound", observe);
    } catch {
      document.querySelector("#toast").textContent = tr(
        "Offline files unavailable. Stay connected.",
      );
    }
  });
}
