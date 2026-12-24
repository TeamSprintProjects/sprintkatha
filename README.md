# Sprint Katha

Team Sprint’s Counter dashboard for shop owners. Run the same application on Node with SQLite for local development or Cloudflare Pages with a D1 database. The frontend uses the original HTML, CSS, JavaScript and local assets.

## Start locally

Use Node.js 22.13 or later. Node 24 is recommended. There are no npm dependencies.

```sh
npm test
npm run dev
```

Open http://localhost:3000/. The Node server initializes `.data/counter.sqlite` and serves only the public files and API. Keep the whole `.data` directory private. Serving `public` alone will not run the account API.

## First use

1. The first visit opens the demo counter. Select **Demo · Sign in → Create account** or go to **Settings → Create account**. Enter an email, password, owner, shop name and opening cash. The new shop starts with empty books.
2. Store the private recovery code in a password manager. **Forgot password?** takes this code and your email. Changing or resetting a password signs out other devices and replaces the code. Email is a login identifier. There is no email verification or mail-based reset. Losing both the password and recovery code prevents self-service recovery.
3. Use the circular customer shortcut to open a khata. Add credit or receive cash. Supplier payments decrease cash. Open a party to edit contact details, review a running statement, or prepare a customer reminder. WhatsApp opens a draft for you to review and send.
4. Add products in **Inventory**. Set quantity to add to zero when changing just the price. In **New bill**, walk-in sales are paid in cash. For a named customer, enter the cash paid now. Zero gives full credit. The unpaid portion increases the customer balance. The sale, stock deduction and cash update commit together.
5. Open a transaction to print it or save it as a PDF. To correct a mistake, select **Reverse entry**, enter the reason and confirm. The original remains visible. An offset is posted today and sold quantities return to stock. Reverse related payments first if the credit reversal would make a balance negative.
6. In **Staff**, record attendance and cash payments. These are staff records only. The owner is the sole login for their businesses. **Reports → Cash report** includes a date range, print view and CSV download. All money is PKR in integer paisa. Dates follow Asia/Karachi.

## Storage and backups

- Signed-in records are server-backed. Account changes require a connection. Open tabs check for new revisions on focus and every 30 seconds. An open form is protected from refresh. A stale save is rejected, so review the latest records before re-entering it. After a lost connection, refresh to check whether a transaction posted.
- Signed-out demo and local businesses use the previous browser storage key. They are accessible to anyone using that browser profile, even after you sign out. Hiding balances is a display preference only.
- To move previous records, open the original non-demo business in the original browser and origin, then use **Settings → Download records (JSON)**. Sign in, choose **Settings → Import records**, review totals and choose a unique business name. A valid import creates a separate shop. The original local copy stays on the device. The API accepts requests up to 1.5 MB, including the import envelope.
- Exports contain private data in plain text. Keep them secure. Arrange database backups and test restoration separately. Account sync does not protect against accidental changes.

## Cloudflare Pages

Use a separate D1 database for preview deployments. Keep production data out of pull request previews.

1. In Cloudflare, create the database and apply [the schema](migrations/0001_counter.sql) in the D1 console. Alternatively, with an authenticated Wrangler CLI, run the following commands for a database named `sprint-katha`.

   ```sh
   npx wrangler@4 d1 create sprint-katha
   npx wrangler@4 d1 execute sprint-katha --remote --file=migrations/0001_counter.sql
   ```

2. Connect the repository to Pages with the project root at the repository root, production branch `main`, framework preset **None**, no build command and output directory `public`. Pages compiles `functions/api/[[path]].js` separately. Use a recent compatibility date (tested with 2026-01-01).
3. In Pages settings, bind the D1 database as **DB** for each environment and redeploy. Use HTTPS. A missing binding returns HTTP 503 on `/api/state`. A signed-out request with the binding present returns `{"user":null}`.
4. Test signup, sign-in from another browser, a split sale, a reversal, export and restore before entering live data. Check your Workers CPU and D1 limits against expected traffic and book sizes. Authentication uses PBKDF2-SHA-256 with 600,000 iterations. The app loads one business’s entire ledger when it changes, so benchmark large books before deployment.

## Implementation

- `server/api.js` handles JSON requests, origin checks, rate limits, password and recovery checks, and seven-day HttpOnly sessions. Only hashed tokens are stored. Cookies require HTTPS outside local development.
- `server/store.js` scopes all business access by owner and commits revisions in an atomic batch. D1 and the local SQLite adapter use the same statements.
- `public/js/commands.js` validates operations and imports. The server runs these rules against persisted data. Local mode uses the same rules. `public/js/ledger.js` computes balances and cash history.
- `npm test` uses in-memory SQLite and covers accounts, session revocation, owner isolation, concurrent sales, import integrity, cash, credit, payroll entries and reversals.

See the [asset notices](public/assets/NOTICE.txt) for fonts and Lucide icons.
