import { preference } from "./session.js";
import { labels } from "./translations.js";

export const languages = {
  en: "English",
  ur: "اردو",
  ps: "پښتو (خیبر پښتونخوا)",
};
export let language;
function apply(value) {
  language = Object.hasOwn(languages, value) ? value : "en";
  if (typeof document !== "undefined") {
    document.documentElement.lang = language === "en" ? "en" : language + "-PK";
    document.documentElement.dir = language === "en" ? "ltr" : "rtl";
  }
}
apply(preference("language"));

export function changeLanguage(value) {
  apply(value);
  preference("language", language);
}

// Translate interface copy at the point of display. Ledger values stay unchanged.
export function tr(label) {
  if (language === "en" || typeof label !== "string") return label;
  const numbered =
    /^(Bill|Quote|Purchase order|Reverse entry|Return · Bill|Entry) (#\d+)$/.exec(
      label,
    );
  if (numbered) return tr(numbered[1]) + " \u2066" + numbered[2] + "\u2069";
  if (!Object.hasOwn(labels, label)) return label;
  return labels[label][language === "ur" ? 0 : 1];
}

// Localize system-generated references without editing the stored entry.
export function entryLabel(entry) {
  const { note, bill, returnOf, reverses } = entry;
  for (const [prefix, id] of [
    ["Bill #", bill],
    ["Return #", returnOf],
    ["Reversal #", reverses],
  ]) {
    if (id && note === prefix + id)
      return tr(prefix) + (language === "en" ? "" : " ") + id;
  }
  return tr(note);
}
