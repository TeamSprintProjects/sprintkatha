// Apply browser-only display preferences before first paint.
(() => {
  const html = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: light)");
  const keys = {
    mode: "sprint-katha.theme",
    accent: "sk.accent",
    size: "sk.size",
  };
  const supported = {
    mode: ["dark", "light", "system"],
    accent: ["violet", "ocean", "emerald", "rose"],
    size: ["standard", "large", "xl"],
  };
  function apply(name, value) {
    const options = supported[name];
    if (!options) return;
    html.dataset[name] = options.includes(value) ? value : options[0];
    if (name === "mode") {
      const mode = html.dataset.mode;
      const light = mode === "system" ? system.matches : mode === "light";
      html.dataset.theme = light ? "light" : "dark";
      document.querySelector('meta[name="theme-color"]').content = light
        ? "#f5f6fc"
        : "#101119";
    }
    document
      .querySelectorAll('[data-display="' + name + '"]')
      .forEach((b) =>
        b.setAttribute("aria-pressed", b.dataset.value === html.dataset[name]),
      );
  }
  for (const [name, key] of Object.entries(keys)) {
    let value;
    try {
      value = localStorage.getItem(key);
    } catch {
      /* Private browsing */
    }
    apply(name, value);
  }
  system.addEventListener?.("change", () => apply("mode", html.dataset.mode));
  document.addEventListener("click", (e) => {
    const button = e.target.closest(".theme-switch,[data-display]");
    if (!button) return;
    const name = button.dataset.display || "mode";
    const value =
      button.dataset.value ||
      (html.dataset.theme === "light" ? "dark" : "light");
    apply(name, value);
    try {
      localStorage.setItem(keys[name], value);
    } catch {
      /* Use the current document only. */
    }
  });
})();
