# V2 upgrade: progress and decisions

Source documents: Developer Requirements (PDF), Module Connection Map (PDF), System Upgrade Instructions (MD).
Accounting period starts 01 January 2027. All money is BDT.

## Done in this pass (backend and calculations only)

- `src/lib/v2/formulas.ts`: every formula in the requirements, section 10, implemented once as the
  calculation source of truth. Covers orders, weighted average cost, break-even (rounded up, no divide
  by zero), straight-line and reducing-balance depreciation, DTF, cash and transfers, dues, commission,
  valuation, share price and ownership, and opening reconciliation.
- `src/lib/v2/journals.ts`: chart of accounts and one balanced-journal builder per business event in the
  Module Connection Map (delivered order, COGS, customer payment, purchases, expenses, asset purchase and
  disposal, depreciation, loans, wallet transfer, commission accrual and withdrawal, owner drawing,
  capital, DTF usage and direct sale).
- `deploy/v2-ledger-setup.sql`: central double-entry ledger in Postgres. Balanced journals are enforced
  at commit, posted journals are append-only, posting is idempotent by key, corrections are reversals
  (admin only), and clients can only read the ledger. Run it in the Supabase SQL editor after
  `deploy/new-supabase-setup.sql`.
- Tests: `src/test/v2-formulas.test.ts` uses the requirements' own numerical examples (order profit 620,
  customer due 1,080, DTF profit 50, 25% ownership, etc.). The SQL was run against Postgres (PGlite) with
  16 checks, including the balance trigger, append-only rule, idempotency, reversal and the admin-only
  reversal. Full suite: 131 tests pass; TypeScript reports no errors.

## Not done yet (needs decisions or a larger pass)

1. **Frontend.** The brief says both "do not change the frontend" and "add Assets, DTF, Commission and
   Shareholder screens". Those screens do not exist yet. Nothing in the UI changed in this pass.
2. **Wiring.** Orders, purchases, expenses, dues and wallets still write to the existing tables and
   do not post to the ledger yet. Wiring them changes behaviour, so it should follow an agreed
   opening-balance cut-over.
3. **Opening balances and the reset.** The brief says the system is reset to zero at 01 January 2027.
   Clearing existing transactions is destructive and was not done. It needs Omor's go-ahead.
4. **Products, multi-line orders, DTF batches, assets register, commission people, supplier payables.**
   The current schema is single-line orders, free-text wallets and categories, and no DTF or commission
   tables. These need new SQL (run by Omor) before the screens can be built.

## Open questions for the business owner

- Owner commission accrual: the brief says owner commission follows "equity/drawing treatment" but
  does not name the account to accrue to. `ownerCommissionPayable` is a placeholder; no owner accrual
  journal is built yet.
- DTF used in production: the map allows the cost to go to WIP or straight to product COGS. This pass
  uses WIP (1230), so the cost moves to COGS when the shirts sell. Confirm this.
- Courier COD: this pass treats courier account balances as not available cash, and only a settlement
  transfer into a bank, cash or wallet account makes COD available. Confirm.
- Overpayment: this pass records it as Customer Advance (2300). Confirm that this is the intended
  "explicit advance/customer-credit record".
- Sales discount: revenue is posted gross and the discount is a debit to Sales Discount, as in the
  map's example. Net Product Sales for profit is subtotal minus discount.
