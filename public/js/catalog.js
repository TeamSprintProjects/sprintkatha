import { tr } from "./language.js";
import { catalog, businessTypes } from "./catalog-data.js";
export { catalog, businessTypes };
export function suggestItems(host, type, stock, input) {
  const select = host.querySelector("select"),
    options = host.querySelector(".suggestions");
  for (const name of businessTypes) select.add(new Option(tr(name), name));
  select.value = businessTypes.includes(type) ? type : "Retail shop";
  function draw() {
    options.replaceChildren();
    for (const name of catalog[select.value]) {
      if (stock.some((p) => p.name.toLowerCase() === name.toLowerCase()))
        continue;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = name;
      button.onclick = () => {
        input.value = name;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.scrollIntoView({ block: "nearest" });
      };
      options.append(button);
    }
    if (!options.childElementCount)
      options.textContent =
        "All suggestions are already in Inventory. Type a different product name.";
  }
  select.onchange = draw;
  draw();
}
