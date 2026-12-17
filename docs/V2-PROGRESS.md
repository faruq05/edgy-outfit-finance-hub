# V2 upgrade: progress and decisions

Source documents: Developer Requirements (PDF), Module Connection Map (PDF), System Upgrade Instructions (MD).
Accounting period starts 01 January 2027. All money is BDT.

## SQL to run in the Supabase SQL editor, in this order

Each file is safe to re-run. Run `deploy/new-supabase-setup.sql` first if the project is new.

1. `deploy/v2-ledger-setup.sql`: central double-entry ledger, chart of accounts, reversals.
2. `deploy/v2-assets-setup.sql`: fixed asset register and monthly depreciation.
3. `deploy/v2-dtf-setup.sql`: DTF sizes, batches, usage and direct sales.
4. `deploy/v2-formulas-setup.sql`: formula store and version history (Formula Chamber).
5. `deploy/v2-expense-ledger-setup.sql`: expenses post to the ledger.
6. `deploy/v2-dues-ledger-setup.sql`: dues post to the ledger.
7. `deploy/v2-purchases-ledger-setup.sql`: inventory, supplies and asset purchases post to the ledger.
8. `deploy/v2-orders-ledger-setup.sql`: delivered orders on the old one-line table post to the ledger.
9. `deploy/v2-orders-upgrade-setup.sql`: **new.** Multi-product orders, partial and multiple payments,
   packaging from Supplies stock, weighted average cost saved at delivery.
10. `deploy/v2-reports-setup.sql`: read-only period functions for the ledger reports.
11. `deploy/v2-commission-shareholders-setup.sql`: **new.** Commission people (generated IDs), accruals and payouts, shareholder money in and out, and valuation snapshots.
12. `deploy/v2-import-setup.sql`: Excel import (`import_workbook`). Re-run after step 11 when updating from this pass.
13. `deploy/v2-refunds-setup.sql`, `deploy/v2-capital-ledger-setup.sql`: refunds and capital log.
14. `deploy/v2-erp-updates-setup.sql`: **run last.** Replaces several functions above (order resync, commission, heat press, DTF).
    Without it, owner commission is posted to equity instead of an expense.

Steps 1 to 14 are the full list. Do not run `deploy/v2-reset-2027.sql` or `deploy/v2-dummy-data.sql` on the live database.

After step 9 the old `orders` table is read only; its trigger is removed. Its rows show under
"Orders before the upgrade" on the Orders screen.

## What is built

- `src/lib/v2/formulas.ts`: every formula in section 10 of the requirements, implemented once.
- `src/lib/v2/journals.ts`: chart of accounts and one balanced-journal builder per business event.
- Ledger SQL (steps 1 to 9 above), each module tested against Postgres (PGlite): ledger 16 checks,
  assets 5, DTF 18, formulas 12, expenses 8, dues 9, purchases 8, old orders 10, new orders 33.
- Orders screen (`src/components/app/SalesOrdersPage.tsx`): several products per order, packaging
  picked from Supplies, costs and cost wallet, payments with history, admin void and delete, and
  the status change. Paid, due and advance come from `sales_order_totals`.
- Formula Chamber, Assets, DTF, expense, dues and purchase screens, with warning pills where a
  mistake is likely.
- WordPress read endpoints under `/api/wp/v1/$resource`. They fail closed while `WORDPRESS_API_KEY`
  is unset. See `docs/WORDPRESS-API.md`.

### How orders post

- Only a Delivered order posts: sale (4000, 4010, discount 4900), COGS (5000 at the weighted average
  cost saved on each item at delivery), packaging (5110 against 1220 Supplies), and delivery and
  other costs (5110 against the cost wallet).
- Payments before delivery sit in Customer Advance (2300). Delivery applies them. Payments after
  delivery reduce Accounts Receivable (1100); any excess becomes advance.
- A payment is voided, never edited. It can be voided before delivery, or after delivery if it was
  taken after delivery. A payment the sale already applied needs the order changed from Delivered first.
- Delivery is refused if a packaging item would take Supplies below zero.
- Later purchases never change the cost of a delivered order.

## Not done yet

1. **Reports.** Profit and loss, balance sheet, cash movement and trial balance now come from the ledger
   (Reports page, top section). Operations section (same page, read only): sales by product, product stock,
   DTF and supplies stock, active fixed assets and customer balances.
   Payables (ledger payable accounts and open payable dues) and dashboard figures are built too.
   Valuation can be saved for any past date. The commission screen can tie an accrual to a delivered order,
   and the base is then worked out from that order with the saved Formula Chamber settings.
   A commission accrual for an order is refused if one already exists for that person.
2. **Shareholders.** Share transactions and valuation history are not yet tied to the ledger.
3. **Commission management** (people, IDs, three calculation methods, accrual and withdrawal). Not built.
4. **Formula version on each posting.** New postings use the current formula, but the version used is
   not yet stored on each journal line.
5. **Opening balances and the reset.** The brief says the system is reset to zero at 01 January 2027.
   Clearing existing transactions is destructive and was not done. It needs Omor's go-ahead.
6. **Old order data.** Old one-line orders are not copied into the new tables. They stay read only.
7. **Cost basis.** COGS uses the weighted average of all purchases of the product to date, not only the
   stock still on hand. If a product name has no purchases, its cost is 0.

## Open questions for the business owner

- Owner commission accrual: the brief does not name the account. `ownerCommissionPayable` is a
  placeholder; no owner accrual journal is built yet.
- DTF used in production: this pass books the cost to WIP (1230), which moves to COGS when the shirts
  sell. Confirm.
- Courier COD: courier account balances are not counted as available cash. Confirm.
- Overpayment: recorded as Customer Advance (2300). Confirm.
- Sales discount: revenue is posted gross and the discount is a debit to Sales Discount (4900).
- Packaging cost on each order is the weighted average of Supplies at delivery, and a delivery needs
  enough Supplies stock. Confirm that a refused delivery is the right behaviour, rather than a warning.

## Judgment choices for shareholders and commission

These follow the brief where it is clear. Where it is not, the choice is listed here so it can be changed.

- **Commission methods.** Three: percent of commissionable profit, percent of commissionable sales, and a fixed
  amount per order. The percent methods take the base the app works out from the Formula Chamber settings.
- **External commission** is an expense: Dr 5200, Cr 2200 on accrual; Dr 2200 against cash on payout.
- **Owner commission** is an equity settlement, not an expense: Dr 3100 Owner Drawings, Cr 2210 on accrual;
  Dr 2210 against cash on payout. This follows the brief's "equity/drawing treatment". Confirm if the owner
  wants it differently.
- **One accrual per person per order** is enforced by a unique index. The commission screen does not yet
  attach an order, so accruals made there are per period and are not limited by this index.
- **Commission entries are append-only.** A mistake is corrected by a reversal, never an edit.
- **Shareholder investment** credits Share Capital (3000). **Withdrawal** debits Owner Drawings (3100).
  Shareholder share percentages stay in the existing `shareholders` table.
- **Valuation** is total assets minus total liabilities from the ledger (book equity), and "value per 1%" is
  valuation divided by 100, since shares are percentages summing to 100. A snapshot is saved only when an
  administrator presses the button.

## Not built, and why

- **Dashboard figures** are built. Sales and expenses for the year, cash and bank, customer balances, product
  stock, supplier and commission payables. Figures come from the ledger.
- **The 01 January 2027 reset** was approved by Omor on a decision card. The script is `deploy/v2-reset-2027.sql`.
  It copies every transaction table to schema `reset_backup_20261215`, then empties the transaction tables and
  the ledger. It keeps products, wallets, shareholders, suppliers, customers, settings, formulas, the chart of
  accounts, users and the activity log. It refuses to run a second time. Tested on a local Postgres copy (8 checks).
  Result (reported by Omor, 15 Dec 2026): the script ran successfully. The backup schema `reset_backup_20261215`
  exists, the transaction tables and the ledger are empty, and wallets and products kept their rows. This container
  has no access to his database, so these checks were confirmed by Omor, not run here. Recovery, if needed: copy
  rows back from the backup schema.

## Browser testing (this pass)

Run in Chromium against the local dev server, with Supabase calls answered by fixture data (no live project
was reachable). Checked, all passing: Commission (order base 168.00 from SO-1, accrual and payout sent with the
right arguments, no page errors); Shareholders (investment sent to the ledger function, valuation saved only on
the button); Orders (SO-1 totals 280 and due 180, new order saved as Pending with its item line, payment recorded,
payment voided with a reason). Found and fixed: a new order opened with no product line.
Not covered by this browser pass: owner commission and manual-base accruals, the Add person form, valuation history
display after a save, and the Reports page. These need a run against the live project after deployment.

## Calculation audit (17 Dec 2026)

Checked against the Answers sheet of `edgy-outfit-v2-dummy-data.xlsx`. Test: `src/test/v2-dummy-answers.test.ts`, which
loads the deploy SQL into PGlite and imports the workbook with `import_workbook`.

Fixed in this pass:
- **COGS was 0 on imported Delivered orders.** Orders were finalised before the purchases were imported, so each line
  saved a cost of 0 permanently. Orders are now finalised after every other section (`v2-import-setup.sql`).
  Result: COGS 1,700 and inventory 97,300, as expected.
- **Workbook packaging cost was dropped on import.** It is now kept as a direct order cost (other cost), since
  the workbook names no Supplies item. Result: order costs 291, as expected.

Correct as checked (cash, wallets, receivables, payables, loans, fixed assets, share capital, sales, delivery income,
operating expenses, trial balance, product stock).

Open for Omor (not changed):
- A receivable with no money moved and dated on or after 01 Jan 2027 (the refund owed, 1,000) is posted to Sales Discount
  (4900), which lowers profit. The Answers sheet keeps it out of profit. Needs an offset account chosen by the owner.
- Unpaid order costs (291) on Delivered orders with no cost wallet are booked to Expenses Payable. The Answers sheet
  shows only the 2,500 electricity as payable.
- Owner commission is an expense with a payable (2210) in `v2-erp-updates-setup.sql`. Only correct if that file runs last.
- Not checked by any test: depreciation default life (5 years) and the rule that purchase does not charge depreciation,
  and the heat press and commission posting (checked by reading the code only).
