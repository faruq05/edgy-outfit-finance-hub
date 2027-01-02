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
  courier: number; heatPress: number; other: number; pct: number; method?: CommissionMethod; fixed?: number;
}
export type CommissionMethod = "net" | "gross" | "fixed";
export const COMMISSION_METHODS: { value: CommissionMethod; label: string }[] = [
  { value: "net", label: "Commission on Net Profit" }, { value: "gross", label: "Commission on Gross Profit" }, { value: "fixed", label: "Fixed Amount Commission" },
];
/** Percentage methods pay nothing on a loss. "net" is the rate applied to what is left after the commission itself. */
export function commissionFor(method: CommissionMethod, pct: number, fixed: number, gross: number) {
  if (method === "fixed") return r(fixed, 2);
  return r((Math.max(gross, 0) * pct) / (method === "net" ? 100 + pct : 100), 2);
}
export const commissionTerms = (method: string | null | undefined, pct: unknown, fixed: unknown) =>
  method === "fixed" ? `fixed ৳${Number(fixed ?? 0).toLocaleString("en-US")} per order` : `${Number(pct ?? 0)}% on ${method === "net" ? "net" : "gross"} profit`;
/** Income (product sales + delivery collected) minus every cost gives gross profit; net profit is what is left after commission. */
export function orderProfit(f: OrderFigures) {
  const income = r(f.productSales + f.delivery, 2);
  const cost = r(f.productCost + f.accessoryCost + f.dtfCost + f.courier + f.heatPress + f.other, 2);
  const gross = r(income - cost, 2);
  const commission = commissionFor(f.method ?? "gross", f.pct, f.fixed ?? 0, gross);
  return { income, cost, gross, commission, net: r(gross - commission, 2) };
}

/** Orders with heat press work, newest first, and their totals. Counts the same orders as the dashboard: confirmed and delivered. */
export interface HeatOrder { id: string; order_no: string; order_date: string; customer_name: string; status: string; is_sale: boolean; heat_press_amount: number | string }
export interface OrderLine { order_id: string; qty: number | string; module?: string | undefined }
export function heatPress<T extends HeatOrder>(orders: T[], lines: OrderLine[], f: { from?: string; to?: string; q?: string } = {}) {
  const pieces = new Map<string, number>(); for (const l of lines) if (l.module === "product") pieces.set(l.order_id, (pieces.get(l.order_id) ?? 0) + Number(l.qty));
  const q = (f.q ?? "").trim().toLowerCase();
  const rows = orders.filter((o) => o.is_sale && Number(o.heat_press_amount) > 0 && (!f.from || o.order_date >= f.from) && (!f.to || o.order_date <= f.to) && (!q || `${o.order_no} ${o.customer_name}`.toLowerCase().includes(q)))
    .map((o) => ({ ...o, pieces: pieces.get(o.id) ?? 0 })).sort((a, b) => b.order_date.localeCompare(a.order_date) || b.order_no.localeCompare(a.order_no));
  return { rows, total: r(rows.reduce((s, o) => s + Number(o.heat_press_amount), 0), 2), orders: rows.length, pieces: rows.reduce((s, o) => s + o.pieces, 0) };
}

/** Years offered on the dashboard: next year (so the new year can be opened early) back to three years ago. */
export const yearChoices = (now: number) => [1, 0, -1, -2, -3].map((i) => now + i);

export interface WalletOpening { id: string; opening_balance: number | string; created_at: string }
export interface WalletTxn { id: string; txn_no: string; wallet_id: string; txn_date: string; created_at: string; kind: string; direction: string; amount: number | string; note: string | null; reverses?: string | null }
/**
 * Wallet history, newest first, each row with its wallet's balance after it. Opening balances are the first rows.
 * Rows are ordered by date, then by when they were saved, so the newest row always shows the wallet's current balance.
 */
export function walletHistory(wallets: WalletOpening[], txns: WalletTxn[]): (WalletTxn & { balance: number })[] {
  const bal = new Map<string, number>(); const first = new Map<string, string>();
  const sorted = [...txns].sort((a, b) => a.txn_date.localeCompare(b.txn_date) || a.created_at.localeCompare(b.created_at) || a.txn_no.localeCompare(b.txn_no));
  for (const t of sorted) if (!first.has(t.wallet_id)) first.set(t.wallet_id, t.txn_date);
  const rows: (WalletTxn & { balance: number })[] = [];
  for (const w of wallets) {
    const v = Number(w.opening_balance); bal.set(w.id, v); if (!v) continue;
    const made = w.created_at.slice(0, 10); const f = first.get(w.id);
    rows.push({ id: `opening-${w.id}`, txn_no: "Opening", wallet_id: w.id, txn_date: f && f < made ? f : made, created_at: "", kind: "opening", direction: v < 0 ? "out" : "in", amount: Math.abs(v), note: "Money already there at the start", balance: v });
  }
  for (const t of sorted) { const b = r((bal.get(t.wallet_id) ?? 0) + (t.direction === "in" ? 1 : -1) * Number(t.amount), 2); bal.set(t.wallet_id, b); rows.push({ ...t, balance: b }); }
  // sort is stable and each wallet's rows are already in order, so balances stay consistent
  return rows.map((x, i) => ({ x, i })).sort((a, b) => a.x.txn_date.localeCompare(b.x.txn_date) || a.i - b.i).map((o) => o.x).reverse();
}

/**
 * Why a stock entry cannot be deleted right now, or "" when it can.
 * Deleting takes the entry's own quantity and value out again; saved orders keep the cost they were sold at.
 */
export function entryDeleteBlock(entry: { qty: number; total_cost: number }, item: { qty_on_hand: number; stock_value: number }, repaid = 0): string {
  if (repaid > 0) return "A later payment was made for this purchase. Delete that payment first, in Cash & Accounts.";
  const left = Number(item.qty_on_hand) - Number(entry.qty); const value = Number(item.stock_value) - Number(entry.total_cost);
  if (left < -0.0001) return `Some of these pieces were already used. Add the correct entry first with Add stock, then delete this one.`;
  if (value < -0.01 || (left < 0.0001 && value > 0.01)) return "The pieces left would no longer match their cost, because some were already used. Add the correct entry first with Add stock, then delete this one.";
  return "";
}
