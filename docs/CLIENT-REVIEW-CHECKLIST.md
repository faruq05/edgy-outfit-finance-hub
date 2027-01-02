# Client meeting (44 min video): 25-item checklist, against V3

The client was looking at **V3** (finance.edgyoutfit.com). An earlier version of this list was judged against V2; this one replaces it.
Source: automatic transcript of the Bangla audio, checked against the screen at each moment. Times are mm:ss.
**Built already** = V3 had it before this work. **Changed** = V3 had part of it. **New** = V3 did not have it.

| # | Time | What the client asked for | Result | Where |
|---|------|---------------------------|--------|-------|
| 1 | 01:00-08:00 | Old / New with the same form everywhere. Old never touches cash; New lowers the wallet. | **Changed.** Stock had it. Assets, receivables, liabilities and shareholders now use the same switch and keep every field visible. | All add forms |
| 2 | 01:34 | Total inventory updates by itself after a purchase. | Built already | Products, Accessories, DTF |
| 3 | 03:45-04:45 | Type the cost per unit **or** the total cost; the other is calculated. Same product, old and new, merges at average cost. | **New** (either cost). Averaging was built already. | Add stock |
| 4 | 04:45-05:45 | No fixed selling price on items, because online prices change. No Old/New column in the list. | **Changed:** both removed | Products, Accessories |
| 5 | 05:15 | Low stock status, with a level per item and a default. | Built already | Item edit, Settings |
| 6 | 06:29-07:30 | DTF is kept by size. Enter several sizes in one go with "Add size", Old or New. | **New** | DTF |
| 7 | 07:37-08:17 | Add asset: Old/New, name, category, cost, date, from whom, paid from which wallet. | **Changed:** same fields for Old and New | Assets |
| 8 | 08:30 | Order status: delivered, return, cancel. | **New:** Returned, with "goods back in stock" or "lost or damaged". Refund also works on cancelled and returned orders. | Orders |
| 9 | 09:08-09:55 | Profit = selling price + delivery charge − product, accessories, DTF, courier, heat press and other costs. | Built already; now laid out in that order | Orders |
| 10 | 10:00-11:55 | The selling price is typed on the order. | **Changed:** nothing is prefilled; a missing price is pointed out | New order |
| 11 | 11:07-16:43 | Accessories (zipper poly, courier poly) are their own section: pick one, its cost comes by itself, no selling price. | **New** | New order |
| 12 | 15:28 | Product: type 2 or 3 letters of the name or SKU and pick from suggestions. | **New** (it was one long mixed dropdown) | New order |
| 13 | 17:35-22:42 | DTF section by size, cost by itself. Remove the Design cost and Printing/DTF cost boxes. | **New.** Older orders keep and still count the values they had. | New order |
| 14 | 20:00-21:30 | Income first (products + delivery charge), then a Cost heading with every cost. | **New** layout | New order, order details |
| 15 | 22:37-23:05 | Show stock cost in three lines: Product, Accessories, DTF. | **New** | Order form, order details, Reports |
| 16 | 24:32 | Commission: 4 or 5 named people, picked on the order; inactive people are not offered. | Built already | Commission, New order |
| 17 | 25:46-28:32 | Asset lost or broken: make it inactive and the total asset value falls; active again restores it. No depreciation. | **New** | Assets |
| 18 | 28:00 | Active / inactive instead of delete. | Built already for items, people and wallets; new for assets | Item edit, Assets |
| 19 | 28:37 | Expense: choose a category; no Old/New. | Built already | Expenses |
| 20 | 29:12-30:15 | Cash & Accounts keeps only the wallet cards and the transaction history: Txn, Date, Wallet, Type, In, Out, Balance, Note. No courier COD section. The admin adds wallets and money here, opening balance included. Total cash is the sum of the wallets. | **New:** Add wallet, Add money (Old = opening balance, New = put in now), running Balance. **Removed:** courier COD section. | Cash & Accounts |
| 21 | 30:34-35:42 | Unpaid part of an order becomes a receivable by itself. Money lent out: wallet falls, receivable appears. Loan taken: wallet rises, liability appears. No due date. A **Settle** button, full or part. | **New:** money lent out, one Old/New form, Settle. **Removed:** due date. The first sentence was built already. | Receivables & Payables |
| 22 | 36:12 | Commission earned, paid and remaining per person. | Built already | Commission |
| 23 | 37:14-38:34 | Shareholder with ownership % and investment. Valuation = all assets − liabilities. | **Changed:** % and investment are entered together, Old or New. Valuation was built already. | Shareholders |
| 24 | 39:35-40:30 | Dashboard in the V2 look: icon cards, graphs, and a settings button to show or hide each card. The year list needs 2027. | **Changed:** V2 groups and cards, two graphs, low stock list; every card, graph and list can be hidden; next year is in the list. | Dashboard |
| 25 | 41:34 | Settings: wallets, expense categories, default low stock. | Built already | Settings |

## Confirmed by Omor on 31 December
- 29:42: "not needed" meant the courier COD section on Cash & Accounts. A courier's settlement is recorded from the order itself; the dashboard still shows the total held.
- 39:46: the look he preferred is the V2 dashboard.

## Rules approved on 31 December, and where each comes from
| Rule | Source |
|------|--------|
| Heat press is internal; design and printing are part of DTF; Net = Gross − Commission; commission on a confirmed sale | Client requirement |
| Four ways to settle courier and other costs, each counted once | Approved business rule |
| Lost or damaged goods are a loss in the original order | Approved business rule |
| The refundable amount is typed; money kept is income without commission | Approved business rule |
| Ownership typed by hand, capital percentage separate | Approved business rule; the PDF asks for "the agreed share method", which was never agreed |
| The list of assumptions in `docs/V3.md`, part 13 | Approved assumptions |

Deploy order: run `13-order-costs-returns.sql` in the SQL editor, then deploy the screens.
