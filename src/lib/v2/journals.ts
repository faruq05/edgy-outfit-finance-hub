// Chart of accounts and journal builders for the V2 central ledger.
// Each business event maps to one balanced journal (see the Module Connection Map, section 12,
// and Developer Requirements, section L). The database (deploy/v2-ledger-setup.sql) seeds the same
// chart and re-checks every journal on posting; this file builds the lines.

import { isBalanced, round2, type JournalLine } from "./formulas";

export type AccountType =
  | "asset"
  | "contra_asset"
  | "liability"
  | "equity"
  | "contra_equity"
  | "revenue"
  | "contra_revenue"
  | "expense";

export interface ChartAccount {
  code: string;
  name: string;
  type: AccountType;
}

/** Keep in step with the seed rows in deploy/v2-ledger-setup.sql (a test checks this). */
export const CHART_OF_ACCOUNTS: ChartAccount[] = [
  { code: "1000", name: "Cash in Hand", type: "asset" },
  { code: "1010", name: "Bank", type: "asset" },
  { code: "1020", name: "bKash", type: "asset" },
  { code: "1030", name: "Nagad", type: "asset" },
  { code: "1040", name: "Rocket", type: "asset" },
  { code: "1050", name: "Courier Account", type: "asset" },
  { code: "1100", name: "Accounts Receivable", type: "asset" },
  { code: "1200", name: "Product Inventory", type: "asset" },
  { code: "1210", name: "DTF Inventory", type: "asset" },
  { code: "1220", name: "Supplies Inventory", type: "asset" },
  { code: "1230", name: "Production Cost (WIP)", type: "asset" },
  { code: "1300", name: "Fixed Assets at Cost", type: "asset" },
  { code: "1310", name: "Accumulated Depreciation", type: "contra_asset" },
  { code: "1400", name: "Other Assets", type: "asset" },
  { code: "2000", name: "Supplier Payable", type: "liability" },
  { code: "2010", name: "Asset Payable", type: "liability" },
  { code: "2100", name: "Loan Payable", type: "liability" },
  { code: "2200", name: "Commission Payable (External)", type: "liability" },
  { code: "2210", name: "Owner Commission Payable", type: "liability" },
  { code: "2300", name: "Customer Advance", type: "liability" },
  { code: "3000", name: "Share Capital", type: "equity" },
  { code: "3010", name: "Owner Capital", type: "equity" },
  { code: "3100", name: "Owner Drawings", type: "contra_equity" },
  { code: "3200", name: "Retained Earnings", type: "equity" },
  { code: "4000", name: "Sales Revenue", type: "revenue" },
  { code: "4010", name: "Delivery Income", type: "revenue" },
  { code: "4020", name: "DTF Sales Revenue", type: "revenue" },
  { code: "4100", name: "Gain on Asset Disposal", type: "revenue" },
  { code: "4900", name: "Sales Discount", type: "contra_revenue" },
  { code: "5000", name: "COGS - Products", type: "expense" },
  { code: "5010", name: "COGS - DTF", type: "expense" },
  { code: "5100", name: "Operating Expenses", type: "expense" },
  { code: "5110", name: "Direct Order Costs", type: "expense" },
  { code: "5200", name: "Commission Expense (External)", type: "expense" },
  { code: "5300", name: "Depreciation Expense", type: "expense" },
  { code: "5400", name: "Interest Expense", type: "expense" },
  { code: "5500", name: "Loss on Asset Disposal", type: "expense" },
];

export const ACCOUNT = {
  cash: "1000",
  bank: "1010",
  bkash: "1020",
  nagad: "1030",
  rocket: "1040",
  courier: "1050",
  receivable: "1100",
  productInventory: "1200",
  dtfInventory: "1210",
  suppliesInventory: "1220",
  productionWip: "1230",
  fixedAssets: "1300",
  accumulatedDepreciation: "1310",
  supplierPayable: "2000",
  assetPayable: "2010",
  loanPayable: "2100",
  commissionPayable: "2200",
  ownerCommissionPayable: "2210",
  customerAdvance: "2300",
  shareCapital: "3000",
  ownerCapital: "3010",
  ownerDrawings: "3100",
  salesRevenue: "4000",
  deliveryIncome: "4010",
  dtfRevenue: "4020",
  gainOnDisposal: "4100",
  salesDiscount: "4900",
  cogsProducts: "5000",
  cogsDtf: "5010",
  operatingExpense: "5100",
  directOrderCost: "5110",
  commissionExpense: "5200",
  depreciationExpense: "5300",
  interestExpense: "5400",
  lossOnDisposal: "5500",
} as const;

/** Accounts that hold money (their balances feed Cash & Accounts and Total Available Cash). */
export const MONEY_ACCOUNT_CODES: string[] = [
  ACCOUNT.cash,
  ACCOUNT.bank,
  ACCOUNT.bkash,
  ACCOUNT.nagad,
  ACCOUNT.rocket,
  ACCOUNT.courier,
];

const dr = (accountCode: string, amount: number): JournalLine => ({ accountCode, debit: round2(amount), credit: 0 });
const cr = (accountCode: string, amount: number): JournalLine => ({ accountCode, debit: 0, credit: round2(amount) });

/** Drops zero-amount lines and refuses anything that does not balance. */
function journal(lines: JournalLine[]): JournalLine[] {
  const kept = lines.filter((l) => l.debit > 0 || l.credit > 0);
  if (!isBalanced(kept)) throw new Error("Journal does not balance: total debit must equal total credit");
  return kept;
}

/**
 * Delivered order, with any part already paid.
 * Dr Cash/Wallet (paid); Dr Receivable (unpaid); Dr Sales Discount; Cr Sales Revenue (gross subtotal); Cr Delivery Income.
 * `paidAccount` is the money account the payment went into.
 */
export function deliveredOrderJournal(p: {
  productSubtotal: number;
  discount: number;
  deliveryCharge: number;
  paidNow: number;
  paidAccount: string;
}): JournalLine[] {
  const total = round2(p.productSubtotal - p.discount + p.deliveryCharge);
  const paid = round2(Math.min(Math.max(p.paidNow, 0), total));
  return journal([
    dr(p.paidAccount, paid),
    dr(ACCOUNT.receivable, round2(total - paid)),
    dr(ACCOUNT.salesDiscount, p.discount),
    cr(ACCOUNT.salesRevenue, p.productSubtotal),
    cr(ACCOUNT.deliveryIncome, p.deliveryCharge),
  ]);
}

/** Cost of goods sold on delivery: Dr COGS; Cr Inventory. */
export const cogsJournal = (amount: number, inventoryAccount: string = ACCOUNT.productInventory): JournalLine[] =>
  journal([dr(ACCOUNT.cogsProducts, amount), cr(inventoryAccount, amount)]);

/** Customer pays an existing due: Dr Cash/Wallet; Cr Receivable. Never revenue. */
export const customerPaymentJournal = (amount: number, paidAccount: string): JournalLine[] =>
  journal([dr(paidAccount, amount), cr(ACCOUNT.receivable, amount)]);

/** Overpayment on an order is held as customer credit: Dr Cash/Wallet; Cr Customer Advance. */
export const customerAdvanceJournal = (amount: number, paidAccount: string): JournalLine[] =>
  journal([dr(paidAccount, amount), cr(ACCOUNT.customerAdvance, amount)]);

/** Inventory purchase, paid now (paidAccount) or on credit (paidAccount = supplier payable). */
export const inventoryPurchaseJournal = (amount: number, creditOrPaidAccount: string, inventory: string = ACCOUNT.productInventory) =>
  journal([dr(inventory, amount), cr(creditOrPaidAccount, amount)]);

/** Supplies purchase: Dr Supplies Inventory; Cr Cash/Wallet or Supplier Payable. */
export const suppliesPurchaseJournal = (amount: number, creditOrPaidAccount: string) =>
  inventoryPurchaseJournal(amount, creditOrPaidAccount, ACCOUNT.suppliesInventory);

/** Supplies used on an order: Dr Direct Order Costs; Cr Supplies Inventory. Post once, never as an expense too. */
export const suppliesUsedJournal = (amount: number): JournalLine[] =>
  journal([dr(ACCOUNT.directOrderCost, amount), cr(ACCOUNT.suppliesInventory, amount)]);

/** Asset purchase is not an expense: Dr Fixed Assets at cost; Cr Cash/Wallet or Asset Payable. */
export const assetPurchaseJournal = (amount: number, creditOrPaidAccount: string): JournalLine[] =>
  journal([dr(ACCOUNT.fixedAssets, amount), cr(creditOrPaidAccount, amount)]);

/** Monthly depreciation: Dr Depreciation Expense; Cr Accumulated Depreciation. */
export const depreciationJournal = (amount: number): JournalLine[] =>
  journal([dr(ACCOUNT.depreciationExpense, amount), cr(ACCOUNT.accumulatedDepreciation, amount)]);

/** Expense paid now: Dr Expense; Cr Cash/Wallet. On credit, pass the payable account as the credit side. */
export const expenseJournal = (amount: number, creditOrPaidAccount: string, expenseAccount = ACCOUNT.operatingExpense) =>
  journal([dr(expenseAccount, amount), cr(creditOrPaidAccount, amount)]);

/** Loan received: Dr Cash/Wallet; Cr Loan Payable. Not income. */
export const loanReceivedJournal = (amount: number, receivedAccount: string): JournalLine[] =>
  journal([dr(receivedAccount, amount), cr(ACCOUNT.loanPayable, amount)]);

/** Loan principal repaid: Dr Loan Payable; Cr Cash/Wallet. Interest goes separately to Interest Expense. */
export const loanRepaymentJournal = (principal: number, interest: number, paidAccount: string): JournalLine[] =>
  journal([dr(ACCOUNT.loanPayable, principal), dr(ACCOUNT.interestExpense, interest), cr(paidAccount, principal + interest)]);

/** Wallet transfer: Dr Destination; Cr Source. Not income or expense. */
export const walletTransferJournal = (amount: number, sourceAccount: string, destinationAccount: string): JournalLine[] =>
  journal([dr(destinationAccount, amount), cr(sourceAccount, amount)]);

/** External commission earned on a delivered order: Dr Commission Expense; Cr Commission Payable. */
export const externalCommissionAccrualJournal = (amount: number): JournalLine[] =>
  journal([dr(ACCOUNT.commissionExpense, amount), cr(ACCOUNT.commissionPayable, amount)]);

/** External commission paid: Dr Commission Payable; Cr Cash/Wallet. No second expense. */
export const externalCommissionPaymentJournal = (amount: number, paidAccount: string): JournalLine[] =>
  journal([dr(ACCOUNT.commissionPayable, amount), cr(paidAccount, amount)]);

/** Owner commission paid out: Dr Owner Commission Payable (equity settlement); Cr Cash/Wallet. Not an expense. */
export const ownerCommissionPaymentJournal = (amount: number, paidAccount: string): JournalLine[] =>
  journal([dr(ACCOUNT.ownerCommissionPayable, amount), cr(paidAccount, amount)]);

/** Owner drawing: Dr Owner Drawings; Cr Cash/Wallet. Not an operating expense. */
export const ownerDrawingJournal = (amount: number, paidAccount: string): JournalLine[] =>
  journal([dr(ACCOUNT.ownerDrawings, amount), cr(paidAccount, amount)]);

/** Owner or shareholder capital received into the business: Dr Cash/Bank; Cr Owner Capital or Share Capital. */
export const capitalContributionJournal = (amount: number, receivedAccount: string, equityAccount = ACCOUNT.ownerCapital) =>
  journal([dr(receivedAccount, amount), cr(equityAccount, amount)]);

/** DTF used in a T-shirt production run: Dr Production Cost (WIP); Cr DTF Inventory. Once only. */
export const dtfUsageJournal = (cost: number): JournalLine[] =>
  journal([dr(ACCOUNT.productionWip, cost), cr(ACCOUNT.dtfInventory, cost)]);

/**
 * Direct DTF sale.
 * Dr Cash/Wallet or Receivable (sale value); Cr DTF Sales Revenue; Dr DTF COGS; Cr DTF Inventory.
 */
export const dtfDirectSaleJournal = (p: {
  revenue: number;
  cogs: number;
  paidAccount: string;
  paid?: boolean;
}): JournalLine[] =>
  journal([
    dr(p.paid === false ? ACCOUNT.receivable : p.paidAccount, p.revenue),
    cr(ACCOUNT.dtfRevenue, p.revenue),
    dr(ACCOUNT.cogsDtf, p.cogs),
    cr(ACCOUNT.dtfInventory, p.cogs),
  ]);

/**
 * Asset disposal. Remove cost and accumulated depreciation, receive proceeds, book the gain or loss.
 * `nbv` = cost − accumulated depreciation at disposal.
 */
export function assetDisposalJournal(p: {
  cost: number;
  accumulatedDepreciation: number;
  proceeds: number;
  proceedsAccount: string;
}): JournalLine[] {
  const nbv = round2(p.cost - p.accumulatedDepreciation);
  const gainOrLoss = round2(p.proceeds - nbv);
  const lines: JournalLine[] = [
    dr(ACCOUNT.accumulatedDepreciation, p.accumulatedDepreciation),
    dr(p.proceedsAccount, p.proceeds),
    cr(ACCOUNT.fixedAssets, p.cost),
  ];
  if (gainOrLoss > 0) lines.push(cr(ACCOUNT.gainOnDisposal, gainOrLoss));
  if (gainOrLoss < 0) lines.push(dr(ACCOUNT.lossOnDisposal, -gainOrLoss));
  return journal(lines);
}
