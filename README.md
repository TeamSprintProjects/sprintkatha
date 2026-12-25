# Sprint Katha

See [Digital Katha coverage and workflows](docs/digital-katha.md) for the current feature matrix, shared link privacy, accounting assumptions, backup limits and browser checks.

Team Sprint’s Counter dashboard for shop owners. Run the same application on Node with SQLite for local development or Cloudflare Pages with a D1 database. The frontend uses the original HTML, CSS, JavaScript and local assets.

## Start locally

Use Node.js 22.13 or later. Node 24 is recommended. Install the locked dependencies first. The build copies the scanner libraries and language packs into the site.

```sh
npm ci
npm test
npm run dev
```

Open http://localhost:3000/. The Node server initializes `.data/counter.sqlite` and serves only the public files and API. Keep the whole `.data` directory private. Serving `public` alone will not run the account API.

## First use

Sign in before opening Home, setup, or any business records. Return with the same account to open your last selected business on another device. For other books use the business switcher. Shared catalogs and statements require both sign-in and a valid link. The default Home shows Quick links. Use **Edit links** on your first Home visit or **Settings → Customize home** at any time to choose shortcuts and optional sections, then save. **Settings → Language** switches between English, Urdu and Pakistani Pashto. Home and language preferences apply to this browser independently of business records.

1. With Firebase enabled, use **Continue with Google** or **Email & password → Create account**. Open the verification link in your inbox, then return and sign in. Signing in before verification requests another link. To recover a password, use **Forgot password?**, open the one-time link and set a new password in Firebase.
2. Installations without Firebase can use a local password and a private recovery code. Keep this code in a password manager. Before enabling Firebase on an older installation, plan a migration for any original password accounts. Configuring Firebase disables the original password endpoints.
3. Use the circular customer shortcut to open a khata. Add credit or receive cash. Supplier payments decrease cash. Open a party to edit contact details, review a running statement, or prepare a customer reminder. WhatsApp opens a draft for you to review and send.
4. Add products in **Inventory**. Set quantity to add to zero when changing just the price. In **New bill**, walk-in sales are paid in cash. For a named customer, enter the cash paid now. Zero gives full credit. The unpaid portion increases the customer balance. The sale, stock deduction and cash update commit together.
5. Open **Recent bills** on Home or select **Bills** to find a receipt by bill number, customer or product. Filter by cash, credit, split payment or reversal. Reversed bills stay in the history and are excluded from sales totals. Open a transaction to print it or save it as a PDF. To correct a mistake, select **Reverse entry**, enter the reason and confirm. The original remains visible. An offset is posted today and sold quantities return to stock. Reverse related payments first if the credit reversal would make a balance negative.
6. In **Staff**, record attendance and cash payments. Titles alone confer no access. See [Staff access](docs/staff-access.md) for shop invitations, roles, approved collections, history, shipments and transaction exports. **Reports → Cash report** includes a date range, print view and CSV download. PKR is the default. Each business uses a single currency in integer minor units. Currency changes are restricted once records exist. Dates follow Asia/Karachi.

## Invoices and receipts

- For a sale, choose **Bills → New bill**. Add stock items and check the invoice preview. Saving the bill posts the sale exactly once. Reopen it from **Bill history** for the A4 invoice, original receipt or 58/80 mm print layouts.
- For a document without a stock or ledger entry, choose **Bills → Custom invoice**. Select a customer or type a new recipient. Enter services or products, quantities, unit prices, discounts, tax, payments, terms and dates. Use separate lines for delivery or other charges. Save to **Custom invoices**. To start from another document, use **Copy to new invoice**. Each custom number must be unique among that business’s custom invoices.
- **Invoice style → All styles** shows 21 A4 designs based on the supplied Sprint Katha PDF. Selecting a design updates the preview immediately. Wait for **Default style saved**. The choice follows the business across signed-in devices and applies when reopening older invoices. Small screens have a preview shortcut. Use **Zoom** for detail.
- Select **Print / Save PDF** and choose PDF in the browser print dialog. **Save printable copy** downloads a standalone HTML document. Keep exported copies private. See [invoice rules and verification](docs/invoices.md).

## Firebase setup for Cloudflare Pages

Firebase identifies the person signing in. D1 stores their business data, linked identity and Sprint Katha session. A new Firebase email must be verified before the first sign-in. The server verifies the signed ID token against Google's public keys, checks the project and provider, and accepts a recent sign-in once. Firebase session data stays in memory during the exchange. Sign out other Sprint Katha sessions from **Settings → Sign-in & devices**. A Firebase reset happens outside Sprint Katha. At the next password sign-in, the server uses the Firebase password change or revocation time, when available, to end older sessions. Use **Sign out other devices** if you suspect a compromise.

1. Open the [Firebase console](https://console.firebase.google.com/) and select the existing Sprint Katha project. Confirm the **Project ID** under **Project settings → General**. Keep the existing billing plan.
2. Under **Authentication → Sign-in method**, enable **Google**, select a project support email and save. Enable **Email/Password** and save. Under **Authentication → Settings → Authorized domains**, add `kathasprint.pages.dev` without a protocol, path or port. Leave all existing domains in place.
3. In **Project settings → General → Your apps**, select the Web app. If needed, register a Web app without Firebase Hosting. Under **SDK setup and configuration → Config**, copy the four web identifiers `apiKey`, `authDomain`, `projectId` and `appId`. Use the default auth domain matching the project ID. Never use a service account key, OAuth client secret or admin credentials here.
4. In Cloudflare **Workers & Pages → kathasprint → Settings → Variables and Secrets → Production**, add a text variable named `FIREBASE_WEB_CONFIG`. Put the four values into one JSON object with double quotes, using the values from your app. This example illustrates the format only.

   ```json
   {"projectId":"your-project-id","apiKey":"your-web-api-key","appId":"your-web-app-id","authDomain":"your-project-id.firebaseapp.com"}
   ```

5. Save and redeploy the latest production commit under **Deployments**. Test **Continue with Google**, email signup, the verification link, signing in again and **Forgot password?**. Use a test account before entering business data. If you already have a Sprint Katha account, sign in with its original method and use **Settings → Sign-in & devices → Link Google or email**. An email match alone never connects business records. Use one Firebase identity per owner.
6. Leave `FIREBASE_PHONE_ENABLED` unset or `false` for free operation. [Firebase requires Blaze for real SMS](https://firebase.google.com/docs/auth/limits). For testing only, use an isolated development project with fictional test numbers under **Authentication → Sign-in method → Phone → Phone numbers for testing**, authorize the development host and set `FIREBASE_PHONE_ENABLED=true` only there. Use a separate development database. Never add test numbers or codes to production. Real SMS requires enabling Phone, allowing Pakistan in the SMS region policy and accepting billing, in addition to the variable.

For local development, set these same variables in the untracked `.env` file and restart the server. The Firebase SDK is bundled during `npm run build`. When SMS is disabled, the phone option explains that the service is unavailable and sends no request for an SMS.

## Service owner access

Apply [the owner migration](migrations/0003_owner.sql) before enabling this feature. In the **Production** environment only, set the encrypted secret `OWNER_GOOGLE_EMAIL` to a dedicated Google account with two-step verification and redeploy. Leave it unset in previews. Keep this account separate from ordinary businesses. Removing the secret and redeploying disables dashboard access on the new deployment.

From a signed-out browser, choose **Continue with Google**. The server requires a fresh, verified Google identity and checks the linked provider record with Firebase. Only the designated account opens the read-only dashboard. The session expires after 15 minutes, cannot be transferred by QR and cannot modify a business. The service owner can search saved accounts and inspect their businesses. Page requests and individual ID reveals are logged in `owner_activity`. The dashboard excludes credentials and guest books. Restrict D1 access to authorized staff and review the logs regularly.

## Original Google and Twilio providers

Set the variables in [.env.example](.env.example) as **server-side secrets** in Cloudflare Pages. For Node development, copy the template to `.env` at the repository root and restart the server. Never place credentials in `public`, commits, screenshots or chat.

| Provider | Settings | Verification |
| --- | --- | --- |
| Google | Create an OAuth **Web application** client. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. | Register your exact site root including the trailing slash, for example `https://shop.example.com/` or `http://localhost:3000/`. The app uses the authorization code flow with PKCE and Google’s verified email and subject. |
| Twilio | Create a **Verify** service with six-digit SMS codes. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID`. | Allow delivery to Pakistan, check account and sender restrictions, and enable fraud and spending controls before exposing SMS publicly. Verify charges may apply. The app accepts +92 mobile numbers. |

Redeploy after setting secrets. Check availability with a same-origin request from your site's browser console.

```js
await fetch("/api/providers", {method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).then(r=>r.json())
```

A true flag only confirms configuration is present. Test both live paths with accounts you control. The test suite simulates providers and never sends SMS. Missing credentials disable the corresponding flow. Email/password and QR access work independently.

For an existing account, use **Settings → Sign-in & devices** to link an unused Google account or verified phone number first. A verified address matching an existing password account does not silently grant access. A first sign-in with an unlinked identity can create a separate account and opens the business setup screen. Provider-only users should set up an additional method before losing access to their phone or Google account.

## Connect a second device

Open the same site on the new device and select **QR sign-in**. On your signed-in device, open **Sprint Camera** and scan the QR. Compare the six digits, approve only your own device and confirm the account on the new screen. The QR expires after two minutes. It contains a request ID, never the session cookie or redemption secret. The browser displaying the QR retains the separate secret in memory. Use **Settings → Sign-in & devices → Sign out other devices** to revoke other sessions.

## Product suggestions

In **Business setup**, choose a business type. **Inventory → Add stock** opens that category’s suggestions. For example, **Painting** includes emulsion, primer, gypsum (Jips), wall putty, rollers and brushes. Browse another category in the form without changing your business type. Tap an item to fill its name, or enter your own. Items already in inventory are omitted from suggestions. Only saving a product changes your stock.

## Sprint Camera and contact import

- Open **Sprint Camera** on HTTPS or localhost and allow camera access. Center one code or document in the preview. Tap **1×** to cycle through zoom levels. **Switch camera** and **Light** appear on supported devices. Codes scan continuously. Keep printed details steady for automatic reading or press **Capture**. An unclear live scan retries after you reframe.
- Detected text is highlighted on the frame. The camera stops when it finds a match. Check the fields, tap a destination to confirm, or choose **Scan again**. A scan started inside a form goes back to that form. Confirming fills a draft. Review and save separately.
- For a CNIC choose **Customer** or **Supplier**. Tick **Include CNIC with permission** if needed. You can scan an address-only side into the open draft. The camera fills supported fields visible on the document. If the two OCR passes disagree, compare the preview with the document.
- Pick **Read as** to focus on one type of document. Scanners inside a form already use that form’s type. If live access is unavailable, use **Take photo** or **Choose photo**. If a captured document is unclear, try **Rotate & retry** or correct the recognized text and press **Read details**.
- Images are processed in the browser using the device’s barcode detector where available, locally served ZXing-WASM and Tesseract.js. The first scan downloads several MB from the site. No images are sent to the server. Check all fields, especially prices, totals and ID numbers, before saving.
- Open **Settings → Special settings → Camera & scanning** for the preferred lens, automatic document capture, English or English plus Urdu OCR, and CNIC autofill. CNIC number autofill is off by default. Only collect with permission. Saved ID numbers appear in the account, browser records or plain JSON exports. Photos are not retained. Scanning does not verify identity or read encrypted government chip data.
- Open **Add customer** or **Add supplier** and use **Scan card**, **Contacts**, or **VCF / CSV**. Choose one contact to review. Native Contact Picker support depends on the browser. CSV columns can include Name, Phone, Email and Address. Files are limited to 2 MB and the first 5,000 contacts. Use the search box to find a contact.
- **Settings → Business setup** saves contact details and a resized logo. **Business QR** generates a contact vCard. Share this QR separately from device authorization codes.
- Scan a product barcode to match inventory or open a new product. Unknown barcodes need a name and price. In **New bill**, scanning a known product increments the cart. Common QR formats include vCard, MECARD, tel, and JSON with name, barcode, price and qty fields.
- Scan a printed receipt or invoice and review the total before choosing **Cash in** or **Cash out**. Select **Inventory** to review detected rows. The scanner retries if prices and quantities do not reconcile with a printed total. Taxes and discounts can also cause differences. Verify quantities and selling prices. Scanned unit prices may be purchase prices. Matching product names restock existing items. Cash and stock are separate operations. OCR can miss lines or misread digits, particularly with handwriting, blur or unusual layouts. Every scan requires confirmation before saving.

## Storage and backups

- Signed-in records are server-backed. Account changes require a connection. The active tab checks for updates every 30 seconds and when focus or connectivity returns. Brief failures trigger up to two quick retries for reads. For longer outages, use **Retry now**. Open forms keep their drafts in the tab. If a save reply is lost, the app checks the latest records without automatically submitting the change again. Review entries before trying again. Stale revisions are rejected.
- If you used guest mode, keep the original browser profile and site data. Sign in on that device, select **Home → Link guest records** or **Settings → Account → Link guest records** and confirm the destination account. Enter the guest PIN if set, otherwise the original business name (leave blank for an unnamed book). Review counts, choose a unique name and confirm. Repeat for each business. After a lost reply, use **Retry now** on the same device. The app reuses the original operation key.
- Linking copies a business to your account without overwriting another one or restoring old share permissions. It reads `sprint-katha.v2`, falling back to `sprint-katha.v1` if v2 is absent, and skips former demo books. The original stays on the device. Anyone with browser storage access may read it. A screen PIN cannot protect browser storage. Use a private device. Cleared site data cannot be recovered without an independent backup.
- For a previously exported JSON file, use **Settings → Import records**. Review totals and choose a unique business name. The API accepts requests up to 1.5 MB including the import envelope.
- Plain JSON and CSV exports contain private data. Choose **Tools → Backup → Encrypted backup** for a passphrase-protected file. Keep them secure. Arrange database backups and test restoration separately. Account sync does not protect against accidental changes.

## Cloudflare Pages

Use a separate D1 database for preview deployments. Keep production data out of pull request previews.

1. In Cloudflare, create the database and apply [the base schema](migrations/0001_counter.sql), [access and profiles](migrations/0002_access.sql), [owner sessions and audit logs](migrations/0003_owner.sql), [sync receipts and export history](migrations/0004_sync.sql), [staff access and record history](migrations/0005_team.sql) and [business selection](migrations/0006_business_selection.sql) in the D1 console. Alternatively, with an authenticated Wrangler CLI, run the following commands for a database named `sprint-katha`.

   ```sh
   npx wrangler@4 d1 create sprint-katha
   npx wrangler@4 d1 execute sprint-katha --remote --file=migrations/0001_counter.sql
   npx wrangler@4 d1 execute sprint-katha --remote --file=migrations/0002_access.sql
   npx wrangler@4 d1 execute sprint-katha --remote --file=migrations/0003_owner.sql
   npx wrangler@4 d1 execute sprint-katha --remote --file=migrations/0004_sync.sql
   npx wrangler@4 d1 execute sprint-katha --remote --file=migrations/0005_team.sql
   npx wrangler@4 d1 execute sprint-katha --remote --file=migrations/0006_business_selection.sql
   ```

2. Connect the repository to Pages with the project root at the repository root, production branch `main`, framework preset **None**, build command `npm run build` and output directory `public` and production variable `NODE_VERSION=24`. Pages compiles `functions/api/[[path]].js` separately. Use a recent compatibility date (tested with 2026-01-01).
3. In Pages settings, bind the D1 database as **DB** for each environment. Set the provider secrets above and redeploy. Use HTTPS. A missing binding returns HTTP 503 on `/api/state`. A signed-out request with the binding present returns `{"user":null}`.
4. Test signup, sign-in from another browser, a split sale, a reversal, export and restore before entering live data. Check your Workers CPU and D1 limits against expected traffic and book sizes. Local passwords on installations without Firebase use PBKDF2-SHA-256 with 600,000 iterations. The app loads one business’s entire ledger when it changes, so benchmark large books before deployment.

See the [flow audit](docs/flow-audit.md), [API and release guide](docs/release.md) and [provider setup](docs/providers.md) before deploying. Keep preview on its own DB with `SK_PREVIEW_LOCK=true`. Local browser checks must use disposable data and no production credentials.

## Implementation

- `server/api.js` handles JSON requests, origin checks, rate limits, password and recovery checks, and seven-day HttpOnly sessions. Only hashed tokens are stored. Cookies require HTTPS outside local development.
- `server/store.js` scopes all business access by owner and commits revisions in an atomic batch. D1 and the local SQLite adapter use the same statements.
- `public/js/commands.js` validates operations and imports. The server runs these rules against persisted data. Local mode uses the same rules. `public/js/ledger.js` computes balances and cash history.
- For optional mobile regression tests, run the local app and use Python with Playwright and its Chromium and WebKit browsers installed. Run `python3 tests/mobile_camera.py` with the same `PORT` as the server. The Pixel and iPhone profiles use generated video frames. This exercises the actual text reader and form routing. Physical cameras, focus, glare and lighting still need device tests.
- `npm test` uses in-memory SQLite and covers accounts, session revocation, owner isolation, concurrent sales, import integrity, cash, credit, payroll entries and reversals.

See the [asset notices](public/assets/NOTICE.txt) for fonts, Lucide icons and scanning libraries. Team Sprint profiles and photos are from [Muhammad Idrees](https://midrees.pages.dev/) and [Ashraf Ali](https://ashrafali.pages.dev/).
