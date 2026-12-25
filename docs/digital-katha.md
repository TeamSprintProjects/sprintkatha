# Digital Katha coverage and release notes

This is a partial implementation of the 35-section product brief. The table describes the available workflows, including features already in Sprint Katha. Each last column lists work or conditions that still affect use. The app keeps its existing styling, database binding and authentication providers.

See [staff access, stock transfers and exports](staff-access.md) for the permission matrix, API contracts and 0005 upgrade.

## Getting started

Open **Tools** and select an area, then a tab. A tab opens actions and related history. Selecting a record shows details and available follow-up actions. Review the name of the business before saving. Sign-in is required. To transfer an old guest book, sign in on the original device and use **Settings → Account → Link guest records**. Confirm each business separately. The original browser copy remains on that device.

- For a pending cheque, open **Payments**, record the amount and unique reference, then review the payment after checking with the bank. Confirming posts it once. The app never instructs a bank to send money.
- For stock, choose **Inventory** to add an item or scan an invoice. Review every row and unit. Select a supplier and purchase details if you want a purchase posted. Sending stock reserves units immediately. Open the shipment to confirm receipt or return. Transfer units back to Main and confirm receipt before selling them at the counter.
- In **Point of sale**, hold a basket and resume it from the held bill tab in the same browser tab. Review the current prices, tax and quantity. Holding a bill reserves no stock.
- From **Customer portal** select one customer, choose 1–30 days and create a private link. Any signed-in holder can read the current statement, including new entries until expiry, and submit one acknowledgment or dispute. The response represents the link holder. Verify the person's identity independently. Replacing or revoking the link removes its response. A previously downloaded copy remains with its recipient.
- From **Storefront**, share a catalog only with permission to disclose the shop phone number and current retail offers. WhatsApp opens a draft. After agreeing the order, enter a sale or quote separately.
- Use **Backup** to save a portable encrypted file. Store its passphrase separately. Import into a separate business and verify totals before relying on a backup. A forgotten passphrase cannot be recovered.
- A privacy PIN covers the app on reload, backgrounding and five minutes of inactivity on this device. Browser storage and guest data remain accessible to the device owner. Back up before enabling the PIN or clearing site data.

## Coverage

| Brief | Available in the app | Remaining work or condition |
|---|---|---|
| 1. Login | Email, recovery, QR device pairing, sessions, PIN screen, Google and phone integration paths | Provider configuration and live testing, Apple, biometrics, user self-deletion and deactivation |
| 2. Business | Multiple separate books, currency, logo, contact, tax, registration, bank, payment URL, terms, financial year, warehouses | Branch permissions and separate branch financial books, owner profile photo |
| 3. Dashboard | Cash, credit, stock, activity, customizable links and hidden amounts. Tools provides daily, 7-day, monthly and yearly figures | Additional chart widgets and audited results |
| 4. Customers | Edit, archive, restore, tags, limits, promises, favorites, reminders, document, blocked credit, contact and bulk imports | Automatic merging, multiple attachments per profile |
| 5. Ledger | Running balances, backdated cash and credit, adjustments, advances, settlement, reference checks, receipt images, cash corrections, reversals, schedules, statements | General transaction editing, voice-note storage, full recycle bin and unattended posting |
| 6. Suppliers | Purchases, orders, settlement, advances, statements and partial returns | Returns assume cash refund after reducing current credit. Other refund methods and vendor-specific automation remain open |
| 7. Payments | Cash, wallet and split posts, named methods, pending, verified, failed and bounced outcomes, reconciliation | Confirmation is manual. No processor capture, webhook verification or gateway refunds |
| 8. Reminders | Manual WhatsApp, SMS and email drafts, payment link, language options, follow-ups and promises | No server delivery, push, automatic delivery receipts or bulk dispatch |
| 9. Cash book | Cash in and out, transfers, opening and closing shift counts, denomination calculator and differences | Shift records do not enforce cashier access |
| 10. Income and expense | Categories, recurring payment review, budgets, alerts, receipts, claims and approval with reimbursement | Independent authenticated approvers and automated reimbursements |
| 11. Sales | Quotation conversion, wholesale and retail, tax modes, discounts, returns, product and customer reports, delivery records | Separate order fulfillment workflow, shipping charges and commission attribution |
| 12. Purchases | Orders, receiving, scanned purchase lines, paid and credit portions, supplier and stock updates | Separate purchase tax, discounts and handling charge allocation |
| 13. Invoices | [21 A4 styles, synced defaults, live previews, standalone custom invoices](invoices.md), receipts, tax, terms, payment QR on open receipts, copying, sharing and printing | Prefix and terms use current business settings. Freeform layout editing, digital signing, scheduled invoices and direct Bluetooth remain open |
| 14. Inventory | Variants, categories, custom units and sizes, SKU, barcode and QR, serial, MRP, description, expiry, counts, photos, archive, dispatch, receipt and return | Multiple warehouses share one checkout stock pool at Main. Serial numbers apply to a product record |
| 15. POS | Product search and scan, held basket, change due, split payments, shifts, receipts and returns | One held basket per business per tab. Dedicated terminal and drawer integration require hardware tests |
| 16. Banks | Named accounts, opening deposits, transfers, balances, reconciliation and CSV match review | No live bank feeds. Statement imports compare signed amounts with exact references |
| 17. Loans | Lending and borrowing, frequency, simple, compound, interest-free and reducing-balance EMI schedules, repayments, overdue fees | Rates are per period. Early repayment uses the agreed schedule. No day-count recalculation or automatic penalties |
| 18. Personal | Separate book, income and expense categories, wallets, reminders, budgets, goals and savings | Savings records track progress only. Personal asset valuation and investments remain open |
| 19. Groups | Equal, amount and percentage splits, balances, suggested settlements and group history | No collaborative member accounts or automatic collection messages |
| 20. Staff | Profiles, attendance, hours, leave, advances, payslips, payroll calculations, claims, payments, four shop roles, invitations, rider collection approval and record history | Location-specific grants, custom roles and independent approval of expense claims |
| 21. Reports | Date ranges, previous periods, sales, expenses, costs, tax, stock, aging, manual trial balance, CSV, transaction XLSX, PDF and print | No statutory balance sheet, integrated double-entry posting, Excel import or scheduled delivery. Missing product costs suppress profit estimates |
| 22. Portal | Expiring revocable single-customer links, invoice lines, running balance, printable statement, acknowledgment or dispute | Any signed-in holder of the link can act. Refresh for changes. No verified customer login, online payments or ticket thread |
| 23. Search | Global and list search, transaction IDs, date and amount ranges, methods, categories and saved filters | Search history and cross-branch filters |
| 24. Alerts | In-app notices for stock, expiry, payments, limits, loans, budgets, tasks and follow-ups, local filters | System push, quiet hours, comprehensive unread history and server alerts |
| 25. Assistance | Camera OCR, typed parsing, browser speech recognition where available, local keyword reports, historical averages and suggested restocking | No hosted language model, fraud scoring or guaranteed OCR accuracy. Review every extracted field |
| 26. Utilities | Calculator, tax, interest, EMI, margin, conversion, due dates, cash count, EAN-13 and QR, calendar and notes | Supply the exchange rate. Barcode printing requires your assigned product number |
| 27. Offline | Public shell caching and recovery of old guest books, encrypted single pending change for supported signed-in operations, conflict review, idempotent retries, cross-device refresh | Signed-in users require a connection to load records and confirm drafts. No multi-operation offline queue or background posting |
| 28. Backup | Manual JSON and encrypted backup, validated restore as a new business, CSV and vCard import review, inventory and transaction CSV | No scheduled archive, Google Drive, Excel import or full version history. Imports are limited to 1.5 MB and batches to 100 records. CSV is for analysis and selected imports. Use full backups for migration |
| 29. Privacy | Device screen lock, hidden amounts, session controls, account activity, period lock and encrypted backups | No biometric, transaction PIN, full MFA, device screenshot prevention or ownership transfer. Financial closing blocks postings through the selected date and has no reopen action |
| 30. Languages | English, Urdu and Pakistani Pashto interface support, RTL and six business currencies | Some new controls use English. Additional languages and regional calendars are pending. Book dates use Karachi time |
| 31. Settings | Themes, accent, font scaling, Home choices, payment defaults, paper sizes, privacy and alert preferences | Additional template, precision, printer and localization controls |
| 32. Membership | Current tools remain available without paid checkout | Subscription billing, entitlements, trials, coupons, renewals and purchase restoration require development |
| 33. Help | Help center, terms, privacy and support email draft to an entered contact | No managed support inbox, live chat, tickets, ratings or video onboarding |
| 34. Administration | Restricted existing platform owner console and read audit | No customer account suspension, financial administration, subscription or support administration |
| 35. Advanced | Manual journal and chart, closing date, warehouse transfers, loyalty, targets, field agents, collections, delivery status, live catalog and WhatsApp order drafts | Manual journal is separate from operating books. Automated year-end close, exchange postings, vouchers, external integrations and independent auditor access remain open |

## Implementation and verification

Apply migrations through 0006_business_selection.sql in order. The sixth migration remembers each account’s selected business. The staff release requires three additional tables and seven indexes. Financial writes use the same validators on the device and server. Use the normal versioned command route with the current shop revision and a unique idempotency key. Command field allowlists are in `server/operations.js`. The additional form schemas and business rules are in `public/js/office.js`.

A signed-in recipient must send same-origin JSON POSTs to `/api/statement` and `/api/catalog`. Share secrets are generated in the browser, sent in a URL fragment and verified against a stored digest. Keep fragments out of analytics, logs and support screenshots. API responses are excluded from the public service worker cache. Restores omit access grants. Revoke obsolete links on the original shop.

Run `npm run build` and `npm test` with Node 24. Run `tests/d1-smoke.cjs` with Miniflare 4 and esbuild in the test environment. Point the Python Playwright scripts in `tests` at an isolated local server using `PORT`. They create synthetic users and records. The camera test uses generated frames. Test real cameras, permission prompts, printers and production identity providers separately before rollout.
