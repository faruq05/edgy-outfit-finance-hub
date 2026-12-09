// Central business valuation: every screen, report and saved snapshot uses this one calculation.
import { summary, type FinanceData } from "./finance";

/** The only approved method today. Add further methods here (e.g. earnings-based) without touching callers. */
export const VALUATION_METHODS = {
  asset_based: "Asset-based net valuation estimate",
} as const;
export type ValuationMethod = keyof typeof VALUATION_METHODS;

export type ValuationGroup = "Current assets" | "Fixed and other assets" | "Liabilities";

export const MANUAL_CATEGORIES: Record<"asset" | "liability", string[]> = {
  asset: ["Other current assets", "Furniture", "Computers and equipment", "Machinery", "Other business assets", "Revaluation adjustment"],
  liability: ["Supplier payables", "Business loans", "Outstanding expenses", "Other liabilities"],
};
export const VALUATION_BASES = ["Book value", "Approved current valuation"];

export interface ValuationLine {
  group: ValuationGroup;
  category: string;
  label: string;
  amount: number;
  source: "Automatic" | "Manual";
  basis: string;
}

export interface Valuation {
  method: ValuationMethod;
  lines: ValuationLine[];
  totalAssets: number;
  totalLiabilities: number;
  net: number;
}

export function netValuation(totalAssets: number, totalLiabilities: number) {
  return totalAssets - totalLiabilities;
}

export function businessValuation(d: FinanceData, today = new Date()): Valuation {
  const s = summary(d, today);
  const lines: ValuationLine[] = [];
  for (const w of s.wallets)
    lines.push({ group: "Current assets", category: "Cash in hand and bank", label: w.wallet.name, amount: w.balance, source: "Automatic", basis: "Wallet balance" });
  // Receivables fall automatically when a due is settled or an order is marked paid, so nothing is counted twice.
  lines.push({ group: "Current assets", category: "Accounts receivable", label: "Open dues and unpaid delivered orders", amount: s.receivable, source: "Automatic", basis: "Outstanding balance" });
  lines.push({ group: "Current assets", category: "Inventory / stock", label: "Unsold stock", amount: s.inventoryValue, source: "Automatic", basis: "Purchase cost of unsold pieces" });
  lines.push({ group: "Fixed and other assets", category: "Accessories", label: "Accessories and packaging stock", amount: s.accessoriesValue, source: "Automatic", basis: "Purchase cost less packaging used" });
  lines.push({ group: "Fixed and other assets", category: "Business assets", label: "Recorded asset purchases", amount: s.assetsValue, source: "Automatic", basis: "Purchase cost" });
  lines.push({ group: "Liabilities", category: "Payables", label: "Open payable dues", amount: s.payable, source: "Automatic", basis: "Outstanding balance" });
  for (const i of s.manualItems)
    lines.push({
      group: i.kind === "liability" ? "Liabilities" : i.category === "Other current assets" ? "Current assets" : "Fixed and other assets",
      category: i.category,
      label: i.description,
      amount: Number(i.amount) || 0,
      source: "Manual",
      basis: i.valuation_basis,
    });
  const totalLiabilities = lines.filter((l) => l.group === "Liabilities").reduce((a, l) => a + l.amount, 0);
  const totalAssets = lines.filter((l) => l.group !== "Liabilities").reduce((a, l) => a + l.amount, 0);
  return { method: "asset_based", lines, totalAssets, totalLiabilities, net: netValuation(totalAssets, totalLiabilities) };
}
