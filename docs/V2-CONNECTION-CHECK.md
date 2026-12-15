# V2 connection map check

Checked against Module Connection Map, sections 2, 3–9 and 12. "Done" means the database rule and the
calculation exist and are tested. "Partial" means the pieces exist but the existing module does not post
to the ledger yet. "Not yet" means nothing is built for it.

| Business event (map §2) | Status | Where |
| --- | --- | --- |
| Order delivered: revenue, delivery income, discount, COGS | Partial | `deliveredOrderJournal`, `cogsJournal` (TS, tested). Orders page not wired yet. |
| Customer pays later | Partial | `customerPaymentJournal` (TS). Not wired. |
| Customer overpays | Partial | `customerAdvanceJournal`, Customer Advance account. |
| Inventory purchase, paid or on credit | Partial | `inventoryPurchaseJournal` (TS). Purchases page not wired. |
| Supplies purchased and used | Partial | `suppliesPurchaseJournal`, `suppliesUsedJournal`. |
| Asset purchased | Done in SQL | `assetPurchaseJournal`; Assets register and monthly depreciation (`post_asset_depreciation`, tested). |
| Monthly depreciation | Done | `post_asset_depreciation`, tested: posts once per asset and month. |
| Asset disposal | Partial | `assetDisposalJournal` (TS, balances both gain and loss). No disposal screen yet. |
| DTF purchase batch | Done | `record_dtf_batch` (batch total must equal the lines), tested. |
| DTF used in production | Done | `post_dtf_usage`, tested: stock check, cost posted once. |
| DTF sold directly | Done | `post_dtf_sale`, tested: revenue, COGS, profit 50 on the spec example. |
| Expense paid | Partial | `expenseJournal` (TS). Expenses page not wired. |
| Loan received and repaid | Partial | `loanReceivedJournal`, `loanRepaymentJournal` (TS). Interest kept separate. |
| Wallet transfer | Partial | `walletTransferJournal` (TS): no income or expense. |
| Commission earned and withdrawn | Partial | Accrual and withdrawal journals (TS). No commission people or screen yet. |
| Owner drawings and capital | Partial | `ownerDrawingJournal`, `capitalContributionJournal` (TS). |
| New shares issued and shares transferred | Partial | Existing shareholder ledger (`record_share_transaction`) from before V2. Not yet tied to the new ledger. |
| Business valuation, price per share, ownership | Partial | Formulas in `src/lib/v2/formulas.ts` (tested with the brief's examples). The existing valuation page still uses its own calculation. |
| Reports (P&L, balance sheet, cash flow, and the others) | Not yet | Only the ledger views exist. |
| Dashboard figures from the ledger | Not yet | Current dashboard still uses the existing calculations. |
| Opening balances (once per module, reconciled) | Partial | Opening batches and assets flagged `is_opening`. Settings reconciliation not built. |

## Formula check (brief section 10)

All formulas in section 10 are implemented once in `src/lib/v2/formulas.ts`, with tests that use the brief's
own worked examples: order profit 620, customer due 1,080, DTF profit 50, 25% ownership for 4 and 8 shares,
break-even rounded up with no divide by zero, and straight-line depreciation capped at salvage.

Known gaps against the brief:
- Reducing-balance period is not defined in the brief. The app charges annual rate ÷ 12 per month (flagged).
- Owner commission accrual account is not named in the brief (flagged).
- DTF cost used in production goes to WIP (1230), then to COGS on sale (flagged).

## Next

Wire the existing Orders, Purchases, Expenses and Dues pages to post through the ledger, in one pass, so each
event posts exactly once. Then the reports and dashboard read from the ledger.
