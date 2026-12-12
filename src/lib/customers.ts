// Customer directory built from order history. Customers exist only as names and phone numbers on orders.
import { orderCalcs, type FinanceData } from "./finance";

export interface CustomerRow {
  key: string;
  name: string;
  phone: string;
  address: string;
  orders: number;
  delivered: number;
  returnedCancelled: number;
  billed: number;
  profit: number;
  lastOrder: string;
  /** Every order of this customer in the list that was passed in. */
  orderIds: string[];
}

const norm = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
const digits = (v: string | null | undefined) => (v ?? "").replace(/\D+/g, "");

/** Orders with the same phone number (or, without one, the same name) belong to one customer. */
export function customerDirectory(d: Pick<FinanceData, "products" | "inventory" | "orders">): CustomerRow[] {
  const map = new Map<string, CustomerRow>();
  for (const { order: o, calc } of orderCalcs(d)) {
    const phone = digits(o.phone);
    const name = (o.customer_name ?? "").trim();
    if (!phone && !name) continue;
    const key = phone ? `p:${phone}` : `n:${norm(name)}`;
    const row = map.get(key) ?? { key, name, phone: o.phone?.trim() ?? "", address: "", orders: 0, delivered: 0, returnedCancelled: 0, billed: 0, profit: 0, lastOrder: "", orderIds: [] };
    row.orders += 1;
    row.orderIds.push(o.id);
    if (o.status === "Delivered") {
      row.delivered += 1;
      row.billed += calc.totalSale + Number(o.delivery_charge ?? 0);
    }
    if (o.status === "Returned" || o.status === "Cancelled") row.returnedCancelled += 1;
    row.profit += calc.profit;
    if (o.order_date >= row.lastOrder) {
      row.lastOrder = o.order_date;
      if (name) row.name = name;
      if (o.address?.trim()) row.address = o.address.trim();
      if (o.phone?.trim()) row.phone = o.phone.trim();
    }
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.billed - a.billed || a.name.localeCompare(b.name));
}
