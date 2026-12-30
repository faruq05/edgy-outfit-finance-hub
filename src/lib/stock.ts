// Stock per product from the actual records: every inventory row (purchase, opening stock, adjustment)
// minus pieces on Delivered orders. Pending and cancelled orders never reduce stock.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface StockInventoryRow {
  product_name: string;
  pieces: number;
  amount: number;
}
export interface StockSoldRow {
  product_name: string;
  qty: number;
}
export interface ProductStock {
  name: string;
  bought: number;
  boughtCost: number;
  sold: number;
  stock: number;
  avgCost: number;
  value: number;
}

const num = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Weighted average cost = total cost / total pieces; value = stock x average cost. */
export function productStock(
  inventory: StockInventoryRow[],
  sold: StockSoldRow[],
): Map<string, ProductStock> {
  const out = new Map<string, ProductStock>();
  const row = (name: string): ProductStock => {
    let r = out.get(name);
    if (!r) {
      r = { name, bought: 0, boughtCost: 0, sold: 0, stock: 0, avgCost: 0, value: 0 };
      out.set(name, r);
    }
    return r;
  };
  for (const i of inventory) {
    const r = row(i.product_name);
    r.bought += num(i.pieces);
    r.boughtCost += num(i.amount);
  }
  for (const s of sold) row(s.product_name).sold += num(s.qty);
  for (const r of out.values()) {
    r.stock = r.bought - r.sold;
    r.avgCost = r.bought > 0 ? r2(r.boughtCost / r.bought) : 0;
    r.value = r2(Math.max(r.stock, 0) * r.avgCost);
  }
  return out;
}

async function read<T>(table: string, cols: string): Promise<T[]> {
  const r = await supabase.from(table as never).select(cols as never);
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as unknown as T[];
}

/** Current stock of every product, from the database (delivered V2 orders plus older delivered orders). */
export function useProductStock() {
  return useQuery({
    queryKey: ["table", "__product_stock"],
    queryFn: async () => {
      const [inv, orders, items, legacy] = await Promise.all([
        read<StockInventoryRow>("inventory_purchases", "product_name, pieces, amount"),
        read<{ id: string; order_no: string; status: string }>(
          "sales_orders",
          "id, order_no, status",
        ),
        read<{ order_id: string; product_name: string; qty: number }>(
          "sales_order_items",
          "order_id, product_name, qty",
        ),
        read<{ order_no: string; status: string; product_name: string; qty: number }>(
          "orders",
          "order_no, status, product_name, qty",
        ),
      ]);
      const delivered = new Set(orders.filter((o) => o.status === "Delivered").map((o) => o.id));
      const known = new Set(orders.map((o) => o.order_no));
      const sold: StockSoldRow[] = [
        ...items.filter((i) => delivered.has(i.order_id)),
        ...legacy.filter((o) => !known.has(o.order_no) && o.status === "Delivered"),
      ];
      return productStock(inv, sold);
    },
  });
}

export interface SupplyStock {
  item: string;
  quantity: number;
  value: number;
}
/** Accessories and supplies stock (bought minus used on Delivered orders), from the database view. */
export function useSupplyStock() {
  return useQuery({
    queryKey: ["table", "__supply_stock"],
    queryFn: async () => {
      const rows = await read<SupplyStock>("supplies_stock", "item, quantity, value");
      return rows.map((r) => ({ item: r.item, quantity: num(r.quantity), value: num(r.value) }));
    },
  });
}

/** Default low stock level from Settings; 5 until the setting exists. */
export function useDefaultLowStock(): number {
  const q = useQuery({
    queryKey: ["table", "__default_low_stock"],
    queryFn: async () => {
      const { data } = await supabase.from("business_settings").select("*").limit(1);
      const v = Number((data?.[0] as Record<string, unknown> | undefined)?.["default_low_stock"]);
      return Number.isFinite(v) && v >= 0 ? v : 5;
    },
  });
  return q.data ?? 5;
}
