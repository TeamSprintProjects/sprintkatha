import { tr } from "./language.js";
import { firebaseForm } from "./firebase-access.js";
import { icon, menu, themeButton } from "./ui.js";
import { mountSetup } from "./setup.js";

import { activate, leaveAccess, phoneScreen, deviceScreen } from "./access.js";
const query = new URLSearchParams(location.search);
if (query.has("state") && (query.has("code") || query.has("error")))
  history.replaceState(null, "", "/#oauth");
const welcome = document.querySelector("#welcome");
const root = document.querySelector("#root");
const google = `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24">
<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.56c2.08-1.92 3.28-4.74 3.28-8.1Z"/>
<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/>
<path fill="#FBBC05" d="M5.84 14.1a6.61 6.61 0 0 1 0-4.2V7.05H2.18a11.01 11.01 0 0 0 0 9.9l3.66-2.85Z"/>
<path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.82 6.05L5.84 9.9A6.57 6.57 0 0 1 12 5.36Z"/></svg>`;
const choices = () => `
<h1>${tr("Welcome")}</h1>
<p class="subtitle">${tr("Sign in to open your saved businesses on any device.")}</p>
<div class="methods">
<a class="choice google" href="#google">${google}${tr("Continue with Google")}</a>
<a class="choice phone email-choice" href="#email">${icon("lock-keyhole", 21)}${tr("Email & password")}</a>
</div>
<div class="auth-links"><a class="phone-option" href="#phone">${icon("smartphone", 17)} ${tr("Continue with phone")}</a><a href="#device">${icon("scan", 17)} ${tr("QR sign-in")}</a></div>
<p class="guest-hint">${icon("monitor", 16)}<span>${tr("Used guest mode before? Sign in on that device, then choose Link guest records in Settings.")}</span></p>
`;
const screens = () => ({
  login: choices(),
  email: firebaseForm(),
  "firebase-email": firebaseForm(),
  "firebase-create": firebaseForm(),
  "firebase-reset": firebaseForm(),
  "firebase-link": firebaseForm(true),
  google: `<h1>${tr("Google sign-in")}</h1><p class="subtitle">${tr("Connecting to Google…")}</p>`,
  oauth: `<h1>${tr("Google sign-in")}</h1><p class="subtitle">${tr("Checking your account…")}</p>`,
  phone: phoneScreen(),
  "link-phone": phoneScreen(true),
  device: deviceScreen(),
});
const info = {
  guide: {
    title: "How it works",
    icon: "book-open-text",
    intro: "Sprint Katha helps small businesses track sales, stock and credit.",
    sections: [
      [
        "store",
        "Choose a business",
        "Sign in to open your saved businesses on any device.",
      ],
      [
        "user-round-plus",
        "Open a customer khata",
        "On Home or Customers, tap the round button in the bottom corner. Add the customer’s name and any opening balance, then record credit or cash received.",
      ],
      [
        "receipt-text",
        "Record a sale",
        "Add stock, then choose New bill. A cash sale increases cash in hand. A credit sale adds to the customer’s balance. Both reduce stock.",
      ],
      [
        "chart-no-axes-combined",
        "Check the day’s totals",
        "Open Reports for cash in, cash out and overdue accounts. Use the eye icon to hide amounts while you’re at the counter.",
      ],
    ],
  },
  terms: {
    title: "Terms & conditions",
    icon: "scroll-text",
    intro: "These terms describe Sprint Katha by Team Sprint.",
    sections: [
      [
        "book-open",
        "Account access",
        "Keep sign-in and recovery codes private. Only approve a QR code shown on your own device. Approval gives full access to your businesses.",
      ],
      [
        "users",
        "Your responsibilities",
        "Only enter information you have permission to use. Get consent before importing contacts or saving ID numbers. Check every scanned record before saving.",
      ],
      [
        "wallet",
        "Financial records",
        "Sprint Katha records entries. It does not process payments, transfer money or file taxes. Check figures against your own records before making business decisions.",
      ],
      [
        "hard-drive",
        "Keeping your records",
        "Local data can be lost if you clear site storage or change browsers. Keep independent copies of any records you need. You can import a supported JSON backup into a new business after signing in.",
      ],
    ],
  },
  privacy: {
    title: "Privacy policy",
    icon: "shield-check",
    intro:
      "Existing guest records stay on the original browser. Only link your own records. Linking saves a copy to your signed-in account and leaves the browser copy on this device.",
    sections: [
      [
        "monitor",
        "What stays on this device",
        "Camera frames, ID images and receipt photos are processed on this device. Only fields you choose to save enter your business records. Guest records stay in browser storage. Signed-in business records, including saved contact and ID details, are stored on the server.",
      ],
      [
        "users",
        "Who can view your business records",
        "The Sprint Katha service owner can use a private, read-only dashboard to view all accounts and businesses saved on our servers for support, service administration and security. This includes account emails, linked sign-in details, shop profiles, customer and supplier contacts, saved national ID numbers, staff and attendance, payments, stock, bills and transaction history. We log access to account and business pages, including when the owner reveals a full national ID number. The dashboard does not show passwords, recovery codes, sign-in tokens or local guest books.",
      ],
      [
        "users",
        "Staff access",
        "Shop owners can invite accounts using a staff ID. If you accept, the shop records your account ID, role and changes. Your access depends on the role. Accountants can download transactions. Revoking access cannot recall downloaded files.",
      ],
      [
        "smartphone",
        "Accounts & providers",
        "Sign-in uses a session cookie. Google shares your verified email and account identifier when you use Google. Firebase processes Google and email sign-in when enabled. If you request an SMS, the configured provider (Firebase or Twilio Verify) receives the number and verification request. Linked identifiers are saved on the account. QR login issues a separate session. Revoke other devices in Settings.",
      ],
      [
        "shield",
        "Site requests",
        "Fonts and artwork load from this site. Firebase sign-in can load Google authentication and reCAPTCHA resources. It uses no advertising or analytics cookies. The hosting provider may process routine request information such as your IP address and browser type.",
      ],
      [
        "folder-lock",
        "Offline drafts & history",
        "Public app files are cached here. If you agree, this device keeps one encrypted draft per account and business until retried successfully or discarded. Sign in online to unlock it. Clearing site data loses drafts. The server holds the key and records changes and export requests.",
      ],
      [
        "download",
        "Your controls",
        "Use Settings to export the current business. Keep exported files private. To remove all businesses and preferences from this browser, clear this site’s data in your browser settings. This does not remove downloaded files.",
      ],
    ],
  },
};
const policyLinks = () =>
  `<a href="#terms">${tr("Terms & conditions")}</a><a href="#privacy">${tr("Privacy policy")}</a>`;
const brand =
  '<a class="welcome-brand" href="#login"><img src="assets/sprint.svg" width="31" height="37" alt="">Sprint Katha</a>';
const back = (label, href = "login") =>
  `<a class="back" href="#${href}">${icon("arrow-left", 17)}${tr(label)}</a>`;

function landing() {
  return `<div class="welcome-shell landing">
 <div class="welcome-bar">${brand}<div class="top-actions">${themeButton()}<a class="guide" href="#guide">${icon("circle-help", 17)}${tr("How it works")}</a></div></div>
 <main class="welcome-main">
 <div class="story">
 <div class="shop-art" aria-hidden="true">
 <div class="orbit"></div><i></i><i></i><i></i>
 <img src="assets/shop.webp" alt="" fetchpriority="high">
 </div>
 <h2>${tr("Your shop.")} <span>${tr("Your khata.")}</span></h2>
 <p>${tr("Track sales, stock and udhaar in one place.")}</p>
 </div>
 <section class="signin" aria-label="Sign-in options"></section>
 </main>
 <div class="welcome-footer"><span>${tr("Made by")} <strong>Team Sprint</strong></span><div><a href="#about">${tr("About")}</a>${policyLinks()}</div></div>
 </div>`;
}
function information(id) {
  const page = info[id];
  return `<div class="welcome-shell reading">
 <div class="welcome-bar">${brand}<div class="top-actions">${themeButton()}${back("Back to sign in")}</div></div>
 <main class="info-page"><div class="info-heading"><span>${icon(page.icon, 26)}</span>
 <h1>${tr(page.title)}</h1></div><p class="intro">${tr(page.intro)}</p>
 <div class="info-sections">${page.sections.map(([symbol, label, text]) => `<section><span>${icon(symbol, 21)}</span><div><h2>${tr(label)}</h2><p>${tr(text)}</p></div></section>`).join("")}</div>
 <div class="info-links">${id === "guide" ? back("Back to sign in") : '<a class="guide" href="#guide" >' + tr("How it works") + icon("arrow-right", 17) + "</a>"}
 <div>${policyLinks()}</div></div></main>
 </div>`;
}

function aboutTeam(backTo) {
  const profiles = [
    {
      name: "Muhammad Idrees",
      site: "midrees.pages.dev",
      image: "idrees_4669a731.jpeg",
      role: "Software developer",
      bio: "Muhammad studies computer science at Abdul Wali Khan University Mardan. He develops web applications and explores cybersecurity.",
    },
    {
      name: "Ashraf Ali",
      site: "ashrafali.pages.dev",
      image: "ashraf-ali.webp",
      role: "Web development & IT support",
      bio: "Based in Mardan, Ashraf builds websites, assembles desktop PCs and troubleshoots Windows and Linux systems.",
    },
  ];
  return `<div class="welcome-shell">
  <div class="welcome-bar">${brand}<div class="top-actions">${themeButton()}${back("Back", backTo)}</div></div>
  <main class="team-page">
   <h1>${tr("About us")} · <span>${tr("Team Sprint")}</span></h1>
   <p>${tr("Muhammad Idrees and Ashraf Ali work together as Team Sprint. They built Sprint Katha to help small businesses track sales, stock and udhaar.")}</p>
   <div class="team-grid">${profiles
     .map(
       (
         p,
       ) => `<article><img src="assets/${p.image}" width="108" height="108" alt="${tr(p.name)}">
    <h2>${tr(p.name)}</h2><strong>${tr(p.role)}</strong><p>${tr(p.bio)}</p>
    <a href="https://${p.site}/" target="_blank" rel="noopener noreferrer">${p.site}${icon("arrow-up-right", 17)}</a>
    </article>`,
     )
     .join("")}</div>
   <section class="card supervisor">
     <img class="supervisor-avatar" width="108" height="108" src="assets/hussain-ur-rahman.webp" alt="${tr("Hussain Ur Rahman")}">
     <div><strong>${tr("Under the supervision of")}</strong>
     <h2>${tr("Hussain Ur Rahman")}</h2>
     <p>${tr("Hussain Ur Rahman guided Team Sprint through the development of Sprint Katha.")}</p></div>
   </section>
   <div class="info-links"><a href="#guide">${tr("How it works")}</a><div>${policyLinks()}</div></div>
  </main></div>`;
}
let currentPage, closeOwner;
async function display() {
  const id = location.hash.slice(1) || "home";
  const previousPage = currentPage;
  currentPage = id;
  leaveAccess();
  closeOwner?.();
  closeOwner = undefined;
  const dashboard =
    id.startsWith("tools/") ||
    menu.some(([name]) => name === id) ||
    /^approve\/[a-f0-9]{64}$/.test(id);
  root.hidden = !dashboard;
  welcome.hidden = dashboard;
  if (dashboard) {
    // Load the ledger only once the visitor opens a dashboard route.
    if (welcome.firstElementChild) {
      welcome.replaceChildren();
      window.scrollTo(0, 0);
    }
    const app = await import("./app.js");
    if (currentPage === id) await app.start();
    return;
  }
  document.querySelector("#modal").close();
  document.querySelector("#toast").textContent = "";
  if (id === "owner") {
    welcome.replaceChildren();
    const { mountOwner } = await import("./owner.js");
    if (currentPage !== id) return;
    closeOwner = mountOwner(welcome);
    return;
  }
  if (id === "setup" || id === "card") {
    welcome.replaceChildren();
    await mountSetup(welcome, brand);
    if (location.hash.slice(1) !== id) return;
  } else if (id === "about") {
    welcome.innerHTML = aboutTeam(
      previousPage === "settings" ? "settings" : "login",
    );
  } else if (Object.hasOwn(info, id)) {
    welcome.innerHTML = information(id);
  } else {
    if (!welcome.querySelector(".signin")) welcome.innerHTML = landing();
    const available = screens();
    const screen = Object.hasOwn(available, id) ? id : "login";
    welcome.querySelector(".signin").innerHTML =
      (screen === "login"
        ? ""
        : back(
            "Back",
            ["link-phone", "firebase-link"].includes(screen)
              ? "settings"
              : "login",
          )) +
      available[screen] +
      '<p id="access-error" role="alert"></p>';
    if (screen === "device")
      document.querySelector("#refresh-pair").onclick = () => location.reload();
    activate(screen, query);
  }
  const h = welcome.querySelector("h1");
  document.title = h.textContent + " · Sprint Katha";
  h.tabIndex = -1;
  h.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener("pageshow", (e) => {
  if (e.persisted && ["#card", "#setup"].includes(location.hash))
    location.reload();
});
window.addEventListener("hashchange", display);
display();
