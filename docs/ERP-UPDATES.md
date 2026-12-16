# ERP updates (16 Dec 2026)

Run `deploy/v2-erp-updates-setup.sql` once in the Supabase SQL editor, after all other `deploy/v2-*.sql` files.
It replaces `sales_order_resync`, `purchase_ledger_sync`, `dtf_stock`, `commission_accrue` and `commission_balances`,
so do not re-run the older files afterwards. Run it before (or right after) the site update goes live: the new Orders form
writes the new order columns.

## What changed

| Area | Behaviour |
|---|---|
| Sidebar | Inventory (Products, Accessories, DTF), Buying (Purchases, Suppliers, Assets), Receivables & Payables. |
| Opening stock / adjustments | Rows in the purchase tables with `kind` opening / increase / decrease. No cash, no payable. One opening row per product and per accessory item; DTF opening once per size/type. |
| Purchases | Three tabs. Cost per piece × quantity = total. Wallet chosen = paid; empty = payable. Asset purchase creates its Fixed Asset row (FA-0001...). |
| Products | Name, category, SKU, design, size, colour, selling price, cost per piece, opening quantity, total value. Stock, sold qty, value shown from delivered orders. |
| Orders | Phone first (existing customer attached, new one created), product search, commission person, heat press cost and quantity, DTF used, advance / paid Yes-No, labels on every field. Net profit shown on list and detail. |
| Delivery | One posting set: sale, COGS, packaging, DTF used, courier and other costs, heat press (Dr 5110, Cr 2050), commission (Dr 5200, Cr 2200/2210). Leaving Delivered reverses all of it. |
| Commission | Gross profit × rate. Accrued, paid, outstanding. Payment cannot exceed outstanding, lowers payable and wallet, not a second expense. |
| Cash & Accounts | Ledger balances per wallet, total settled cash (courier COD excluded), fund transfer (reversible, never income or expense). |
| Receivables & Payables | Receivable from delivered unpaid orders. Payables: supplier, asset, expenses; Pay button settles from a wallet. |
| Dashboard | Added inventory values, payables, assets, liabilities, valuation, commission, heat press, gross and net profit. |

## Decisions taken (change if wrong)

* Owner commission is now an expense like any other (Dr 5200, Cr 2210). Before, it was an equity settlement (Dr 3100).
* Heat press cost is booked as an expense payable (2050) so profit falls and cash does not move until it is paid.
* Opening stock and stock increases credit 3200 (opening equity); a stock decrease is written off to 5100.
* Manual Assets register entries post Dr 1300 / Cr 3200 (no cash). Entries made by an asset purchase post once, from the purchase.
* The Formula Chamber commission-base settings no longer drive order commission; the base is gross profit.
* New assets from purchases default to straight line over 5 years, no salvage: change on the Assets page.
* Total liabilities = total payables, including customer advances held (2300).
