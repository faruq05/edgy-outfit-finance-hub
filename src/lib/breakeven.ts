// Product-wise break-even under the client's purchase-cost recovery model (Feature Stat §4.6–4.8).
// Figures are always rebuilt from the saved purchase and order records, so edits, deletions,
// returns and cancellations are reflected automatically.
//
// Note: this is NOT accounting profit. "Profit" here is sales revenue above the total purchase cost
// of the product; packaging, delivery, advertising and other costs are excluded.
import type { InventoryPurchase, Order, Product } from "./finance";

export type BreakEvenStatus = "Pending" | "Break-even Achieved" | "No purchases";

export interface ProductLedger {
  product: Product;
  purchaseQty: number;
  purchaseCost: number;
  /** Weighted-average purchase cost per piece; 0 when nothing has been purchased. */
  avgCost: number;
  soldQty: number;
  salesAmount: number;
  remainingStock: number;
  remainingStockCost: number;
  recovery: number;
  breakEvenRemaining: number;
  status: BreakEvenStatus;
  profit: number;
  /** More pieces sold than purchased: a purchase is probably missing. */
  oversold: boolean;
}

const n = (v: number | null | undefined) => Number(v ?? 0) || 0;
export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** How purchases and orders are matched to a product. Today that is the product name. */
export type ProductKey = (p: Product) => string;
const byName: ProductKey = (p) => p.name;

export function productLedger(
  d: { products: Product[]; inventory: InventoryPurchase[]; orders: Order[] },
  key: ProductKey = byName,
): ProductLedger[] {
  const purchases = new Map<string, { qty: number; cost: number }>();
  for (const r of d.inventory) {
    const t = purchases.get(r.product_name) ?? { qty: 0, cost: 0 };
    t.qty += n(r.pieces);
    t.cost += n(r.amount);
    purchases.set(r.product_name, t);
  }
  const sales = new Map<string, { qty: number; amount: number }>();
  // Only delivered orders are completed sales; pending, returned and cancelled orders never count.
  for (const o of d.orders) {
    if (o.status !== "Delivered") continue;
    const t = sales.get(o.product_name) ?? { qty: 0, amount: 0 };
    t.qty += n(o.qty);
    t.amount += n(o.qty) * n(o.unit_price);
    sales.set(o.product_name, t);
  }
  return d.products.map((product) => {
    const k = key(product);
    const p = purchases.get(k) ?? { qty: 0, cost: 0 };
    const s = sales.get(k) ?? { qty: 0, amount: 0 };
    const purchaseCost = round2(p.cost);
    const salesAmount = round2(s.amount);
    const avgCost = p.qty > 0 ? p.cost / p.qty : 0;
    const remainingStock = p.qty - s.qty;
    return {
      product,
      purchaseQty: p.qty,
      purchaseCost,
      avgCost: round2(avgCost),
      soldQty: s.qty,
      salesAmount,
      remainingStock,
      remainingStockCost: round2(Math.max(0, remainingStock) * avgCost),
      recovery: Math.min(salesAmount, purchaseCost),
      breakEvenRemaining: round2(Math.max(0, purchaseCost - salesAmount)),
      status:
        purchaseCost <= 0
          ? "No purchases"
          : salesAmount >= purchaseCost
            ? "Break-even Achieved"
            : "Pending",
      profit: round2(Math.max(0, salesAmount - purchaseCost)),
      oversold: remainingStock < 0,
    };
  });
}
