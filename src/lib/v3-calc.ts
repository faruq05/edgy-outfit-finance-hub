// Small calculations shared by the V3 screens. The database repeats every one of these when it saves.
const r = (n: number, d: number) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;

export type CostBasis = "unit" | "total";
export interface CostEntry { qty: string; unit: string; total: string; basis: CostBasis }

/** The user types the cost per unit OR the total cost; the other one is worked out from the quantity. */
export function fillCost(e: CostEntry): CostEntry {
  const q = Number(e.qty);
  const typed = e.basis === "unit" ? e.unit : e.total;
  const other = typed === "" || !(q > 0) ? "" : String(e.basis === "unit" ? r(q * Number(typed), 2) : r(Number(typed) / q, 4));
  return e.basis === "unit" ? { ...e, total: other } : { ...e, unit: other };
}

/** Exact cost to save: the total that was typed, or the unit cost that was typed. Never the rounded one. */
export const costToSave = (e: CostEntry) => (e.basis === "total" ? { total_cost: Number(e.total) } : { unit_cost: Number(e.unit) });
export const entryTotal = (e: CostEntry) => (e.basis === "total" ? r(Number(e.total || 0), 2) : r(Number(e.qty || 0) * Number(e.unit || 0), 2));

export interface OrderFigures {
  productSales: number; delivery: number; productCost: number; accessoryCost: number; dtfCost: number;
  courier: number; heatPress: number; other: number; pct: number;
}
/** Income (product sales + delivery collected) minus every cost gives gross profit; commission is a share of a positive gross profit. */
export function orderProfit(f: OrderFigures) {
  const income = r(f.productSales + f.delivery, 2);
  const cost = r(f.productCost + f.accessoryCost + f.dtfCost + f.courier + f.heatPress + f.other, 2);
  const gross = r(income - cost, 2);
  const commission = r((Math.max(gross, 0) * f.pct) / 100, 2);
  return { income, cost, gross, commission, net: r(gross - commission, 2) };
}

/** Years offered on the dashboard: next year (so the new year can be opened early) back to three years ago. */
export const yearChoices = (now: number) => [1, 0, -1, -2, -3].map((i) => now + i);
