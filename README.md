# Sprint Katha

A responsive, browser-based khata frontend by Team Sprint. The Counter dashboard includes business switching, a calculator, balance privacy, notifications and search. The round person-plus button at the lower right opens **Add customer** on every dashboard page.

## Run locally

Serve the `public` directory over HTTP. There is no build step or package installation.

```sh
python3 -m http.server 3000 --directory public
```

Open http://localhost:3000/ in a modern browser. Run `npm test` with Node.js 20+ to check the ledger calculations.

## Welcome screen

Choose **Continue as guest** to open the dashboard. Google, phone and verification screens are visual previews only. They do not create sessions, contact identity providers or send codes. Direct dashboard links remain accessible. Use **Settings → Welcome screen** to return.

**How it works**, **Terms & conditions** and **Privacy policy** describe this local preview. Review the copy and update it before introducing accounts or server storage.

## Try it

1. Explore **Iqbal Traders** or **City Mart**. Both contain sample records.
2. Open the store switcher and select **New business** to start with empty books.
3. Add a customer, record credit or a payment, or add stock and create a cash or credit bill.
4. Use **Settings → Download records (JSON)** to export a copy of the current business. Monetary values in the export use integer paisa.

Records are stored in localStorage by browser profile and origin. Changes survive a refresh but do not transfer between devices, preview domains or browsers. Clearing site data removes the records. Anyone using the same browser profile can access them. The eye control only masks amounts on screen. Use test data until authentication, secure storage and backups are in place. The JSON download is an export only. The frontend does not send messages or move money.

## Cloudflare Pages

Connect this repository to Pages with these settings.

| Setting           | Value       |
| ----------------- | ----------- |
| Production branch | `main`      |
| Framework preset  | None        |
| Build command     | Leave empty |
| Output directory  | `public`    |

All JavaScript, styles, illustrations, icons and fonts are served locally. Routes use URL fragments, so refreshing a page such as `/#customers` requires no rewrite. The Sprint mark is an SVG rendition of the supplied logo. See [third-party notices](public/assets/NOTICE.txt) for font and Lucide licenses.
