import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PayablesBlock } from "./V2Panels";

// These tables and views are newer than the generated types file, so they are read through this narrow wrapper.
type Res = { data: unknown; error: { message: string } | null };
type Q = {
  from: (t: string) => { select: (c: string) => PromiseLike<Res> };
};
const db = supabase as unknown as Q;

async function read<T>(table: string): Promise<T[]> {
  const r = await db.from(table).select("*");
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as T[];
}

type Order = { id: string; order_date: string; status: string };
type Item = { order_id: string; product_name: string; qty: number; unit_price: number };
type Purchase = { product_name: string; pieces: number; amount: number };
type Dtf = { name: string; quantity: number; value: number };
type Supply = { item: string; quantity: number; value: number };
type Asset = {
  asset_code: string;
  name: string;
  original_cost: number;
  accumulated_depreciation: number;
  status: string;
  purchase_date: string;
};
type Total = {
  order_id: string;
  order_no: string;
  status: string;
  customer_total: number;
  total_paid: number;
  due: number;
  advance: number;
};

const today = () => new Date().toISOString().slice(0, 10);
const money = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inputClass = "h-9 rounded-md border border-input bg-background px-3 text-sm";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Table({
  head,
  rows,
  empty,
}: {
  head: string[];
  rows: (string | number)[][];
  empty: string;
}) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground">
            {head.map((h, i) => (
              <th key={h} className={"py-1 " + (i > 0 ? "text-right" : "")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((c, j) => (
                <td key={j} className={"py-1 " + (j > 0 ? "text-right" : "")}>
                  {typeof c === "number" ? money(c) : c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Read-only operational reports: sales, stock, DTF, supplies, assets and customer balances. */
export function OperationsReports() {
  const [from, setFrom] = useState("2027-01-01");
  const [to, setTo] = useState(today());

  const data = useQuery({
    queryKey: ["ops-report"],
    queryFn: async () => ({
      orders: await read<Order>("sales_orders"),
      items: await read<Item>("sales_order_items"),
      purchases: await read<Purchase>("inventory_purchases"),
      dtf: await read<Dtf>("dtf_stock"),
      supplies: await read<Supply>("supplies_stock"),
      assets: await read<Asset>("fixed_assets"),
      totals: await read<Total>("sales_order_totals"),
    }),
  });

  if (data.isError)
    return <p className="text-sm text-destructive">{(data.error as Error).message}</p>;
  const d = data.data;
  if (!d) return <p className="text-sm text-muted-foreground">Loading operational reports…</p>;

  const delivered = new Set(
    d.orders
      .filter((o) => o.status === "Delivered" && o.order_date >= from && o.order_date <= to)
      .map((o) => o.id),
  );
  const deliveredAll = new Set(d.orders.filter((o) => o.status === "Delivered").map((o) => o.id));

  // Sales in the period, by product.
  const salesMap = new Map<string, { qty: number; amount: number }>();
  for (const i of d.items) {
    if (!delivered.has(i.order_id)) continue;
    const s = salesMap.get(i.product_name) ?? { qty: 0, amount: 0 };
    s.qty += Number(i.qty);
    s.amount += Number(i.qty) * Number(i.unit_price);
    salesMap.set(i.product_name, s);
  }
  // Sales in the period, by sales channel (saved on each order).
  const channelOf = new Map(
    d.orders.map((o) => [o.id, (o as { channel?: string }).channel || "Not set"]),
  );
  const channelMap = new Map<string, { orders: Set<string>; amount: number }>();
  for (const i of d.items) {
    if (!delivered.has(i.order_id)) continue;
    const ch = channelOf.get(i.order_id) ?? "Not set";
    const c = channelMap.get(ch) ?? { orders: new Set<string>(), amount: 0 };
    c.orders.add(i.order_id);
    c.amount += Number(i.qty) * Number(i.unit_price);
    channelMap.set(ch, c);
  }
  const channelRows = [...channelMap.entries()]
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([name, c]) => [name, c.orders.size, c.amount] as (string | number)[]);
  const salesRows = [...salesMap.entries()].map(
    ([name, s]) => [name, s.qty, s.amount] as (string | number)[],
  );

  // Product stock: pieces bought minus pieces on delivered orders, valued at the average purchase cost.
  const stockMap = new Map<string, { bought: number; cost: number }>();
  for (const p of d.purchases) {
    const s = stockMap.get(p.product_name) ?? { bought: 0, cost: 0 };
    s.bought += Number(p.pieces);
    s.cost += Number(p.amount);
    stockMap.set(p.product_name, s);
  }
  const soldMap = new Map<string, number>();
  for (const i of d.items) {
    if (!deliveredAll.has(i.order_id)) continue;
    soldMap.set(i.product_name, (soldMap.get(i.product_name) ?? 0) + Number(i.qty));
  }
  const productRows = [...stockMap.entries()].map(([name, s]) => {
    const left = s.bought - (soldMap.get(name) ?? 0);
    const avg = s.bought > 0 ? s.cost / s.bought : 0;
    return [name, left, left * avg] as (string | number)[];
  });

  // Customer balances: what is still owed, and advances held.
  const owing = d.totals.filter(
    (t) => Number(t.due) > 0 && t.status !== "Cancelled" && t.status !== "Returned",
  );
  const owingRows = owing.map((t) => [t.order_no, Number(t.due)] as (string | number)[]);
  const advanceTotal = d.totals.reduce((s, t) => s + Number(t.advance), 0);
  const owedTotal = owing.reduce((s, t) => s + Number(t.due), 0);

  // Assets: cost less accumulated depreciation, active assets only.
  const active = d.assets.filter((a) => a.status === "active");
  const assetRows = active.map(
    (a) =>
      [
        a.name,
        Number(a.original_cost),
        Number(a.accumulated_depreciation),
        Number(a.original_cost) - Number(a.accumulated_depreciation),
      ] as (string | number)[],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          From
          <br />
          <input
            type="date"
            className={inputClass}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="text-sm">
          To
          <br />
          <input
            type="date"
            className={inputClass}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Sales use the period. Stock, DTF, supplies, assets and balances are as of today.
        </p>
      </div>

      <PayablesBlock />

      <div className="grid gap-6 lg:grid-cols-2">
        <Block title="Sales by product (delivered, in period)">
          <Table
            head={["Product", "Pieces", "Sales"]}
            rows={salesRows}
            empty="No delivered sales in this period."
          />
        </Block>

        <Block title="Sales by channel (delivered, in period)">
          <Table
            head={["Channel", "Orders", "Sales"]}
            rows={channelRows}
            empty="No delivered sales in this period."
          />
        </Block>

        <Block title="Product stock (pieces and value at average cost)">
          <Table
            head={["Product", "Pieces left", "Value"]}
            rows={productRows}
            empty="No product purchases yet."
          />
        </Block>

        <Block title="DTF stock">
          <Table
            head={["Size / type", "Pieces left", "Value"]}
            rows={d.dtf.map((r) => [r.name, Number(r.quantity), Number(r.value)])}
            empty="No DTF stock recorded."
          />
        </Block>

        <Block title="Supplies stock">
          <Table
            head={["Item", "Quantity", "Value"]}
            rows={d.supplies.map((r) => [r.item, Number(r.quantity), Number(r.value)])}
            empty="No supplies purchased yet."
          />
        </Block>

        <Block title="Fixed assets (active)">
          <Table
            head={["Asset", "Cost", "Depreciated", "Book value"]}
            rows={assetRows}
            empty="No active assets."
          />
        </Block>

        <Block title="Customers owing money">
          <Table head={["Order", "Due"]} rows={owingRows} empty="No customer balances due." />
          <div className="flex justify-between border-t pt-2 text-sm font-semibold">
            <span>Total receivable from orders</span>
            <span>{money(owedTotal)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span>Advances held from customers</span>
            <span>{money(advanceTotal)}</span>
          </div>
        </Block>
      </div>
    </div>
  );
}
