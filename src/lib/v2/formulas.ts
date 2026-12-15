// V2 business formulas, implemented exactly as written in the Edgy Outfit
// Developer Requirements (section 10, "Mandatory Formulas & Calculation Logic").
// This file is the calculation source of truth for the backend. Pages should
// display these results, not recalculate them. All amounts are BDT (৳).
//
// Pure functions only: no database, no React, no side effects.

/** Round to 2 decimal places (paisa), half away from zero. */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
}

const num = (v: number | null | undefined) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// ---------------------------------------------------------------------------
// A. Orders & Sales
// ---------------------------------------------------------------------------

/** Row Subtotal = Quantity × Unit Selling Price */
export const rowSubtotal = (qty: number, unitPrice: number) => round2(num(qty) * num(unitPrice));

/** Product Subtotal = Sum of all product row subtotals */
export const productSubtotal = (rows: { qty: number; unitPrice: number }[]) =>
  round2(rows.reduce((sum, r) => sum + rowSubtotal(r.qty, r.unitPrice), 0));

/** Net Product Sales = Product Subtotal − Discount */
export const netProductSales = (subtotal: number, discount: number) => round2(num(subtotal) - num(discount));

/** Customer Total = Product Subtotal − Discount + Customer Delivery Charge */
export const customerTotal = (subtotal: number, discount: number, deliveryCharge: number) =>
  round2(num(subtotal) - num(discount) + num(deliveryCharge));

/** Total Paid = Sum of all successful payments received against the order */
export const totalPaid = (payments: number[]) => round2(payments.reduce((s, p) => s + num(p), 0));

/**
 * Customer Due = Customer Total − Total Paid.
 * A payment never creates a negative receivable: any overpayment is returned
 * as `advance` (customer credit) and `due` is floored at zero.
 */
export function customerDue(total: number, paid: number): { due: number; advance: number } {
  const diff = round2(num(total) - num(paid));
  return diff >= 0 ? { due: diff, advance: 0 } : { due: 0, advance: round2(-diff) };
}

/**
 * Order Profit = Net Product Sales + Delivery Income − Product COGS − Applicable Direct Order Costs.
 * Pass each direct cost once (courier, packaging, boosting, design if not in product cost, other).
 */
export function orderProfit(input: {
  netProductSales: number;
  deliveryIncome: number;
  productCogs: number;
  directCosts: number[];
}): number {
  const direct = input.directCosts.reduce((s, c) => s + num(c), 0);
  return round2(num(input.netProductSales) + num(input.deliveryIncome) - num(input.productCogs) - direct);
}

// ---------------------------------------------------------------------------
// B. Products, Inventory & Supplies
// ---------------------------------------------------------------------------

/** Opening Stock Value = Opening Quantity × Opening Unit Cost */
export const openingStockValue = (qty: number, unitCost: number) => round2(num(qty) * num(unitCost));

/**
 * Weighted Average Unit Cost = (Old Stock Value + New Purchase Value) ÷ (Old Quantity + New Quantity).
 * With no stock on hand after the purchase the average is 0, never a division by zero.
 */
export function weightedAverageCost(oldValue: number, oldQty: number, newValue: number, newQty: number): number {
  const qty = num(oldQty) + num(newQty);
  if (qty <= 0) return 0;
  return (num(oldValue) + num(newValue)) / qty;
}

/**
 * Current Stock = Opening + Purchased + Resellable Returned − Delivered Sold − Other Usage.
 * Callers must pass sums of actual stock movement records, each counted once.
 */
export const currentStock = (p: {
  opening: number;
  purchased: number;
  resellableReturned: number;
  deliveredSold: number;
  otherUsage: number;
}) => num(p.opening) + num(p.purchased) + num(p.resellableReturned) - num(p.deliveredSold) - num(p.otherUsage);

/** Inventory Value = Current Stock Quantity × Applicable Weighted Average Unit Cost */
export const inventoryValue = (qty: number, wac: number) => round2(num(qty) * num(wac));

/** Product COGS = Sold Quantity × Applicable Weighted Average Unit Cost */
export const productCogs = (soldQty: number, wac: number) => round2(num(soldQty) * num(wac));

/** Supplies Usage Cost = Quantity Used × Applicable Weighted Average Unit Cost */
export const suppliesUsageCost = (qtyUsed: number, wac: number) => round2(num(qtyUsed) * num(wac));

// ---------------------------------------------------------------------------
// C. Break-even (only when break-even tracking is enabled by the caller)
// ---------------------------------------------------------------------------

/** Contribution Per Unit = Selling Price Per Unit − Variable Cost Per Unit */
export const contributionPerUnit = (sellingPrice: number, variableCost: number) =>
  round2(num(sellingPrice) - num(variableCost));

/**
 * Break-even Quantity = Fixed Costs ÷ Contribution Per Unit, rounded UP to a whole unit.
 * If contribution is zero or negative no break-even exists; the result says so instead of dividing.
 */
export function breakEvenQuantity(
  fixedCosts: number,
  contribution: number,
): { achievable: true; units: number } | { achievable: false; units: null } {
  if (num(contribution) <= 0) return { achievable: false, units: null };
  // Strip floating-point noise before rounding up (e.g. 1000 / 0.1 must be 10000, not 10000.000000001).
  const raw = num(fixedCosts) / num(contribution);
  return { achievable: true, units: Math.max(0, Math.ceil(Number(raw.toFixed(9)))) };
}

// ---------------------------------------------------------------------------
// D. Assets & Depreciation
// ---------------------------------------------------------------------------

/** Straight-Line Annual Depreciation = (Original Cost − Salvage Value) ÷ Useful Life in Years */
export function straightLineAnnual(cost: number, salvage: number, usefulLifeYears: number): number {
  if (num(usefulLifeYears) <= 0) return 0;
  return round2((num(cost) - num(salvage)) / num(usefulLifeYears));
}

/** Straight-Line Monthly Depreciation = Annual Depreciation ÷ 12 */
export const straightLineMonthly = (annual: number) => round2(num(annual) / 12);

/**
 * Reducing Balance Depreciation = Opening Net Book Value × Depreciation Rate,
 * never taking the book value below the salvage value.
 */
export function reducingBalanceDepreciation(openingNbv: number, rate: number, salvage: number): number {
  const charge = num(openingNbv) * num(rate);
  const headroom = Math.max(0, num(openingNbv) - num(salvage));
  return round2(Math.max(0, Math.min(charge, headroom)));
}

/** Accumulated Depreciation = Previous Accumulated Depreciation + Current Period Depreciation */
export const accumulatedDepreciation = (previous: number, current: number) => round2(num(previous) + num(current));

/** Net Book Value = Original Cost − Accumulated Depreciation */
export const netBookValue = (cost: number, accumulated: number) => round2(num(cost) - num(accumulated));

/** Gain/Loss on Disposal = Disposal Proceeds − Net Book Value at Disposal (positive is a gain). */
export const disposalGainLoss = (proceeds: number, nbvAtDisposal: number) =>
  round2(num(proceeds) - num(nbvAtDisposal));

// ---------------------------------------------------------------------------
// E. DTF Inventory & Sales (quantities are entered by the user; never converted from meters)
// ---------------------------------------------------------------------------

/** Current DTF Quantity = Opening + Purchased − Production Usage − Direct DTF Sales, per size/type and batch */
export const dtfCurrentQty = (p: { opening: number; purchased: number; productionUsage: number; directSales: number }) =>
  num(p.opening) + num(p.purchased) - num(p.productionUsage) - num(p.directSales);

/** DTF Usage Cost = Quantity Used × Entered/Applicable Cost Per Piece */
export const dtfUsageCost = (qtyUsed: number, costPerPiece: number) => round2(num(qtyUsed) * num(costPerPiece));

/** DTF Sales Revenue = Quantity Sold × Selling Price Per Piece */
export const dtfSalesRevenue = (qtySold: number, sellingPrice: number) => round2(num(qtySold) * num(sellingPrice));

/** Direct DTF COGS = Quantity Sold × Applicable DTF Unit Cost */
export const dtfCogs = (qtySold: number, unitCost: number) => round2(num(qtySold) * num(unitCost));

/** DTF Profit = DTF Sales Revenue − DTF COGS */
export const dtfProfit = (revenue: number, cogs: number) => round2(num(revenue) - num(cogs));

// ---------------------------------------------------------------------------
// F. Cash & Accounts
// ---------------------------------------------------------------------------

/** Current Account Balance = Opening Balance + Total Money In − Total Money Out */
export const accountBalance = (opening: number, moneyIn: number, moneyOut: number) =>
  round2(num(opening) + num(moneyIn) - num(moneyOut));

export type AccountKind = "cash" | "bank" | "wallet" | "courier";

/**
 * Total Available Cash = Settled Cash + Bank + Wallet balances.
 * Courier accounts are excluded: COD still held by a courier is not available cash, and
 * COD only counts once it is settled into a cash, bank or wallet account by a transfer.
 */
export function availableCash(accounts: { kind: AccountKind; balance: number }[]): number {
  return round2(accounts.filter((a) => a.kind !== "courier").reduce((s, a) => s + num(a.balance), 0));
}

/** Source New Balance = Source − Amount; Destination New Balance = Destination + Amount. Total cash is unchanged. */
export function walletTransfer(source: number, destination: number, amount: number) {
  return {
    source: round2(num(source) - num(amount)),
    destination: round2(num(destination) + num(amount)),
  };
}

// ---------------------------------------------------------------------------
// G. Receivables & Payables
// ---------------------------------------------------------------------------

/** Loan Outstanding = Total Loan Principal Received − Principal Repaid. Interest is a separate expense. */
export const loanOutstanding = (principalReceived: number, principalRepaid: number) =>
  round2(num(principalReceived) - num(principalRepaid));

/** Supplier Payable = Credit Purchases/Expenses/Assets − Payments Made − Valid Adjustments */
export const supplierPayable = (creditPurchases: number, paid: number, adjustments = 0) =>
  round2(num(creditPurchases) - num(paid) - num(adjustments));

// ---------------------------------------------------------------------------
// H. Expenses & Business Profit
// ---------------------------------------------------------------------------

/**
 * All-Time Net Profit = Posted Revenue − COGS − Posted Expenses − Applicable Commission Expense − Other Costs.
 * `revenue` must already include DTF sales revenue; `cogs` must include DTF COGS.
 * Callers must not pass loan principal, owner drawings, commission withdrawals or settlements here.
 */
export const allTimeNetProfit = (p: {
  revenue: number;
  cogs: number;
  expenses: number;
  commissionExpense: number;
  otherCosts?: number;
}) => round2(num(p.revenue) - num(p.cogs) - num(p.expenses) - num(p.commissionExpense) - num(p.otherCosts));

// ---------------------------------------------------------------------------
// I. Commission Management
// ---------------------------------------------------------------------------

/** Profit-based: Commissionable Order Profit × Rate ÷ 100 */
export const commissionByProfit = (commissionableProfit: number, ratePct: number) =>
  round2((num(commissionableProfit) * num(ratePct)) / 100);

/** Sales-based: Commissionable Net Sales × Rate ÷ 100 */
export const commissionBySales = (commissionableNetSales: number, ratePct: number) =>
  round2((num(commissionableNetSales) * num(ratePct)) / 100);

/** Fixed: Number of Eligible Orders × Fixed Amount Per Order */
export const commissionFixed = (eligibleOrders: number, amountPerOrder: number) =>
  round2(num(eligibleOrders) * num(amountPerOrder));

/** Outstanding Commission = Total Earned − Total Withdrawn */
export const commissionOutstanding = (earned: number, withdrawn: number) => round2(num(earned) - num(withdrawn));

// ---------------------------------------------------------------------------
// J. Shareholders & Business Valuation
// ---------------------------------------------------------------------------

/** Total Assets = Cash/Bank/Wallet + Product Inventory + DTF Inventory + Supplies + Fixed Assets (NBV) + Receivables + Other */
export const totalAssets = (p: {
  cashBankWallet: number;
  productInventory: number;
  dtfInventory: number;
  supplies: number;
  fixedAssetsNbv: number;
  receivables: number;
  other?: number;
}) =>
  round2(
    num(p.cashBankWallet) +
      num(p.productInventory) +
      num(p.dtfInventory) +
      num(p.supplies) +
      num(p.fixedAssetsNbv) +
      num(p.receivables) +
      num(p.other),
  );

/** Total Liabilities = Supplier Payables + Outstanding Loans + Other Business Liabilities */
export const totalLiabilities = (p: { supplierPayables: number; loans: number; other?: number }) =>
  round2(num(p.supplierPayables) + num(p.loans) + num(p.other));

/** Business Valuation (Book Equity) = Total Assets − Total Liabilities. Cash is an asset and is never subtracted. */
export const businessValuation = (assets: number, liabilities: number) => round2(num(assets) - num(liabilities));

/** Price Per Share = Business Valuation ÷ Total Issued Shares. Null when no shares are configured. */
export function pricePerShare(valuation: number, totalIssuedShares: number): number | null {
  if (num(totalIssuedShares) <= 0) return null;
  return round2(num(valuation) / num(totalIssuedShares));
}

/** Ownership % = Individual Shares ÷ Total Issued Shares × 100 */
export function ownershipPct(shares: number, totalIssuedShares: number): number {
  if (num(totalIssuedShares) <= 0) return 0;
  return (num(shares) / num(totalIssuedShares)) * 100;
}

/** Shareholder Current Share Value = Shares Owned × Current Price Per Share */
export const shareValue = (shares: number, price: number | null) =>
  price === null ? 0 : round2(num(shares) * num(price));

/** Money received on a new share issue = Newly Issued Shares × Issue Price Per Share */
export const newShareIssueProceeds = (newShares: number, issuePrice: number) =>
  round2(num(newShares) * num(issuePrice));

// ---------------------------------------------------------------------------
// K. Opening balance reconciliation
// ---------------------------------------------------------------------------

/**
 * Total Assets = Total Liabilities + Opening Equity.
 * Returns the difference (0 when the opening position reconciles). Settings shows this, never posts it.
 */
export const openingDifference = (totalAssetsAmount: number, totalLiabilitiesAmount: number, openingEquity: number) =>
  round2(num(totalAssetsAmount) - (num(totalLiabilitiesAmount) + num(openingEquity)));

// ---------------------------------------------------------------------------
// L. Journal helpers
// ---------------------------------------------------------------------------

export interface JournalLine {
  accountCode: string;
  debit: number;
  credit: number;
}

/** Total Debit = Total Credit for a set of lines. */
export function isBalanced(lines: JournalLine[]): boolean {
  const dr = round2(lines.reduce((s, l) => s + num(l.debit), 0));
  const cr = round2(lines.reduce((s, l) => s + num(l.credit), 0));
  return dr === cr && dr > 0;
}

// ---------------------------------------------------------------------------
// D (cont.). One month's depreciation for one asset, never below salvage.
// ---------------------------------------------------------------------------

/**
 * Monthly depreciation charge for one asset.
 * Straight line: (Cost − Salvage) ÷ Life ÷ 12.
 * Reducing balance: the annual charge (Opening NBV × Rate) ÷ 12. The brief does not define the
 * period for reducing balance, so this monthly convention is an assumption and is flagged for the owner.
 * The charge is capped so accumulated depreciation never takes NBV below salvage.
 */
export function assetMonthlyCharge(a: {
  method: "straight_line" | "reducing_balance";
  cost: number;
  salvage: number;
  usefulLifeYears: number | null;
  rate: number | null;
  accumulated: number;
  /** Formula Chamber setting: how many equal monthly charges make up a year (default 12). */
  periodsPerYear?: number;
}): number {
  const nbv = round2(num(a.cost) - num(a.accumulated));
  const headroom = Math.max(0, round2(nbv - num(a.salvage)));
  const periods = num(a.periodsPerYear) > 0 ? num(a.periodsPerYear) : 12;
  const monthly =
    a.method === "straight_line"
      ? straightLineMonthly(straightLineAnnual(a.cost, a.salvage, a.usefulLifeYears ?? 0))
      : round2((nbv * num(a.rate)) / periods);
  return round2(Math.min(monthly, headroom));
}
