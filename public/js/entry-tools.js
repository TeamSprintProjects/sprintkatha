import { tr, language } from "./language.js";
import { dayKey } from "./ledger.js";
import { btn, esc, row, pair, empty } from "./ui.js";
import { activeEntries, installmentSchedule } from "./books.js";

export function interpret(raw) {
  const text = raw
    .trim()
    .replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) & 15))
    .replace(/(\d),(?=\d{3}\b)/g, "$1");
  const amounts = text.match(/\d+(?:\.\d+)?/g);
  const gave =
    /\b(?:paid|gave|give|spent|diye|diya|deye|dia|out)\b|دیے|دیا|ورکړل/i.test(
      text,
    );
  const got = /\b(?:received|got|mila|miley|liye|in)\b|ملے|وصول|واخیستل/i.test(
    text,
  );
  if (
    amounts?.length !== 1 ||
    !/^\d{1,9}(?:\.\d{1,2})?$/.test(amounts[0]) ||
    Number(amounts[0]) <= 0 ||
    gave === got ||
    /[-−]/.test(text)
  )
    throw Error("Use one positive amount and say given or received.");
  const name = text
    .replace(amounts[0], " ")
    .replace(
      /\b(?:paid|gave|give|spent|diye|diya|deye|dia|received|got|mila|miley|liye|to|from|ko|se|rs|pkr|rupees|cash|in|out)\b\.?|دیے|دیا|ورکړل|ملے|وصول|واخیستل|روپے|روپۍ|کو|سے|ته|څخه/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  return { name, amount: amounts[0], incoming: got };
}
export function voiceEntry({
  form,
  field,
  cashForm,
  partyEntry,
  stats,
  error,
  khata,
}) {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const permitted =
    window.isSecureContext &&
    (!document.permissionsPolicy?.allowsFeature ||
      document.permissionsPolicy.allowsFeature("microphone")) &&
    (!document.featurePolicy?.allowsFeature ||
      document.featurePolicy.allowsFeature("microphone"));
  form(
    "Voice or text entry",
    `<label>${tr("Language")}<select name="lang"><option value="en-PK">${tr("English")}</option><option value="ur-PK">اردو</option><option value="ps-PK">پښتو</option></select></label>` +
      (Speech && permitted
        ? btn("dictate", "Start microphone", "secondary")
        : `<p>${tr("Microphone recognition unavailable here. Type the details below.")}</p>`) +
      field(
        "Entry",
        "words",
        `required maxlength="150" placeholder="${tr("Received 5000 from Ahmed")}"`,
      ),
    "Review draft",
    (d) => {
      const { name, amount, incoming } = interpret(d.words);
      if (khata) {
        const people = stats.all.filter(
          (p) => p.name.toLowerCase() === name.toLowerCase(),
        );
        if (people.length !== 1)
          throw Error(
            "Enter an exact, unique account name or open that account directly.",
          );
        const p = people[0];
        partyEntry(p.id, p.supplier ? !incoming : incoming);
      } else cashForm(incoming);
      const target = document.querySelector("#modal form").elements;
      target.amount.value = amount;
      if (!khata) target.namedItem("name").value = name;
    },
    "Try “Ali ko 1500 diye” or “Received 5000 from Ahmed”. Your browser may process speech online. Review all fields before saving.",
  );
  document.querySelector("#modal [name=lang]").value = language + "-PK";
  const button = document.querySelector('#modal [data-action="dictate"]');
  if (!button) return;
  const modal = document.querySelector("#modal");
  button.onclick = (e) => {
    e.stopPropagation();
    if (
      !confirm(tr("Your browser may process speech online. Start recording?"))
    )
      return;
    const recognizer = new Speech();
    recognizer.lang = modal.querySelector("select").value;
    const stop = () => recognizer.abort();
    modal.addEventListener("close", stop, { once: true });
    recognizer.onresult = (e) => {
      if (button.isConnected)
        modal.querySelector('[name="words"]').value =
          e.results[0][0].transcript;
    };
    recognizer.onerror = () => {
      if (button.isConnected)
        error("Could not hear a clear entry. You can type it.");
    };
    recognizer.onend = () => {
      modal.removeEventListener("close", stop);
      button.disabled = false;
      button.textContent = tr("Start microphone");
    };
    try {
      recognizer.start();
      button.disabled = true;
      button.textContent = tr("Listening…");
    } catch {
      error("Use the text field to enter the details.");
    }
  };
}
export function upcoming(db, today = dayKey(Date.now())) {
  const active = new Set(activeEntries(db));
  const done = new Set();
  for (const t of active) if (t.repeats) done.add(t.repeats);
  return db.entries
    .flatMap((t, i) => {
      const number = db.entries.length - i;
      if (!active.has(t) || !t.next || done.has(number)) return [];
      return [
        {
          t,
          number,
          due: t.next,
          status: t.next <= today ? "Due" : "Upcoming",
        },
      ];
    })
    .sort((a, b) => a.due.localeCompare(b.due));
}
export function nextMonth(start) {
  return installmentSchedule(2, 2, start, 0, start)[1].due;
}
export function recurring({ db, show, money, form, field, update }, number) {
  const list = upcoming(db);
  if (number == null)
    return show(
      tr("Recurring payments"),
      list
        .map(({ number, t, due, status }) =>
          row(
            "repeat:" + number,
            t.name,
            due + " · " + tr(status),
            money(Math.abs(t.cash || t.funds)),
          ),
        )
        .join("") ||
        empty(
          "Choose a next date on a deposit or withdrawal to set up a reminder.",
        ),
    );
  const { t, due } = list.find((r) => r.number === number);
  form(
    t.name,
    pair("Due date", esc(due)) +
      pair("Account", esc(t.wallet || "Cash")) +
      pair(
        t.cash > 0 || t.funds > 0 ? "Deposit" : "Withdrawal",
        money(Math.abs(t.cash || t.funds)),
      ) +
      field(
        "Next due date · clear to end",
        "next",
        'type="date"',
        nextMonth(due),
      ),
    "Record this payment",
    (d) => update("repeat", { number, ...d }, "Payment recorded"),
    "Only confirm after the payment has happened. The entry will be dated today.",
  );
}
