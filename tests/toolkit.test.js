import test from "node:test";
import assert from "node:assert/strict";
import { areas, groups } from "../public/js/tool-views.js";
import {
  kitLinks,
  kitMatches,
  library,
  selectedTool,
  toolDetail,
} from "../public/js/toolkit.js";
import { paths } from "../public/js/icons.js";
import { directory } from "../public/js/extras.js";
import { changeLanguage, tr } from "../public/js/language.js";
import { readHome } from "../public/js/customize.js";

import { newBusiness, summary } from "../public/js/ledger.js";
import { linksFor } from "../public/js/work-tools.js";
const db = newBusiness("Store", "Owner");
const model = {
  db,
  stats: summary(db),
  money: String,
  code: "PKR",
  metrics: [],
  alerts: [],
  hidden: true,
};

test("Tools provides a unique deep link and Home shortcut for every workspace", () => {
  const links = kitLinks.map(([key]) => key);
  assert.equal(new Set(links).size, areas.length);
  const index = library(directory);
  assert.doesNotMatch(index, /undefined/);
  for (const { id, icon, group, panels } of areas) {
    assert.ok(index.includes(`href="#tools/${id}"`), id);
    assert.ok(paths[icon], icon);
    assert.ok(groups[group]);
    assert.ok(panels.length);
    assert.equal(selectedTool("#tools/" + id + "/99").panel, panels[0]);
    assert.equal(selectedTool("#tools/" + id + "/invalid").panel, panels[0]);
  }
  assert.equal(selectedTool("#settings/pos"), null);
  assert.equal(selectedTool("#tools/unknown"), null);
  const sections = ["overview", "upcoming", "low"];
  assert.deepEqual(readHome(JSON.stringify({ links, sections })), {
    links,
    sections,
  });
  assert.deepEqual(readHome(null).sections, []);
});

test("Every live workspace renders in all three interface languages without submitting form data", () => {
  try {
    for (const language of ["en", "ur", "ps"]) {
      changeLanguage(language);
      for (const area of areas) {
        for (const [index, panel] of area.panels.entries()) {
          const hash = `#tools/${area.id}/${index}`;
          const view = selectedTool(hash);
          assert.equal(view.panel, panel);
          const html = toolDetail(view, model);
          assert.doesNotMatch(
            html,
            /undefined|Preview only|<form|type="submit"|formaction=|data-review/,
            hash,
          );
          assert.ok(linksFor(view).length > 0, hash);
          for (const [action, title] of linksFor(view)) {
            assert.ok(title && action, hash);
            assert.ok(
              html.includes('data-action="' + action + '"') ||
                html.includes('href="#' + action + '"'),
              hash + " " + action,
            );
          }
          if (language !== "en")
            for (const key of [
              area.name,
              panel.title,
              ...area.actions.map((a) => a[1]),
            ]) {
              assert.notEqual(tr(key), key, language + " " + key);
            }
        }
      }
    }
  } finally {
    changeLanguage("en");
  }
});

test("Tool menu omits empty subscription and platform administration screens", () => {
  const libraryHtml = library(directory);
  for (const id of ["admin", "plans"]) {
    assert.equal(selectedTool("#tools/" + id), null);
    assert.ok(!libraryHtml.includes("#tools/" + id));
  }
  for (const area of areas)
    for (const [index, panel] of area.panels.entries()) {
      const view = { area, index, panel };
      const html = toolDetail(view, model);
      for (const [action] of linksFor(view)) {
        assert.ok(
          html.split('data-action="' + action + '"').length <= 2,
          area.id + " " + action,
        );
      }
    }
});

test("Search reaches the relevant workspace by field, provider, calculator and translated name", () => {
  assert.match(kitMatches("POS"), /kit:pos\/0/);
  assert.equal(kitMatches(" Apple "), "");
  assert.match(kitMatches(" Google "), /kit:account\/0/);
  assert.match(kitMatches("Custom invoice"), /kit:invoices\/0/);
  assert.match(kitMatches("Porcelain"), /kit:invoices\/0/);
  assert.match(kitMatches("GST calculator"), /kit:calculators\/0/);
  assert.match(kitMatches("EMI"), /kit:calculators\/0/);
  assert.match(kitMatches("Second method"), /kit:pos\/1/);
  assert.equal(kitMatches(""), "");
  try {
    for (const lang of ["ur", "ps"]) {
      changeLanguage(lang);
      assert.match(kitMatches(tr("Point of sale")), /kit:pos\/0/);
    }
  } finally {
    changeLanguage("en");
  }
});
