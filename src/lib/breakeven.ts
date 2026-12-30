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
  /** Price per piece used to estimate the pieces still to sell: average realised price, else the usual selling price. */
  unitPrice: number;
  /** Pieces still to sell at that price to recover the purchase cost; 0 once achieved, null when no price is known. */
  piecesToBreakEven: number | null;
}

const n = (v: number | null | undefined) => Number(v ?? 0) || 0;
export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/**
 * Records are matched to a product by `product_id` when they have one (SKU-linked records) and fall back
 * to the product name for older records. Similar names with different products never share figures.
 */
export function productLedger(d: {
  products: Product[];
  inventory: InventoryPurchase[];
  orders: Order[];
}): ProductLedger[] {
  const byName = new Map(d.products.map((p) => [p.name, p.id]));
  const owner = (productId: string | null | undefined, name: string) =>
    productId ?? byName.get(name) ?? `name:${name}`;
  const purchases = new Map<string, { qty: number; cost: number }>();
  for (const r of d.inventory) {
    const k = owner(r.product_id, r.product_name);
    const t = purchases.get(k) ?? { qty: 0, cost: 0 };
    t.qty += n(r.pieces);
    t.cost += n(r.amount);
    purchases.set(k, t);
  }
  const sales = new Map<string, { qty: number; amount: number }>();
  // Only delivered orders are completed sales; pending, returned and cancelled orders never count.
  for (const o of d.orders) {
    if (o.status !== "Delivered") continue;
    const k = owner(o.product_id, o.product_name);
    const t = sales.get(k) ?? { qty: 0, amount: 0 };
    t.qty += n(o.qty);
    t.amount += n(o.qty) * n(o.unit_price);
    sales.set(k, t);
  }
  return d.products.map((product) => {
    const k = product.id;
    const p = purchases.get(k) ?? { qty: 0, cost: 0 };
    const s = sales.get(k) ?? { qty: 0, amount: 0 };
    const purchaseCost = round2(p.cost);
    const salesAmount = round2(s.amount);
    const avgCost = p.qty > 0 ? p.cost / p.qty : 0;
    const remainingStock = p.qty - s.qty;
    const unitPrice = s.qty > 0 ? s.amount / s.qty : n(product.usual_price);
    const gap = Math.max(0, purchaseCost - salesAmount);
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
      unitPrice: round2(unitPrice),
      piecesToBreakEven: purchaseCost <= 0 ? null : gap === 0 ? 0 : unitPrice > 0 ? Math.ceil(gap / unitPrice) : null,
    };
  });
}

/**
 * Checks whether saving a delivered order would sell more pieces than were purchased.
 * Only products that already have recorded purchases are checked, because older stock bought before
 * this system (opening inventory) has no piece count to compare against.
 */
export function stockProblem(
  d: { products: Product[]; inventory: InventoryPurchase[]; orders: Order[] },
  next: {
    id?: string | undefined;
    product_name: string;
    product_id?: string | null | undefined;
    qty: number;
    status: string;
  },
): string | null {
  if (next.status !== "Delivered") return null;
  const ledger = productLedger({ ...d, orders: d.orders.filter((o) => o.id !== next.id) }).find(
    (l) =>
      next.product_id ? l.product.id === next.product_id : l.product.name === next.product_name,
  );
  if (!ledger || ledger.purchaseQty <= 0) return null;
  if (n(next.qty) <= ledger.remainingStock) return null;
  return `Not enough stock for ${ledger.product.name}: ${Math.max(0, ledger.remainingStock)} in stock, ${n(next.qty)} requested. Record the purchase first.`;
}

/** Pieces left at or below which a product is flagged on the dashboard. */
export const LOW_STOCK_LIMIT = 3;

/** Products that have recorded purchases and are running out (or have run out). Lowest stock first. */
export function lowStockProducts(ledger: ProductLedger[], limit = LOW_STOCK_LIMIT): ProductLedger[] {
  // A product's own low stock level wins over the default; inactive products are never flagged.
  const levelOf = (l: ProductLedger) => {
    const own = (l.product as { low_stock_level?: number | null }).low_stock_level;
    return own === null || own === undefined ? limit : Number(own);
  };
  return ledger
    .filter((l) => (l.product as { is_active?: boolean }).is_active !== false)
    .filter((l) => l.purchaseQty > 0 && l.remainingStock <= levelOf(l))
    .sort((a, b) => a.remainingStock - b.remainingStock);
}

/**
 * Checks an edited inventory purchase: lowering its pieces (or moving it to another product) must not
 * leave that product with more pieces sold than purchased.
 */
export function purchaseEditProblem(
  d: { products: Product[]; inventory: InventoryPurchase[]; orders: Order[] },
  edit: { id: string | undefined; product_name: string; product_id?: string | null | undefined; pieces: number },
): string | null {
  if (!edit.id) return null;
  const before = d.inventory.find((r) => r.id === edit.id);
  if (!before) return null;
  // Only the product the purchase used to belong to can lose stock.
  const after = productLedger({ ...d, inventory: d.inventory.map((r) => (r.id === edit.id ? { ...r, product_name: edit.product_name, product_id: edit.product_id ?? null, pieces: edit.pieces } : r)) });
  const was = productLedger(d);
  const oldOwner = before.product_id ?? d.products.find((p) => p.name === before.product_name)?.id;
  const l = after.find((x) => x.product.id === oldOwner);
  const w = was.find((x) => x.product.id === oldOwner);
  if (!l || !w || l.remainingStock >= 0 || l.remainingStock >= w.remainingStock) return null;
  return `This change would leave ${l.product.name} with ${l.remainingStock} in stock, because more pieces are already sold than would be purchased. Fix the orders first, or keep at least ${w.soldQty} pieces.`;
}
