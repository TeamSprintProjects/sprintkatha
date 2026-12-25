# Invoices

[Operating instructions](../README.md#invoices-and-receipts) · [Staff roles](staff-access.md) · [Release checks](release.md)

## What is saved

A stock bill follows the existing sale workflow. The preview uses the current cart. An issued bill uses recorded quantities, prices, discounts, tax and payment split. The outstanding amount uses the current allocation of receipts and returns. The original paid amount can therefore differ from the total less the current balance. Reversed entries stay on the receipt path. Use the plain receipt for payment QR codes, reversals, tendered cash and cash change.

A standalone custom invoice is an owner-created document. It can represent services or products outside the inventory. It has no effect on stock, cash, tax reports, loyalty points or customer balances. It never initiates payment. Recording a separate sale or cash entry is a deliberate action. Issued documents keep the entered seller and recipient fields. Copy to a new number for a replacement. Do not reuse a custom number. The app reserves no numbers outside the custom invoice series.

Use **Settings → Business setup** for a logo. The current business logo and default A4 design are applied when printing. Template labels are in English. Customer names and descriptions keep their original script. Product price overrides and discounts use the sale rules. On custom invoices each line is rounded half up to minor units, a fixed discount is subtracted once, and tax is a percentage of the discounted subtotal. Enter up to three decimals for quantity and two for rates, monetary amounts and tax percentage. Payment cannot exceed the invoice total. A custom invoice accepts 1–50 lines. Additional pages carry long descriptions and overflow details.

## Owner API

Both writes use the existing authenticated `POST /api/v1/commands` with a unique `Idempotency-Key`, `shop`, `revision`, `action` and `data`. A staff role grants neither write. The existing transactional receipt, live session check and business revision guard apply.

- `invoiceStyle` accepts `{style}`, an integer from 1 through 21. Each business has an independent selection. Style 1 is the initial fallback.
- `invoice` accepts `{document}`. Required fields are `number`, `date`, `seller`, `customer` and `rows`. A row contains `description`, `qty`, `rate` and optional `unit`. Optional fields are `due`, `reference`, `owner`, `address`, `phone`, `email`, `customerAddress`, `customerEmail`, `customerPhone`, `method`, `bank`, `notes`, `terms`, `discount`, `taxRate` and `paid`. Use text fields and ISO dates. Computed totals and additional fields are rejected. The server recomputes totals with the same fixed-point functions as the preview.
- The original profile metadata in D1 stores an optional `invoiceBook` object containing `style` and `documents`. Loading a shop, updating a profile, and exporting or restoring a version-1 backup preserve this object. No schema migration is required. Invoice storage per business is limited to 1,000 documents and less than 320,000 UTF-8 bytes, whichever is reached first. Preserve regular backups. Existing import and database row limits still apply.
- Public artwork lives in `public/assets/invoice-01.svg` through `invoice-21.svg`. The static vectors were extracted from the supplied 21-page PDF with the placeholder strings removed. The large total field shows the gross invoice total. The bottom strip distinguishes payments and the balance due. No buyer records, email credentials or session information belong in the public files. The app uses `public/js/invoice-layouts.js` for PDF point coordinates and generates text using escaped values. Output uses the existing owner export authorization. Printable copies contain private business data.

## Verification and recovery

Run the build and tests in [release checks](release.md), including `tests/invoice.test.js`, `tests/d1-smoke.cjs` and `tests/invoice_browser.py`. The browser test exercises two independent sessions, service invoices without stock, price and tax rounding, template changes, long bills, printing, mobile preview controls and privacy masking. Exercise a sample with a physical printer before relying on paper margins. The browser controls printing and PDF creation.

Deploy to the separate locked review environment first. Previous application versions do not understand invoice metadata. Prefer a forward fix. If an emergency rollback is necessary, protect existing D1 data and pause business writes until a compatible version is in place. An old writer could drop invoice metadata on a profile update.
