import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useTable } from "@/lib/data";
import { useAuthRole } from "./formula-role";
import { WarningPills } from "./WarningPill";

// The order tables are newer than the generated types file, so they are reached through this narrow wrapper.
type Res = { data: unknown; error: { message: string } | null };
type Loose = {
  from: (table: string) => {
    select: (
      cols: string,
    ) => PromiseLike<Res> & { order: (col: string, o: { ascending: boolean }) => PromiseLike<Res> };
    insert: (
      rows: object | object[],
    ) => PromiseLike<Res> & { select: (cols: string) => PromiseLike<Res> };
    update: (row: object) => { eq: (col: string, val: string) => PromiseLike<Res> };
    delete: () => { eq: (col: string, val: string) => PromiseLike<Res> };
  };
  rpc: (name: string, args: object) => PromiseLike<Res>;
};
const db = supabase as unknown as Loose;

type Order = {
  id: string;
  order_no: string;
  order_date: string;
  channel: string;
  customer_name: string | null;
  phone: string | null;
  address: string | null;
  status: string;
  discount: number;
  delivery_charge: number;
  courier_cost: number;
  design_cost: number;
  boosting_cost: number;
  other_cost: number;
  cost_wallet: string | null;
  note: string | null;
};
type Item = {
  id: string;
  product_name: string;
  qty: number;
  unit_price: number;
  cost_per_piece: number | null;
};
type Pack = { id: string; item: string; qty: number; unit_cost: number | null };
type Payment = {
  id: string;
  paid_on: string;
  amount: number;
  account_code: string;
  note: string | null;
  voided: boolean;
  recorded_while_delivered: boolean;
};
type Totals = {
  order_id: string;
  status: string;
  product_subtotal: number;
  customer_total: number;
  total_paid: number;
  due: number;
  advance: number;
};
type Stock = { item: string; quantity: number };

const STATUSES = [
  "Pending",
  "Confirmed",
  "Processing",
  "Shipped",
  "Delivered",
  "Returned",
  "Cancelled",
] as const;
const PAY_ACCOUNTS: { code: string; label: string }[] = [
  { code: "1000", label: "Cash in Hand" },
  { code: "1010", label: "Bank" },
  { code: "1020", label: "bKash" },
  { code: "1030", label: "Nagad" },
  { code: "1040", label: "Rocket" },
];
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

/** Sales channels offered on the order form. "Other" lets the user type any name. */
export const SALES_CHANNELS = [
  "Facebook",
  "Instagram",
  "Website",
  "WhatsApp",
  "Direct Person",
] as const;
const NOT_SET = "Not set";
const OTHER = "Other";

function channelChoiceOf(saved: string | undefined): { choice: string; other: string } {
  if (!saved || saved === NOT_SET) return { choice: NOT_SET, other: "" };
  if ((SALES_CHANNELS as readonly string[]).includes(saved)) return { choice: saved, other: "" };
  return { choice: OTHER, other: saved };
}
const today = () => new Date().toISOString().slice(0, 10);
const money = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v: string) => (v === "" ? 0 : Number(v));

async function selectAll<T>(table: string, order?: string): Promise<T[]> {
  const q = db.from(table).select("*");
  const res = order ? await q.order(order, { ascending: false }) : await q;
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T[];
}

function useOrders() {
  return useQuery({
    queryKey: ["table", "__sales_orders"],
    queryFn: async () => ({
      orders: await selectAll<Order>("sales_orders", "order_date"),
      totals: await selectAll<Totals>("sales_order_totals"),
    }),
  });
}

function useStock() {
  return useQuery({
    queryKey: ["table", "__supplies_stock"],
    queryFn: () => selectAll<Stock>("supplies_stock"),
  });
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function SalesOrdersPage() {
  const data = useOrders();
  const { isAdmin } = useAuthRole();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<string>("All");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["table"] });

  const totalsById = useMemo(() => {
    const m = new Map<string, Totals>();
    for (const t of data.data?.totals ?? []) m.set(t.order_id, t);
    return m;
  }, [data.data]);
  const rows = (data.data?.orders ?? []).filter((o) => filter === "All" || o.status === filter);
  const open = (data.data?.orders ?? []).find((o) => o.id === openId) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <WarningPills kinds={["customerPayment", "deleting"]} />
      </div>

      <Block title="Orders">
        <div className="flex flex-wrap items-center gap-2">
          <select
            className={selectClass + " max-w-xs"}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="All">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <Button onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-4 w-4" /> New order
          </Button>
        </div>
        {data.isError ? (
          <p className="text-sm text-destructive">{(data.error as Error).message}</p>
        ) : null}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1">Order</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Status</th>
                <th className="text-right">Total</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Due</th>
                <th className="text-right">Advance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const t = totalsById.get(o.id);
                return (
                  <tr
                    key={o.id}
                    className="border-t hover:bg-muted/40 cursor-pointer"
                    onClick={() => setOpenId(o.id)}
                  >
                    <td className="py-1 font-medium">{o.order_no}</td>
                    <td>{o.order_date}</td>
                    <td>{o.customer_name ?? "—"}</td>
                    <td>{o.status}</td>
                    <td className="text-right">{money(t?.customer_total ?? 0)}</td>
                    <td className="text-right">{money(t?.total_paid ?? 0)}</td>
                    <td className="text-right">{money(t?.due ?? 0)}</td>
                    <td className="text-right">{money(t?.advance ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length ? (
            <p className="py-4 text-sm text-muted-foreground">No orders yet.</p>
          ) : null}
        </div>
      </Block>

      <LegacyOrders />

      {creating ? (
        <OrderEditor
          key="new"
          order={null}
          isAdmin={isAdmin}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            refresh();
          }}
        />
      ) : null}
      {open ? (
        <OrderDetail
          key={open.id}
          order={open}
          total={totalsById.get(open.id) ?? null}
          isAdmin={isAdmin}
          onClose={() => setOpenId(null)}
          onChanged={refresh}
        />
      ) : null}
    </div>
  );
}

/** Orders entered before the upgrade. Kept for reference; they are no longer posted to the ledger. */
function LegacyOrders() {
  const legacy = useTable("orders");
  const rows = legacy.data ?? [];
  if (!rows.length) return null;
  return (
    <details className="rounded-lg border bg-card p-4">
      <summary className="cursor-pointer text-sm font-medium">
        Orders before the upgrade ({rows.length}, read only)
      </summary>
      <div className="overflow-x-auto mt-3">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1">Order</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Product</th>
              <th>Qty</th>
              <th>Status</th>
              <th className="text-right">Sale</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="py-1">{r.order_no}</td>
                <td>{r.order_date}</td>
                <td>{r.customer_name ?? "—"}</td>
                <td>{r.product_name}</td>
                <td>{r.qty}</td>
                <td>{r.status}</td>
                <td className="text-right">
                  {money(Number(r.qty) * Number(r.unit_price) + Number(r.delivery_charge))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

type Line = { key: string; id?: string; product_name: string; qty: string; unit_price: string };
type PackLine = { key: string; id?: string; item: string; qty: string };

function OrderEditor({
  order,
  isAdmin,
  onClose,
  onSaved,
}: {
  order: Order | null;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const products = useTable("products");
  const wallets = useTable("wallets");
  const stock = useStock();
  const [saving, setSaving] = useState(false);
  const [head, setHead] = useState({
    order_no: order?.order_no ?? "",
    order_date: order?.order_date ?? today(),
    customer_name: order?.customer_name ?? "",
    phone: order?.phone ?? "",
    address: order?.address ?? "",
    status: order?.status ?? "Pending",
    discount: String(order?.discount ?? 0),
    delivery_charge: String(order?.delivery_charge ?? 0),
    courier_cost: String(order?.courier_cost ?? 0),
    design_cost: String(order?.design_cost ?? 0),
    boosting_cost: String(order?.boosting_cost ?? 0),
    other_cost: String(order?.other_cost ?? 0),
    cost_wallet: order?.cost_wallet ?? "",
    note: order?.note ?? "",
  });
  const savedChannel = channelChoiceOf(order ? order.channel : "Website");
  const [channelChoice, setChannelChoice] = useState(savedChannel.choice);
  const [channelOther, setChannelOther] = useState(savedChannel.other);
  // A new order starts with one product line ready to fill in.
  const [items, setItems] = useState<Line[]>(() =>
    order ? [] : [{ key: crypto.randomUUID(), product_name: "", qty: "1", unit_price: "0" }],
  );
  const [packs, setPacks] = useState<PackLine[]>([]);
  const [loaded, setLoaded] = useState(!order);

  // Existing lines are loaded once when editing.
  useQuery({
    queryKey: ["table", "__sales_lines", order?.id ?? "new"],
    enabled: !!order && !loaded,
    queryFn: async () => {
      const its = await selectAll<Item>("sales_order_items");
      const pk = await selectAll<Pack>("sales_order_packaging");
      const mine = its.filter((i) => (i as Item & { order_id?: string }).order_id === order?.id);
      setItems(
        mine.map((i) => ({
          key: i.id,
          id: i.id,
          product_name: i.product_name,
          qty: String(i.qty),
          unit_price: String(i.unit_price),
        })),
      );
      setPacks(
        pk
          .filter((p) => (p as Pack & { order_id?: string }).order_id === order?.id)
          .map((p) => ({ key: p.id, id: p.id, item: p.item, qty: String(p.qty) })),
      );
      setLoaded(true);
      return true;
    },
  });

  const subtotal = items.reduce((s, l) => s + num(l.qty) * num(l.unit_price), 0);
  const total = subtotal - num(head.discount) + num(head.delivery_charge);
  const set = (k: keyof typeof head, v: string) => setHead((h) => ({ ...h, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (channelChoice === OTHER && !channelOther.trim()) {
      toast.error("Type the sales channel name, or pick one from the list.");
      return;
    }
    if (!items.length) {
      toast.error("Add at least one product to the order.");
      return;
    }
    if (items.some((l) => !l.product_name.trim() || num(l.qty) <= 0)) {
      toast.error("Each product needs a name and a quantity above zero.");
      return;
    }
    setSaving(true);
    try {
      const header = {
        order_no: head.order_no.trim() || `SO-${Date.now().toString().slice(-8)}`,
        order_date: head.order_date,
        customer_name: head.customer_name || null,
        phone: head.phone || null,
        address: head.address || null,
        channel: channelChoice === OTHER ? channelOther.trim() : channelChoice,
        status: head.status,
        discount: num(head.discount),
        delivery_charge: num(head.delivery_charge),
        courier_cost: num(head.courier_cost),
        design_cost: num(head.design_cost),
        boosting_cost: num(head.boosting_cost),
        other_cost: num(head.other_cost),
        cost_wallet: head.cost_wallet || null,
        note: head.note || null,
      };
      const itemRows = items.map((l) => ({
        product_name: l.product_name.trim(),
        qty: Math.round(num(l.qty)),
        unit_price: num(l.unit_price),
      }));
      const packRows = packs
        .filter((p) => p.item && num(p.qty) > 0)
        .map((p) => ({ item: p.item, qty: num(p.qty) }));

      let orderId = order?.id ?? null;
      if (!orderId) {
        const res = await db.from("sales_orders").insert(header).select("id");
        if (res.error) throw new Error(res.error.message);
        orderId = ((res.data as { id: string }[]) ?? [])[0]?.id ?? null;
        if (!orderId) throw new Error("The order could not be created.");
        const ins = await db
          .from("sales_order_items")
          .insert(itemRows.map((r) => ({ ...r, order_id: orderId })));
        if (ins.error) throw new Error(ins.error.message);
        if (packRows.length) {
          const pins = await db
            .from("sales_order_packaging")
            .insert(packRows.map((r) => ({ ...r, order_id: orderId })));
          if (pins.error) throw new Error(pins.error.message);
        }
      } else {
        const up = await db.from("sales_orders").update(header).eq("id", orderId);
        if (up.error) throw new Error(up.error.message);
        await syncChildren("sales_order_items", orderId, items, (l) => ({
          product_name: l.product_name.trim(),
          qty: Math.round(num(l.qty)),
          unit_price: num(l.unit_price),
        }));
        await syncChildren(
          "sales_order_packaging",
          orderId,
          packs.filter((p) => p.item && num(p.qty) > 0),
          (p) => ({
            item: p.item,
            qty: num(p.qty),
          }),
        );
      }
      toast.success("Order saved.");
      onSaved();
    } catch (err) {
      toast.error(`Order not saved: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  // Updates existing rows, adds new ones and removes ones the person deleted. Cost snapshots are never written here.
  async function syncChildren<T extends { id?: string | undefined; key: string }>(
    table: string,
    orderId: string,
    lines: T[],
    toRow: (l: T) => object,
  ) {
    const existing = (await selectAll<{ id: string; order_id: string }>(table)).filter(
      (r) => r.order_id === orderId,
    );
    const keep = new Set(lines.map((l) => l.id).filter(Boolean) as string[]);
    for (const r of existing) {
      if (!keep.has(r.id)) {
        const del = await db.from(table).delete().eq("id", r.id);
        if (del.error) throw new Error(del.error.message);
      }
    }
    for (const l of lines) {
      if (l.id) {
        const up = await db.from(table).update(toRow(l)).eq("id", l.id);
        if (up.error) throw new Error(up.error.message);
      } else {
        const ins = await db.from(table).insert({ ...toRow(l), order_id: orderId });
        if (ins.error) throw new Error(ins.error.message);
      }
    }
  }

  const productNames = (products.data ?? []).map((p) => p.name);
  const priceFor = (name: string) => products.data?.find((p) => p.name === name)?.usual_price;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{order ? `Edit order ${order.order_no}` : "New order"}</DialogTitle>
          <DialogDescription>
            A delivered order posts the sale, cost of goods and packaging. Payments are recorded
            separately.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <Input
              placeholder="Order no. (blank = automatic)"
              value={head.order_no}
              onChange={(e) => set("order_no", e.target.value)}
            />
            <Input
              type="date"
              value={head.order_date}
              aria-label="Order date"
              onChange={(e) => set("order_date", e.target.value)}
              required
            />
            <Input
              placeholder="Customer name"
              value={head.customer_name}
              onChange={(e) => set("customer_name", e.target.value)}
            />
            <Input
              placeholder="Phone"
              value={head.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
            <select
              className={selectClass}
              value={head.status}
              onChange={(e) => set("status", e.target.value)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              className={selectClass}
              value={channelChoice}
              onChange={(e) => setChannelChoice(e.target.value)}
              aria-label="Sales channel"
            >
              {SALES_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value={OTHER}>Other (type name)</option>
              <option value={NOT_SET}>Not set</option>
            </select>
            {channelChoice === OTHER ? (
              <Input
                placeholder="Channel name"
                value={channelOther}
                onChange={(e) => setChannelOther(e.target.value)}
                aria-label="Other sales channel name"
              />
            ) : null}
            <Input
              type="number"
              min={0}
              placeholder="Discount (BDT)"
              value={head.discount}
              onChange={(e) => set("discount", e.target.value)}
            />
            <Input
              type="number"
              min={0}
              placeholder="Delivery charge (BDT)"
              value={head.delivery_charge}
              onChange={(e) => set("delivery_charge", e.target.value)}
            />
          </div>
          <Textarea
            placeholder="Address"
            value={head.address}
            onChange={(e) => set("address", e.target.value)}
            rows={2}
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Products</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setItems([
                    ...items,
                    { key: crypto.randomUUID(), product_name: "", qty: "1", unit_price: "0" },
                  ])
                }
              >
                <Plus className="mr-1 h-4 w-4" /> Add product
              </Button>
            </div>
            <datalist id="order-products">
              {productNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            {items.map((l) => (
              <div key={l.key} className="grid gap-2 md:grid-cols-12 items-center">
                <Input
                  className="md:col-span-5"
                  list="order-products"
                  placeholder="Product"
                  value={l.product_name}
                  onChange={(e) => {
                    const name = e.target.value;
                    const price = priceFor(name);
                    setItems(
                      items.map((x) =>
                        x.key === l.key
                          ? {
                              ...x,
                              product_name: name,
                              ...(price && num(x.unit_price) === 0
                                ? { unit_price: String(price) }
                                : {}),
                            }
                          : x,
                      ),
                    );
                  }}
                />
                <Input
                  className="md:col-span-2"
                  type="number"
                  min={1}
                  placeholder="Qty"
                  value={l.qty}
                  onChange={(e) =>
                    setItems(
                      items.map((x) => (x.key === l.key ? { ...x, qty: e.target.value } : x)),
                    )
                  }
                />
                <Input
                  className="md:col-span-3"
                  type="number"
                  min={0}
                  placeholder="Price per piece"
                  value={l.unit_price}
                  onChange={(e) =>
                    setItems(
                      items.map((x) =>
                        x.key === l.key ? { ...x, unit_price: e.target.value } : x,
                      ),
                    )
                  }
                />
                <div className="md:col-span-1 text-right text-sm">
                  {money(num(l.qty) * num(l.unit_price))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="md:col-span-1"
                  onClick={() => setItems(items.filter((x) => x.key !== l.key))}
                  aria-label="Remove product"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Packaging (taken from Supplies stock)</h3>
            {packs.map((p) => {
              const avail = stock.data?.find((s) => s.item === p.item)?.quantity;
              return (
                <div key={p.key} className="grid gap-2 md:grid-cols-12 items-center">
                  <select
                    className={selectClass + " md:col-span-6"}
                    value={p.item}
                    onChange={(e) =>
                      setPacks(
                        packs.map((x) => (x.key === p.key ? { ...x, item: e.target.value } : x)),
                      )
                    }
                  >
                    <option value="">Choose a Supplies item…</option>
                    {(stock.data ?? []).map((s) => (
                      <option key={s.item} value={s.item}>
                        {s.item} ({s.quantity} left)
                      </option>
                    ))}
                  </select>
                  <Input
                    className="md:col-span-4"
                    type="number"
                    min={0}
                    placeholder="Quantity"
                    value={p.qty}
                    onChange={(e) =>
                      setPacks(
                        packs.map((x) => (x.key === p.key ? { ...x, qty: e.target.value } : x)),
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="md:col-span-1"
                    onClick={() => setPacks(packs.filter((x) => x.key !== p.key))}
                    aria-label="Remove packaging"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  {avail !== undefined && num(p.qty) > avail ? (
                    <p className="md:col-span-11 text-xs text-destructive">
                      Only {avail} left in Supplies. Delivery will be refused.
                    </p>
                  ) : null}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPacks([...packs, { key: crypto.randomUUID(), item: "", qty: "1" }])}
            >
              <Plus className="mr-1 h-4 w-4" /> Add packaging
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-5">
            <Input
              type="number"
              min={0}
              placeholder="Courier (BDT)"
              value={head.courier_cost}
              onChange={(e) => set("courier_cost", e.target.value)}
            />
            <Input
              type="number"
              min={0}
              placeholder="Design (BDT)"
              value={head.design_cost}
              onChange={(e) => set("design_cost", e.target.value)}
            />
            <Input
              type="number"
              min={0}
              placeholder="Boosting (BDT)"
              value={head.boosting_cost}
              onChange={(e) => set("boosting_cost", e.target.value)}
            />
            <Input
              type="number"
              min={0}
              placeholder="Other (BDT)"
              value={head.other_cost}
              onChange={(e) => set("other_cost", e.target.value)}
            />
            <select
              className={selectClass}
              value={head.cost_wallet}
              onChange={(e) => set("cost_wallet", e.target.value)}
            >
              <option value="">Costs paid from…</option>
              {(wallets.data ?? []).map((w) => (
                <option key={w.name} value={w.name}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <Textarea
            placeholder="Note"
            value={head.note}
            onChange={(e) => set("note", e.target.value)}
            rows={2}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <div className="text-sm">
              Subtotal {money(subtotal)} · Customer total <strong>{money(total)}</strong>
              {!isAdmin && order ? (
                <span className="text-muted-foreground">
                  {" "}
                  (changes to delivered orders are checked by the database)
                </span>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || (!!order && !loaded)}>
                Save order
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function OrderDetail({
  order,
  total,
  isAdmin,
  onClose,
  onChanged,
}: {
  order: Order;
  total: Totals | null;
  isAdmin: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(today());
  const [account, setAccount] = useState("1000");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const payments = useQuery({
    queryKey: ["table", "__sales_payments", order.id],
    queryFn: async () => {
      const all = await selectAll<Payment & { order_id: string }>("sales_order_payments");
      return all
        .filter((p) => p.order_id === order.id)
        .sort((a, b) => a.paid_on.localeCompare(b.paid_on));
    },
  });
  const items = useQuery({
    queryKey: ["table", "__sales_items", order.id],
    queryFn: async () =>
      (await selectAll<Item & { order_id: string }>("sales_order_items")).filter(
        (i) => i.order_id === order.id,
      ),
  });

  const [refundAmount, setRefundAmount] = useState("");
  const [refundOn, setRefundOn] = useState(today());
  const [refundAccount, setRefundAccount] = useState("1000");
  const [refundNote, setRefundNote] = useState("");
  const refunds = useQuery({
    queryKey: ["table", "__sales_refunds", order.id],
    queryFn: async () =>
      (
        await selectAll<{
          id: string;
          order_id: string;
          refunded_on: string;
          amount: number;
          account_code: string;
          note: string | null;
        }>("sales_order_refunds")
      )
        .filter((r) => r.order_id === order.id)
        .sort((a, b) => a.refunded_on.localeCompare(b.refunded_on)),
    enabled: isAdmin,
  });
  const canRefund = isAdmin && (order.status === "Returned" || order.status === "Cancelled");

  async function run(label: string, p: PromiseLike<Res>, after?: () => void) {
    setBusy(true);
    const res = await p;
    setBusy(false);
    if (res.error) toast.error(`${label}: ${res.error.message}`);
    else {
      toast.success(`${label} saved.`);
      after?.();
      onChanged();
    }
  }

  async function recordPayment(e: FormEvent) {
    e.preventDefault();
    await run(
      "Payment",
      db.rpc("sales_record_payment", {
        _order: order.id,
        _amount: num(amount),
        _paid_on: paidOn,
        _account: account,
        _note: note || null,
      }),
      () => {
        setAmount("");
        setNote("");
        payments.refetch();
      },
    );
  }

  async function voidPayment(p: Payment) {
    const reason = window.prompt("Why is this payment being voided? (required)");
    if (!reason || !reason.trim()) return;
    await run(
      "Void payment",
      db.rpc("sales_void_payment", { _payment: p.id, _reason: reason.trim() }),
      () => payments.refetch(),
    );
  }

  async function recordRefund(e: FormEvent) {
    e.preventDefault();
    await run(
      "Refund",
      db.rpc("sales_record_refund", {
        _order: order.id,
        _amount: num(refundAmount),
        _refunded_on: refundOn,
        _account: refundAccount,
        _note: refundNote.trim(),
      }),
      () => {
        setRefundAmount("");
        setRefundNote("");
        refunds.refetch();
      },
    );
  }

  async function setStatus(status: string) {
    await run("Status", db.from("sales_orders").update({ status }).eq("id", order.id));
  }

  async function deleteOrder() {
    if (
      !window.confirm(`Delete order ${order.order_no}? This removes its items and ledger postings.`)
    )
      return;
    await run("Delete order", db.from("sales_orders").delete().eq("id", order.id), onClose);
  }

  if (editing) {
    return (
      <OrderEditor
        order={order}
        isAdmin={isAdmin}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          onChanged();
        }}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Order {order.order_no}</DialogTitle>
          <DialogDescription>
            {order.order_date} · {order.customer_name ?? "No customer name"}{" "}
            {order.phone ? `· ${order.phone}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 md:grid-cols-4 text-sm">
          <div>
            <div className="text-muted-foreground">Customer total</div>
            <strong>{money(total?.customer_total ?? 0)}</strong>
          </div>
          <div>
            <div className="text-muted-foreground">Paid</div>
            <strong>{money(total?.total_paid ?? 0)}</strong>
          </div>
          <div>
            <div className="text-muted-foreground">Due</div>
            <strong>{money(total?.due ?? 0)}</strong>
          </div>
          <div>
            <div className="text-muted-foreground">Advance held</div>
            <strong>{money(total?.advance ?? 0)}</strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            className={selectClass + " max-w-xs"}
            value={order.status}
            disabled={busy}
            onChange={(e) => setStatus(e.target.value)}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <Button variant="outline" onClick={() => setEditing(true)}>
            Edit order
          </Button>
          {isAdmin ? (
            <Button variant="destructive" onClick={deleteOrder} disabled={busy}>
              Delete order
            </Button>
          ) : null}
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Products</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1">Product</th>
                <th>Qty</th>
                <th className="text-right">Price</th>
                <th className="text-right">Line total</th>
                <th className="text-right">Cost per piece</th>
              </tr>
            </thead>
            <tbody>
              {(items.data ?? []).map((i) => (
                <tr key={i.id} className="border-t">
                  <td className="py-1">{i.product_name}</td>
                  <td>{i.qty}</td>
                  <td className="text-right">{money(i.unit_price)}</td>
                  <td className="text-right">{money(i.qty * i.unit_price)}</td>
                  <td className="text-right">
                    {i.cost_per_piece === null ? "at delivery" : money(i.cost_per_piece)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {order.status === "Returned" ||
        order.status === "Cancelled" ||
        (refunds.data ?? []).length ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Refunds to customer</h3>
            <p className="text-xs text-muted-foreground">
              Refunds come from the customer advance held for this order. The order must be Returned
              or Cancelled. Returning an order restores its stock.
            </p>
            {(refunds.data ?? []).length ? (
              <table className="w-full text-sm">
                <tbody>
                  {(refunds.data ?? []).map((r) => (
                    <tr key={r.id} className="border-t">
                      <td className="py-1">{r.refunded_on}</td>
                      <td>
                        {PAY_ACCOUNTS.find((a) => a.code === r.account_code)?.label ??
                          r.account_code}
                      </td>
                      <td>{r.note ?? "—"}</td>
                      <td className="text-right">{money(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted-foreground">No refunds yet.</p>
            )}
            {canRefund ? (
              <form
                onSubmit={recordRefund}
                className="grid gap-2 md:grid-cols-5 items-center border-t pt-3"
              >
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Amount (BDT)"
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  required
                />
                <Input
                  type="date"
                  value={refundOn}
                  placeholder="Refund date"
                  onChange={(e) => setRefundOn(e.target.value)}
                  required
                />
                <select
                  className={selectClass}
                  value={refundAccount}
                  onChange={(e) => setRefundAccount(e.target.value)}
                >
                  {PAY_ACCOUNTS.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <Input
                  placeholder="Reason (required)"
                  value={refundNote}
                  onChange={(e) => setRefundNote(e.target.value)}
                  required
                />
                <Button type="submit" disabled={busy}>
                  Record refund
                </Button>
              </form>
            ) : null}
          </section>
        ) : null}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Payments</h3>
          {(payments.data ?? []).length ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1">Date</th>
                  <th>Received in</th>
                  <th>Note</th>
                  <th className="text-right">Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(payments.data ?? []).map((p) => (
                  <tr
                    key={p.id}
                    className={"border-t " + (p.voided ? "text-muted-foreground line-through" : "")}
                  >
                    <td className="py-1">{p.paid_on}</td>
                    <td>
                      {PAY_ACCOUNTS.find((a) => a.code === p.account_code)?.label ?? p.account_code}
                    </td>
                    <td>
                      {p.note ?? "—"}
                      {p.voided ? " (voided)" : ""}
                    </td>
                    <td className="text-right">{money(p.amount)}</td>
                    <td className="text-right">
                      {isAdmin && !p.voided ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => voidPayment(p)}
                          disabled={busy}
                        >
                          Void
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted-foreground">No payments yet.</p>
          )}

          <form
            onSubmit={recordPayment}
            className="grid gap-2 md:grid-cols-5 items-center border-t pt-3"
          >
            <Input
              type="number"
              min={0}
              step="0.01"
              placeholder="Amount (BDT)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <Input
              type="date"
              value={paidOn}
              placeholder="Payment date"
              onChange={(e) => setPaidOn(e.target.value)}
              required
            />
            <select
              className={selectClass}
              value={account}
              onChange={(e) => setAccount(e.target.value)}
            >
              {PAY_ACCOUNTS.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.label}
                </option>
              ))}
            </select>
            <Input placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" disabled={busy}>
              Record payment
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            Before delivery a payment is held as customer advance. After delivery it reduces what
            the customer still owes.
          </p>
        </section>
      </DialogContent>
    </Dialog>
  );
}
