import test from "node:test";
import assert from "node:assert/strict";
import { readHome } from "../public/js/customize.js";
import { changeLanguage, tr } from "../public/js/language.js";
import { actions, bottomMenu, heading, menu, fmt } from "../public/js/ui.js";
import { directory } from "../public/js/extras.js";

test("Home defaults to quick links only, even when saved preferences are missing or corrupt", () => {
  for (const raw of [null, "{", "{}", '{"links":"stock","sections":[]}']) {
    assert.deepEqual(readHome(raw), {
      links: actions.map(([id]) => id),
      sections: [],
    });
  }
});

test("Home accepts only known shortcuts and panels and allows removing all shortcuts", () => {
  assert.deepEqual(
    readHome(
      JSON.stringify({
        links: ["logout", "supplier", "supplier", "preview:helper", "bad"],
        sections: ["date", "unknown", "bills"],
      }),
    ),
    { links: ["supplier", "preview:helper"], sections: ["date", "bills"] },
  );
  assert.deepEqual(readHome('{"links":[],"sections":[]}'), {
    links: [],
    sections: [],
  });
});

test("Page headings preserve shop names and omit account badges in each language", () => {
  try {
    for (const lang of ["en", "ur", "ps"]) {
      changeLanguage(lang);
      const shop = { id: "shop", name: "Home" };
      for (const [id] of menu) {
        const page = heading(shop, id);
        assert.doesNotMatch(page, /class="tag"/);
        assert.match(page, /\bHome\b/);
      }
      if (lang !== "en")
        for (const [, name] of [
          ...menu,
          ...actions,
          ...bottomMenu,
          ...directory,
        ])
          assert.notEqual(tr(name), name, name);
    }
  } finally {
    changeLanguage("en");
  }
});

test("Pakistani Pashto date labels follow Karachi local time", () => {
  try {
    changeLanguage("ps");
    const stamp = Date.parse("2025-12-31T20:35:00Z");
    assert.equal(
      fmt(stamp, {
        weekday: "long",
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
      "زیارت، 1 جنوري 2026",
    );
  } finally {
    changeLanguage("en");
  }
});

test("Edit links stays through redraws on the first visit and moves to Settings on later visits", async (t) => {
  const store = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  const render = (mod) => {
    const grid = { dataset: {} };
    mod.renderHome({
      querySelector: (selector) => (selector === ".links" ? grid : {}),
    });
    return grid.innerHTML;
  };
  const first = await import("../public/js/customize.js?first");
  assert.match(render(first), /edit-links/);
  assert.match(render(first), /edit-links/);
  const next = await import("../public/js/customize.js?next");
  assert.doesNotMatch(render(next), /edit-links/);
  assert.match(next.displaySettings(), /data-action="customize"/);
});
