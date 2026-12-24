import { icon, menu, themeButton } from "./ui.js";
import { mountSetup } from "./setup.js";

// These views only demonstrate the sign-in screens. Guest access starts with a
// business card preview. No identity or session is created here.
const welcome = document.querySelector("#welcome");
const root = document.querySelector("#root");
const google = `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24">
<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.56c2.08-1.92 3.28-4.74 3.28-8.1Z"/>
<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/>
<path fill="#FBBC05" d="M5.84 14.1a6.61 6.61 0 0 1 0-4.2V7.05H2.18a11.01 11.01 0 0 0 0 9.9l3.66-2.85Z"/>
<path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.82 6.05L5.84 9.9A6.57 6.57 0 0 1 12 5.36Z"/></svg>`;
const guest = `<a class="choice guest" href="#setup">${icon("user", 21)}Continue as guest${icon("arrow-right", 18)}</a>`;
const choices = `
<h1>Welcome</h1>
<p class="subtitle">Choose how to continue to Sprint Katha.</p>
<div class="methods">
<a class="choice google" href="#google">${google}Continue with Google</a>
<a class="choice phone" href="#phone">${icon("smartphone", 21)}Continue with phone</a>
</div>
<div class="or">or</div>
${guest}
<p class="guest-hint">${icon("monitor", 16)}Guest data stays in this browser.</p>
`;
const previewTag = '<span class="preview-tag">Design preview</span>';
const screens = {
  login: choices,
  google: `${previewTag}<h1>Google sign-in</h1>
 <p class="subtitle">Google sign-in isn’t connected yet. You can explore the dashboard as a guest.</p>
 <div class="provider-demo">${google}Continue with Google</div>
 ${guest}`,
  phone: `${previewTag}<h1>Phone sign-in</h1>
 <p class="subtitle">Use a sample number to preview this screen. No SMS will be sent.</p>
 <label class="phone-label" for="demo-phone">Mobile number</label>
 <div class="phone-field"><span>+92</span><input type="tel" inputmode="numeric" autocomplete="off" id="demo-phone" maxlength="12" placeholder="300 1234567"></div>
 <a class="choice phone" href="#code">Preview code screen${icon("arrow-right", 18)}</a>`,
  code: `${previewTag}<h1>Verification code</h1>
 <p class="subtitle">This is a preview of the six-digit code screen. No code is required.</p>
 <div class="pin-preview" aria-hidden="true">${"<span>–</span>".repeat(6)}</div>
 ${guest}`,
};
const info = {
  guide: {
    title: "How it works",
    icon: "book-open-text",
    intro:
      "Sprint Katha is a digital khata for small businesses. Try a sample shop or start with empty books.",
    sections: [
      [
        "store",
        "Choose a business",
        "Choose Continue as guest to preview your business card. You can skip setup to explore a sample shop. To create a local ledger, select the shop icon on the dashboard and choose New business.",
      ],
      [
        "user-round-plus",
        "Open a customer khata",
        "Tap the round person-plus button in the bottom right. Add the customer’s name and any opening balance, then record credit or cash received.",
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
    intro:
      "These terms describe the current guest version of Sprint Katha by Team Sprint.",
    sections: [
      [
        "book-open",
        "Using the preview",
        "Use sample records while you explore the app. Google and phone screens are design previews. They do not sign you in, verify your identity or protect this device.",
      ],
      [
        "users",
        "Your responsibilities",
        "Only enter information you have permission to use. Keep personal details, customer information and confidential records out of this preview.",
      ],
      [
        "wallet",
        "Financial records",
        "Sprint Katha records entries. It does not process payments, transfer money or file taxes. Check figures against your own records before making business decisions.",
      ],
      [
        "hard-drive",
        "Keeping your records",
        "Local data can be lost if you clear site storage or change browsers. Keep independent copies of any records you need. The JSON download is an export, with no restore feature in this version.",
      ],
    ],
  },
  privacy: {
    title: "Privacy policy",
    icon: "shield-check",
    intro:
      "Guest mode uses this browser’s local storage. Anyone with access to this browser profile can open the same records.",
    sections: [
      [
        "monitor",
        "What stays on this device",
        "Business details, customer and supplier information, bills, stock, staff entries and display preferences are saved in this browser for this site. This version does not sync them to a cloud account.",
      ],
      [
        "smartphone",
        "Sign-in previews",
        "The Google screen does not connect to Google. The phone screen does not send or save the number you type. The app does not issue or check verification codes. Business setup details and logo previews stay in the page until you leave it. They are not uploaded or saved.",
      ],
      [
        "shield",
        "Site requests",
        "The app loads its fonts, artwork and scripts from this site. It uses no advertising or analytics cookies. The hosting provider may process routine request information such as your IP address and browser type.",
      ],
      [
        "download",
        "Your controls",
        "Use Settings to export the current business. Keep exported files private. To remove all businesses and preferences from this browser, clear this site’s data in your browser settings. This does not remove downloaded files.",
      ],
    ],
  },
};
const policyLinks =
  '<a href="#terms">Terms &amp; conditions</a><a href="#privacy">Privacy policy</a>';
const brand =
  '<a class="welcome-brand" href="#login"><img src="assets/sprint.svg" width="31" height="37" alt="">Sprint Katha</a>';
const back = (label, href = "login") =>
  `<a class="back" href="#${href}">${icon("arrow-left", 17)}${label}</a>`;

function landing() {
  return `<div class="welcome-shell landing">
 <div class="welcome-bar">${brand}<div class="top-actions">${themeButton()}<a class="guide" href="#guide">${icon("circle-help", 17)}How it works</a></div></div>
 <main class="welcome-main">
 <div class="story">
 <div class="shop-art" aria-hidden="true">
 <div class="orbit"></div><i></i><i></i><i></i>
 <img src="assets/shop.webp" alt="" fetchpriority="high">
 </div>
 <h2>Your shop. <span>Your khata.</span></h2>
 <p>Track sales, stock and udhaar in one place.</p>
 </div>
 <section class="signin" aria-label="Sign-in options"></section>
 </main>
 <div class="welcome-footer"><span>Made by <strong>Team Sprint</strong></span><div><a href="#about">About</a>${policyLinks}</div></div>
 </div>`;
}
function information(id) {
  const page = info[id];
  return `<div class="welcome-shell reading">
 <div class="welcome-bar">${brand}<div class="top-actions">${themeButton()}${back("Back to sign in")}</div></div>
 <main class="info-page"><div class="info-heading"><span>${icon(page.icon, 26)}</span>
 <h1>${page.title}</h1></div><p class="intro">${page.intro}</p>
 <div class="info-sections">${page.sections.map(([symbol, label, text]) => `<section><span>${icon(symbol, 21)}</span><div><h2>${label}</h2><p>${text}</p></div></section>`).join("")}</div>
 <div class="info-links">${id === "guide" ? guest : '<a class="guide" href="#guide">How it works' + icon("arrow-right", 17) + "</a>"}
 <div>${policyLinks}</div></div></main>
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
   <h1>Meet <span>Team Sprint</span></h1>
   <p>Muhammad Idrees and Ashraf Ali work together as Team Sprint. They built Sprint Katha to help small businesses track sales, stock and udhaar.</p>
   <div class="team-grid">${profiles
     .map(
       (
         p,
       ) => `<article><img src="assets/${p.image}" width="108" height="108" alt="${p.name}">
    <h2>${p.name}</h2><strong>${p.role}</strong><p>${p.bio}</p>
    <a href="https://${p.site}/" target="_blank" rel="noopener noreferrer">${p.site}${icon("arrow-up-right", 17)}</a>
    </article>`,
     )
     .join("")}</div>
   <div class="info-links"><a href="#guide">How it works</a><div>${policyLinks}</div></div>
  </main></div>`;
}
let currentPage;
function display() {
  const id = location.hash.slice(1);
  const previousPage = currentPage;
  currentPage = id;
  const dashboard = menu.some(([name]) => name === id);
  root.hidden = !dashboard;
  welcome.hidden = dashboard;
  if (dashboard) {
    // Load the ledger only once the visitor opens a dashboard route.
    if (welcome.firstElementChild) {
      welcome.replaceChildren();
      window.scrollTo(0, 0);
    }
    if (!root.firstElementChild) import("./app.js");
    return;
  }
  document.querySelector("#modal").close();
  document.querySelector("#toast").textContent = "";
  if (id === "setup") {
    mountSetup(welcome, brand);
  } else if (id === "about") {
    welcome.innerHTML = aboutTeam(
      previousPage === "settings" ? "settings" : "login",
    );
  } else if (Object.hasOwn(info, id)) {
    welcome.innerHTML = information(id);
  } else {
    if (!welcome.querySelector(".signin")) welcome.innerHTML = landing();
    const screen = Object.hasOwn(screens, id) ? id : "login";
    welcome.querySelector(".signin").innerHTML =
      (screen === "login"
        ? ""
        : back("Back", screen === "code" ? "phone" : "login")) +
      screens[screen];
  }
  const h = welcome.querySelector("h1");
  document.title = h.textContent + " · Sprint Katha";
  h.tabIndex = -1;
  h.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", display);
display();

// A short, dismissible brand reveal on direct visits to the welcome screen.
if (
  (!location.hash || location.hash === "#login") &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches
) {
  const intro = document.createElement("div");
  intro.className = "sprint-intro";
  intro.setAttribute("aria-hidden", "true");
  intro.innerHTML = `<div class="intro-mark"><i></i><i></i><img width="76" height="90" src="assets/sprint.svg" alt=""></div>
 <strong>Sprint Katha</strong><span>By Team Sprint</span>`;
  const dismiss = () => {
    intro.remove();
    window.removeEventListener("keydown", dismiss);
    window.removeEventListener("hashchange", dismiss);
  };
  intro.addEventListener("click", dismiss);
  intro.addEventListener("animationend", (e) => {
    if (e.target === intro) dismiss();
  });
  window.addEventListener("keydown", dismiss);
  window.addEventListener("hashchange", dismiss);
  document.body.append(intro);
  setTimeout(dismiss, 1900);
}
