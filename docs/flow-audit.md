# Sprint Katha flow audit

This document describes an earlier release. See the [Digital Katha feature matrix](digital-katha.md) for the current Tools workflows, limitations and verification steps.

**Baseline** — TeamSprintProjects/sprintkatha main at `0fef7bb`, including the Home, navigation, scanner localization and team credit changes that landed after the initial inspection of `691d9b8`. Status describes that baseline. The last column records the reviewed changes or outstanding dependencies. Evidence comes from the repository and isolated tests. No customer ledger was opened. “Working” applies to the flow named in the row. Partial coverage does not certify an entire module.

## Foundations, navigation and dashboard

| Flow | Baseline | Evidence and release scope |
|---|---|---|
| Sprint Katha branding, team credits, mobile and desktop themes | Working | Existing assets, light/dark switch, DM Sans, Outfit and bundled Arabic fonts preserved. |
| Accent presets and exact requested typography | Partial | Existing color tokens retained. No complete preset selector or new font family. |
| Six currencies, prices and quantities | Working | PKR, USD, AED, SAR, GBP and EUR use per-shop currencies. Two decimal money, three decimal measured quantities. No exchange rates. |
| English, Urdu and Pakistani Pashto | Partial | Language, direction, catalog labels, receipts and scanner existed. Added offline, export and workspace strings, isolated numerical references and protected literal wallet names. Full RTL, all errors, legal and generated strings need native-language review. |
| Home shortcuts, hidden/visible sections, date, alerts, recent activity | Working | Preserved existing defaults, first-visit behavior and saved preferences. Layout can deliberately have no dashboard panels. Added optional shortcuts without selecting them for existing users. |
| KPI cards, profit estimates, range chart and transaction feed | Partial | Cash, balances, low stock, overdue, history and interactive cash graph are available. No complete profit trend or every requested period and card. |
| Navigation, active shop switch, page-specific actions, keyboard | Working | Existing sidebar, bottom bar, More, floating action, search, calculator, theme and privacy remain. Ctrl+K, slash, Alt+C/B/P and Escape. Settings and More now include activity, wallet, consolidated, recovery, privacy and sync. |
| Global command palette and every filter | Partial | Search people, products, entries and tools. No general command or invoice query engine. |
| Accessible status, validation, tap size and focus | Partial | New 44 px screen rules for primary controls, focus return, inline errors and live status. All visual states, assistive technology and every small native control need additional testing. |
| Tools catalogue, store, helper, marketing and other designs | Partial | Existing design previews explicitly labeled. No publishing, cloud assistant, service delivery or simulated success. |
| Installable PWA and update handling | Missing | Added manifest, icons and fingerprinted public shell. Cache and offline transitions tested locally. Physical installation, updates and eviction on supported devices remain acceptance gates. |
| Backend and normalized data | Partial | Existing JavaScript application, Node/SQLite and Pages Functions/D1 use shared validation and scoped JSON records. No database or authentication platform replacement. |

## Shops, khata, money and sales

| Flow | Baseline | Evidence and release scope |
|---|---|---|
| Guest books and multiple signed-in shops, setup, logo and switch | Working | Local browser storage and shop-scoped D1. Setup retains currency and business profile. Guest data is local to a browser profile. |
| Customers and suppliers, receivable/payable, opening and running balances | Working | Separate lists and profiles, credit, settlement, due dates, ageing, limits and owner override. |
| Party details, initial avatars, CNIC, contacts, phone formats and tags | Partial | Supports profiles, contact picker/file review, optional ID fields and scan consent. No photo store or verified WhatsApp membership. |
| Debit, credit and payment entry | Partial | Amount, note, due date, payment wallet and automatic time. Standalone calculator. No complete per-entry keypad, custom timestamps, attachment store or full cheque workflow. |
| Party search, sorted groups, VIP and activity filters | Partial | Search across contact fields and list filters. Missing full sort/filter matrix. |
| Statement history and date filters | Working | Full, week and custom period, opening, changes and closing. Added branded print and local printable download. |
| WhatsApp PDF delivery | Missing | Manual reminder composer does not transmit invoice files. |
| Daily cash in/out and category recording | Working | Category suggestions plus free text, reference, document date, opening and running cash, range summary. |
| Cash filtering and till close | Partial | Some date and method filters. No cashier identity, locked Z-report or full filter set. |
| Cash, banks and named wallets, transfers | Working | Internal entries debit and credit accounts together. No bank instruction is issued. |
| Mobile load and utility commissions | Working | Records an already-completed service and retained commission. Provider execution is outside this ledger. |
| Inventory, supplier, barcode, SKU, category, brand, batch, expiry, units, sizes | Working | Shared stock models and all 21 preset categories, custom items, normalized units and distinct packs. No universal package conversion. |
| Purchases, movements, stock adjustments, low and expiring stock | Working | Sales and receiving affect stock. Reasoned changes retained. Release adds movement history from new commands only. |
| Retail and cost valuation, estimated margin | Partial | Known-cost figures have exclusions. The new summary returns null gross profit if any sale cost is missing. No inferred margin for unknown costs. |
| Camera codes, search and printable stock labels | Partial | Local barcode/QR reading and QR generation. Added sheet and narrow layouts. No calibrated roll printer or linear barcode label generator. |
| POS, search, quantity, price override, discounts, GST and split payments | Working | Shared pricing, digital portion, cash and khata remainder. Existing single digital wallet per bill. |
| Tax registration and compliance | Missing | No NTN/STRN editor, configurable invoice series or FBR certification. |
| Quote and conversion | Working | Quote does not post stock. Conversion uses saved prices once. |
| Full and partial sales returns | Working | Restores stock and reduces outstanding credit before cash refund. |
| Supplier purchase order and receiving | Working | Full receipt posts inventory, cash and supplier credit. No partial receipt workflow. |
| Branded invoices, statements, PDF and receipt formats | Partial | Added logo, business details, signature, A4/58/80 mm layouts and self-contained printable HTML. PDF uses the print dialog. No payment QR, full terms editor, Bluetooth or USB driver. |
| Staff contacts and pay settings | Partial | Designation, phone, ID, emergency number, start date and four pay bases. No photo storage. Designation grants no login rights. |
| Attendance, leave, overtime and mark-all | Working | Individual records and unmarked days supported. |
| Advances, cash wages and monthly payslips | Partial | Cash-linked wages, attendance calculation, commission, overtime, bonus and deductions. Bonus and deductions are calculation inputs. No immutable pay run or direct messaging. |

## Advanced features, security and recovery

| Flow | Baseline | Evidence and release scope |
|---|---|---|
| Local receipt, stock and ID scanning | Partial | Local OCR for English/Urdu, correction and confirmation. Improved shadow compensation on WebKit. Handwriting, arbitrary documents and Pashto OCR remain unverified. |
| Voice capture | Dependent on provider configuration | Microphone blocked by policy. Typed parser remains. No permission granted or speech recorded. |
| Multi-device updates and revisions | Working | Polling and conflict handling with transactional revision check. No push stream. |
| Durable retries and offline posting | Missing | Added original-key replay and one encrypted, explicit pending operation per account and shop after online unlock. No general multi-write queue, offline account unlock, background posting or automatic merging. |
| WhatsApp and SMS reminder templates | Partial | Editable EN/UR/PS messages with recipient handoff confirmation. Actual delivery depends on the installed app, network and user action. |
| Payment card and payment QR | Missing | Contact vCard, stock code and device approval are separate. None transfers funds. |
| Scheduled, bulk and reminder history | Missing | Due lists only. No provider dispatch, message history, retry schedule or broadcasts. |
| Installments, down payment and schedule | Working | Bill-linked monthly schedules and settlement. |
| Late fees | Missing | No penalty rules or posting. |
| Recurring cash | Partial | Monthly reminders must be manually confirmed. No unattended transactions or background triggers. |
| Consolidated owner view | Missing | Added authorized per-shop summaries and currency groups. Reads are separate shop snapshots, with no synchronized close across shops. |
| Branches, warehouse movements and sent/received transfers | Missing | Requires branch identities, stock reservations, receipt approval and reversal handling. |
| Single business owner, service operator and access logs | Working | Owner-scoped shops. Separate verified Google operator has time-limited, logged, read-only access disclosed in Privacy. No credential or guest book access. |
| Manager, cashier, accountant, rider and sales approvals | Missing | No delegated logins or invitations. No cashier response exists. Costs and profit must be omitted server-side before enabling any cashier account. |
| Per-record immutable audit, diffs and restores | Missing | Added append-only command receipts, movement and export request history. These do not reconstruct prior values or prove a download completed. |
| Product rankings, debtors, sales, tax and aging | Partial | Revenue rankings, top outstanding balances and five age buckets. No full dead-stock, best payer, margin or payment mix analysis. |
| Complete P&L, balance sheet, expense charts and Z-report | Missing | Gross profit and cash summaries are narrower reports. Requires chart of accounts and period rules. |
| Loyalty points | Working | Per-account earn/redeem rules with sales and returns. |
| Google, email verification, password reset and service-owner sign-in | Dependent on provider configuration | Existing Firebase selection retained. Provider flags and domain can be inspected without real logins. No email, reset or SMS sent. |
| Phone authentication | Dependent on provider configuration | Disabled. Unavailable message retained. No billing change. |
| Password fallback and recovery | Working | Existing non-Firebase deployments only. Cloud production continues to require Firebase. |
| Session management and QR approval | Partial | Session count and revoke-others, short-lived QR challenge. Added owner-scoped expiration list. No individual named device controls. |
| PIN, biometric and idle lock | Missing | Requires device enrollment and recovery design. |
| Hide balances and sharing | Partial | Masked money, guarded edit, reminder, imports and output paths. Tested masked receipt, print denial and combined view. Visual privacy cannot redact arbitrary user-entered text, existing files or screenshots. |
| Reversal and recycle bin | Partial | Compensating entries retain history. No soft-delete bin or 30-day purge. |
| Version-1 backup, restore and CSV | Working | Restore validates records and creates a separate business. JSON carries records, CSV exports transactions. Added revision-checked signed-in export authorization. Downloads are unencrypted. |
| Automated encrypted cloud backup, attachments and native XLSX | Missing | No upload, storage or scheduled jobs. CSV and print are not restorable backups. |
| API, schema, integrity and access | Partial | New v1 routes with ownership, pagination, filtering, request ID, allowlists and receipt tests. No branch API, delegated authorization, attachment route, broad sorting or per-resource generic CRUD. |
| Demo data and reset | Missing | Only isolated synthetic tests. Live shops were never seeded or reset. |
| Additional hosting targets | Missing | Current deployment uses Cloudflare and local Node only. No migration to MongoDB, Vercel or another service. |

## Separate work and acceptance gates

1. For offline support test multiple queued operations, two tabs, key renewal, device loss, failed storage and recovery on physical platforms. Never apply a stale cart silently.
2. Implement a branch ledger and transfer state machine before any cross-branch stock route. Validate a common cutoff and currency rules for formal consolidated reporting.
3. Add membership, assignment and field-level permissions with negative tests for every role, immutable record-level history, revocation and controlled recovery. Keep staff roles descriptive until then.
4. Design encrypted backup recovery, attachment authorization, PIN and biometric enrollment, retention and a recycle bin separately. Test restore from an independent device and loss of access.
5. Obtain operator approval for scheduled reminders, messaging, payments and SMS. Require explicit opt-in, suppression, quotas, delivery receipts and cancellation.
6. Validate late fees, accounting statements, XLSX, demo isolation, full translation coverage, assistive technology, installed-app updates and physical printers before marking those flows complete.

See [release and API details](release.md) and [provider handover](providers.md).
