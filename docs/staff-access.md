# Staff access, stock transfers and exports

## Give access to one shop

1. The employee signs in with their own verified account and opens **Staff → Staff access → My staff ID**. Share that ID privately with the owner. No password, QR approval, recovery code or Firebase token is needed.
2. Switch to the correct shop. Use **Staff → Add staff** to create or select a payroll profile. Under **Staff access → Manage access → Invite staff**, match the profile to the ID in person. Choose the role. For a rider, check the specific customers they serve. Verify the selection and confirm.
3. The employee opens **Staff access → Shared shops → Refresh**, verifies the business and role, then accepts or declines. Choose **Open shop** to work. A new invitation expires after seven days. Revoke or update an expired invitation before inviting again.
4. The owner can change permissions or revoke access from **Manage access**. Role changes suspend access until accepted again. Reassigning a rider's customers takes effect at the next server request. An out-of-date screen must refresh before saving. Previously downloaded files remain with their recipients.

A payroll title grants no login rights. Each membership covers one business. A person can work for multiple businesses and still have their own private books. Sign-in is required for all shops. The platform support account remains separate from all these roles.

| Role | Granted in the staff workspace | Limits |
|---|---|---|
| Manager | Manage stock, customers, suppliers, bills, cash and payments. Review field collections and see shop totals | Cannot grant access, change credit limits, override credit limits, export, attach files, change security settings or review their own collections |
| Cashier | Sell available Main stock at listed prices with configured item taxes. View customer balances and record customer payments | No cost, profit, supplier, contact details, price edits, discounts, payroll, exports, reversals or full ledger |
| Accountant | Read ledgers, customer and supplier statements, bills, balances, stock, wallets and monthly payroll calculations. Download transaction CSV or XLSX | No ledger changes, originals of attachments, national IDs, backup, access controls or security settings |
| Rider / salesperson | View assigned customers, their delivery records and bills. Submit a collection for approval | Cannot post a payment directly. No unassigned customers, payroll, full ledger or file access |

From **Staff access → Collections**, confirm actual receipt before approving. Rejection makes no ledger change. The server rechecks outstanding credit on approval. Two approvals cannot post twice. Pending collections stay available for review even if a collector leaves. This workflow is distinct from the owner's manual entry of a verified payment in Tools.

**Staff access → Record history** shows the shop owner the account, role, time, revision and field changes from this release onward. Filter by action, type and record ID. Stock, staff, party and Tools indices start at zero. Entry numbers start at one. Membership and collection references use UUIDs. Amounts in raw history are minor units. Contact fields, files and notes are masked. Nested data is summarized. History is append-only through the application and is not an independent tamper-proof archive. Older records have no retroactive diff. Legacy link acknowledgments, platform reads and exports have separate handling. Keep backups and audit records private.

## Stock and Excel

- In **Tools → Inventory**, open the branch and warehouse tab. Add the destination and choose **Send stock**. Check the product, variant, origin, destination and quantity. Open the shipment and select **Confirm stock transfer**. Choose **Received** only after physical receipt or **Returned to sender** after return. Only one outcome is possible. Stock in transit is reserved. The overall quantity includes stock at all locations. Only Main is available for checkout. Existing immediate transfers retain their original meaning.
- Branches share one business and one accounting book. The owner controls shipments. Separate company books, location-specific staff logins and independent recipient signatures remain outside this workflow.
- Under **Reports → Cash report**, choose a period and download CSV or XLSX. An accountant uses **Shared shops → Open shop → Transactions** for a shop-wide export. The workbook is generated locally using the pinned fflate ZIP writer. Numeric values use the shop currency. Text cells remain literal. Files are unencrypted and should be shared only with permission. Excel import, unattended exports and full statutory statements remain open.

## API and storage

Use the authenticated same-origin contract and revision rules in [release.md](release.md). Private responses are no-store. Staff data stays out of owner snapshots for foreign shops, offline drafts and the service worker. Staff changes require a connection. Retry an uncertain save from the same dialog using the existing operation key. Reconcile the ledger before re-entering an uncertain payment after closing the dialog.

| Route | Contract |
|---|---|
| GET /api/v1/team | Own pending invitations and active memberships |
| GET /api/v1/work | Required shop, optional view, party for a statement and month for payroll. Allowed views are returned in meta.views. Fields are selected by the server before filtering |
| GET /api/v1/history | Shop owner only. Required shop, optional kind, position and action substring q |
| GET /api/v1/branches and /api/v1/stock-transfers | Shop owner only. Required shop. Includes Main, existing moves, confirmations and in-transit shipments |
| POST /api/v1/team-export | Active accountant only. Requires shop, revision and format csv or xlsx. Authorizes and logs the request, returning transaction columns for local generation |
| POST /api/v1/exports | Owner export permit for csv, xlsx or print |

All read routes accept limit, offset and q. Original owner views, snapshots, legacy commands, backup, settings and draft keys stay restricted. Read access is checked on each request. Revocation invalidates the grant on the server immediately. The workspace also checks the grant periodically while open, and closes when offline or backgrounded. Already displayed data cannot be recalled remotely.

Use POST /api/v1/commands with an Idempotency-Key, shop, revision, action and data. The server derives actor and authority from the session. A role in an invitation describes the recipient. Access changes, business writes, receipts, history and applicable stock movements share the D1 transaction.

| Action | Data |
|---|---|
| invite | account, staff, role, assignments |
| permissions | member, role, assignments |
| accept, decline, revoke | member |
| collect | party, amount, optional note |
| approve, reject | collection |
| office | kind branch with name, address, manager. Dispatch uses kind dispatch with product, from, to, qty, note. Confirmation uses kind arrival with parent and status. Put the fields other than kind under values |

Assignments contain up to 500 shop-local customer indices for a rider. Other roles use an empty list. The server checks recent membership changes before inviting and limits a shop with 40 recently changed membership rows in 15 minutes. Expired, revoked and declined grants never authorize staff reads. Restoring a business does not grant employee access or carry over the original membership, review queue or audit history. Resolve pending payments in the original book.

## Deployment and verification

Apply only missing migrations in order. With 0001–0004 present, apply [0005_team.sql](../migrations/0005_team.sql) on isolated preview D1 first. Check shop_members, team_collections, record_history and seven new indexes. Expect 16 application tables after 0005. Apply [0006_business_selection.sql](../migrations/0006_business_selection.sql) for 17 tables before releasing account restoration. No existing shop rows or credentials are rewritten. Keep preview locked with SK_PREVIEW_LOCK set to true. Use the in-memory harness in [release.md](release.md) for synthetic sign-ins. After preview checks pass, apply the identical migration on the verified production DB before promotion.

Review server/team.js, history.js, store.js, api.js, operations.js and resources.js for enforcement. The client lives in public/js/team.js, office.js, work-tools.js and app.js. The workbook writer is client/xlsx.js. Run npm run build, npm test, npm audit, tests/d1-smoke.cjs, tests/team_browser.py, tests/account_browser.py, tests/browser_workflows.py, tests/mobile_camera.py and tests/tools_workflows.py. Test coverage includes role changes, assigned customers, delivery scope, stale saves, revocation, self-approval denial, competing receipts, XLSX, masked data and restoration.

If a release must be withdrawn, stop writes before rolling back. Older clients cannot safely interpret outstanding shipments. Prefer a forward correction retaining shipment accounting and membership checks. Preserve D1, credentials, records and drafts. Never roll back the schema. See [provider requirements](providers.md) and the [feature matrix](digital-katha.md) for the remaining work.
