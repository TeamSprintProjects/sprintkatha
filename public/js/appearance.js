// Set the display preference before the first paint, independently of shop data.
(() => {
  const key = "sprint-katha.theme";
  const html = document.documentElement;
  function apply(theme) {
    html.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content =
      theme === "light" ? "#f5f6fc" : "#101119";
  }
  try {
    apply(localStorage.getItem(key) === "light" ? "light" : "dark");
  } catch {
    apply("dark");
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".theme-switch")) return;
    const next = html.dataset.theme === "light" ? "dark" : "light";
    apply(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      /* Private browsing can disable storage. */
    }
  });
})();
