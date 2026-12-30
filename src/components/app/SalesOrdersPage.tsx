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
  heat_press_cost: number;
  heat_press_qty: number;
  commission_person_id: string | null;
  commission_person_code: string | null;
  commission_person_name: string | null;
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
type Profit = {
  order_id: string;
  is_estimate: boolean;
  net_product_sales: number;
  delivery_income: number;
  cogs: number;
  gross_profit: number;
  commission_person_code: string | null;
  commission_person_name: string | null;
  commission_rate: number | null;
  commission_amount: number;
  heat_press_cost: number;
  heat_press_qty: number;
  material_costs: number;
  other_direct_costs: number;
  net_profit: number;
};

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
      // Newer than the order tables: if the database update has not been run yet, the page still works.
      profit: await selectAll<Profit>("sales_order_profit").catch(() => [] as Profit[]),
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
  const profitById = useMemo(() => {
    const m = new Map<string, Profit>();
    for (const p of data.data?.profit ?? []) m.set(p.order_id, p);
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
                <th>Commission person</th>
                <th className="text-right">Net profit</th>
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
                    <td>
                      {o.commission_person_code
                        ? `${o.commission_person_code} · ${o.commission_person_name ?? ""}`
                        : "—"}
                    </td>
                    <td className="text-right">
                      {money(profitById.get(o.id)?.net_profit ?? 0)}
                      {profitById.get(o.id)?.is_estimate ? (
                        <span className="text-xs text-muted-foreground"> est.</span>
                      ) : null}
                    </td>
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
          profit={profitById.get(open.id) ?? null}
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
type DtfLine = { key: string; id?: string; dtf_type_id: string; qty: string };
type CommissionPerson = {
  id: string;
  person_code: string;
  name: string;
  active: boolean;
  method: string;
  rate: number;
  fixed_amount: number;
};
type CustomerRow = {
  id: string;
  phone: string;
  name: string | null;
  default_address: string | null;
};
type DtfStockRow = { dtf_type_id: string; name: string; quantity: number };

/** A labelled form field: every input gets a visible label, never only a placeholder. */
function L({
  label,
  className,
  hint,
  children,
}: {
  label: string;
  className?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={"grid gap-1 text-sm " + (className ?? "")}>
      <span className="text-muted-foreground">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

/** A titled card used to group the fields of the order form. */
function Sec({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card/50 p-4 space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-xs text-primary">
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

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
  const people = useQuery({
    queryKey: ["table", "__commission_people"],
    queryFn: () => selectAll<CommissionPerson>("commission_people"),
  });
  const customers = useQuery({
    queryKey: ["table", "__customers"],
    queryFn: () => selectAll<CustomerRow>("customers"),
  });
  const dtfStock = useQuery({
    queryKey: ["table", "__dtf_stock_orders"],
    queryFn: () => selectAll<DtfStockRow>("dtf_stock").catch(() => [] as DtfStockRow[]),
  });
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
    heat_press_cost: String(order?.heat_press_cost ?? 0),
    heat_press_qty: String(order?.heat_press_qty ?? 0),
    commission_person_id: order?.commission_person_id ?? "",
    cost_wallet: order?.cost_wallet ?? "",
    note: order?.note ?? "",
  });
  // Payment at order time (new orders only; later payments are recorded on the order).
  const [paid, setPaid] = useState<"yes" | "no">("no");
  const [advance, setAdvance] = useState("0");
  const [payAccount, setPayAccount] = useState("");
  const savedChannel = channelChoiceOf(order ? order.channel : "Website");
  const [channelChoice, setChannelChoice] = useState(savedChannel.choice);
  const [channelOther, setChannelOther] = useState(savedChannel.other);
  const [items, setItems] = useState<Line[]>([]);
  const [packs, setPacks] = useState<PackLine[]>([]);
  const [dtfs, setDtfs] = useState<DtfLine[]>([]);
  const [search, setSearch] = useState("");
  const [commSearch, setCommSearch] = useState("");
  const [loaded, setLoaded] = useState(!order);

  // Existing lines are loaded once when editing.
  useQuery({
    queryKey: ["table", "__sales_lines", order?.id ?? "new"],
    enabled: !!order && !loaded,
    queryFn: async () => {
      const its = await selectAll<Item>("sales_order_items");
      const pk = await selectAll<Pack>("sales_order_packaging");
      const dt = await selectAll<{
        id: string;
        order_id: string;
        dtf_type_id: string;
        qty: number;
      }>("sales_order_dtf").catch(() => []);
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
      setDtfs(
        dt
          .filter((d) => d.order_id === order?.id)
          .map((d) => ({ key: d.id, id: d.id, dtf_type_id: d.dtf_type_id, qty: String(d.qty) })),
      );
      setLoaded(true);
      return true;
    },
  });

  const subtotal = items.reduce((s, l) => s + num(l.qty) * num(l.unit_price), 0);
  const total = subtotal - num(head.discount) + num(head.delivery_charge);
  const set = (k: keyof typeof head, v: string) => setHead((h) => ({ ...h, [k]: v }));

  // Phone lookup: an existing number attaches the order to that customer; a new one creates a customer.
  const phoneKey = head.phone.trim();
  const existingCustomer = phoneKey
    ? (customers.data ?? []).find((c) => c.phone === phoneKey)
    : undefined;
  const person = (people.data ?? []).find((p) => p.id === head.commission_person_id);

  const cq = commSearch.trim().toLowerCase();
  const commMatches = cq
    ? (people.data ?? [])
        .filter(
          (p) =>
            p.active &&
            (p.person_code.toLowerCase().includes(cq) || p.name.toLowerCase().includes(cq)),
        )
        .slice(0, 6)
    : [];
  const isActiveProduct = (p: object) => (p as { is_active?: boolean }).is_active !== false;
  const addProduct = (name: string, price: number | null | undefined) => {
    const found = items.find((i) => i.product_name === name);
    if (found)
      setItems(items.map((i) => (i.key === found.key ? { ...i, qty: String(num(i.qty) + 1) } : i)));
    else
      setItems([
        ...items,
        { key: crypto.randomUUID(), product_name: name, qty: "1", unit_price: String(price ?? 0) },
      ]);
    setSearch("");
  };
  const q = search.trim().toLowerCase();
  const matches = q
    ? (products.data ?? [])
        .filter(isActiveProduct)
        .filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q))
        .slice(0, 6)
    : [];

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
    if (dtfs.some((d) => !d.dtf_type_id)) {
      toast.error("Choose the DTF size / type on each design line, or remove the line.");
      return;
    }
    const payNow = !order ? (paid === "yes" ? total : num(advance)) : 0;
    if (!order && payNow > 0 && !payAccount) {
      toast.error("Choose the payment account for the money received.");
      return;
    }
    if (!order && payNow > total + 0.004) {
      toast.error("The advance payment is more than the order total.");
      return;
    }
    setSaving(true);
    try {
      const header = {
        order_no: head.order_no.trim() || `SO-${Date.now().toString().slice(-8)}`,
        order_date: head.order_date,
        customer_name: head.customer_name || existingCustomer?.name || null,
        phone: head.phone.trim() || null,
        address: head.address || existingCustomer?.default_address || null,
        channel: channelChoice === OTHER ? channelOther.trim() : channelChoice,
        status: head.status,
        discount: num(head.discount),
        delivery_charge: num(head.delivery_charge),
        courier_cost: num(head.courier_cost),
        design_cost: num(head.design_cost),
        boosting_cost: num(head.boosting_cost),
        other_cost: num(head.other_cost),
        heat_press_cost: num(head.heat_press_cost),
        heat_press_qty: Math.round(num(head.heat_press_qty)),
        commission_person_id: head.commission_person_id || null,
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
      const dtfRows = dtfs
        .filter((d) => d.dtf_type_id && num(d.qty) > 0)
        .map((d) => ({ dtf_type_id: d.dtf_type_id, qty: Math.round(num(d.qty)) }));

      let orderId = order?.id ?? null;
      if (!orderId) {
        // The order is saved as Pending first and moved to its status after the lines and payment exist,
        // so nothing is posted from a half-built order.
        const res = await db
          .from("sales_orders")
          .insert({ ...header, status: "Pending" })
          .select("id");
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
        if (dtfRows.length) {
          const dins = await db
            .from("sales_order_dtf")
            .insert(dtfRows.map((r) => ({ ...r, order_id: orderId })));
          if (dins.error) throw new Error(dins.error.message);
        }
        if (payNow > 0) {
          const pay = await db.rpc("sales_record_payment", {
            _order: orderId,
            _amount: payNow,
            _paid_on: head.order_date,
            _account: payAccount,
            _note: paid === "yes" ? "Paid in full when the order was entered" : "Advance payment",
          });
          if (pay.error)
            throw new Error(`Order saved, but the payment was not: ${pay.error.message}`);
        }
        if (header.status !== "Pending") {
          const st = await db
            .from("sales_orders")
            .update({ status: header.status })
            .eq("id", orderId);
          if (st.error) throw new Error(`Order saved as Pending: ${st.error.message}`);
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
        await syncChildren(
          "sales_order_dtf",
          orderId,
          dtfs.filter((d) => d.dtf_type_id && num(d.qty) > 0),
          (d) => ({ dtf_type_id: d.dtf_type_id, qty: Math.round(num(d.qty)) }),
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

  // The selling price is typed on each order; Products no longer holds a fixed price.
  const priceFor = (_name: string): number | undefined => undefined;
  const productNames = (products.data ?? []).filter(isActiveProduct).map((p) => p.name);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{order ? `Edit order ${order.order_no}` : "New order"}</DialogTitle>
          <DialogDescription>
            Sale, product cost, packaging, design (DTF), heat press and commission are posted when
            the order is Delivered. Pending, Processing and Shipped orders post nothing and do not
            reduce stock.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <Sec n={1} title="Customer & order details">
            <div className="grid gap-3 md:grid-cols-4">
              <L
                label="Customer phone number"
                hint={
                  existingCustomer
                    ? `Existing customer: ${existingCustomer.name ?? "no name"}. This order is attached to them.`
                    : phoneKey
                      ? "New number: a customer is created automatically."
                      : "Enter the phone first."
                }
              >
                <Input value={head.phone} onChange={(e) => set("phone", e.target.value)} />
              </L>
              <L label="Customer name">
                <Input
                  value={head.customer_name}
                  placeholder={existingCustomer?.name ?? ""}
                  onChange={(e) => set("customer_name", e.target.value)}
                />
              </L>
              <L label="Order number (blank = automatic)">
                <Input value={head.order_no} onChange={(e) => set("order_no", e.target.value)} />
              </L>
              <L label="Order date">
                <Input
                  type="date"
                  value={head.order_date}
                  onChange={(e) => set("order_date", e.target.value)}
                  required
                />
              </L>
              <L label="Order status">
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
              </L>
              <L label="Sales channel">
                <select
                  className={selectClass}
                  value={channelChoice}
                  onChange={(e) => setChannelChoice(e.target.value)}
                >
                  {SALES_CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value={OTHER}>Other (type name)</option>
                  <option value={NOT_SET}>Not set</option>
                </select>
              </L>
              {channelChoice === OTHER ? (
                <L label="Channel name">
                  <Input value={channelOther} onChange={(e) => setChannelOther(e.target.value)} />
                </L>
              ) : null}
              <L label="Discount (BDT)">
                <Input
                  type="number"
                  min={0}
                  value={head.discount}
                  onChange={(e) => set("discount", e.target.value)}
                />
              </L>
              <L label="Delivery charge charged to the customer (BDT)">
                <Input
                  type="number"
                  min={0}
                  value={head.delivery_charge}
                  onChange={(e) => set("delivery_charge", e.target.value)}
                />
              </L>
            </div>
            <L label="Delivery address">
              <Textarea
                value={head.address}
                placeholder={existingCustomer?.default_address ?? ""}
                onChange={(e) => set("address", e.target.value)}
                rows={2}
              />
            </L>
          </Sec>

          <Sec n={2} title="Products">
            <div className="relative">
              <L label="Search product by name or SKU">
                <Input value={search} onChange={(e) => setSearch(e.target.value)} />
              </L>
              {matches.length ? (
                <ul className="absolute z-10 mt-1 w-full rounded-md border bg-popover p-1 shadow-md text-sm">
                  {matches.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="flex w-full justify-between rounded px-2 py-1.5 text-left hover:bg-muted"
                        onClick={() => addProduct(p.name, undefined)}
                      >
                        <span>
                          {p.name}
                          {p.sku ? ` (${p.sku})` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : q ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  No product matches. Add it in Products first.
                </p>
              ) : null}
            </div>
            <datalist id="order-products">
              {productNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            {items.length ? (
              <div className="hidden gap-2 md:grid md:grid-cols-12 text-xs text-muted-foreground">
                <span className="md:col-span-5">Product</span>
                <span className="md:col-span-2">Quantity</span>
                <span className="md:col-span-3">Selling price per piece (BDT)</span>
                <span className="md:col-span-1 text-right">Line total</span>
              </div>
            ) : null}
            {items.map((l) => (
              <div key={l.key} className="grid gap-2 md:grid-cols-12 items-center">
                <Input
                  className="md:col-span-5"
                  list="order-products"
                  aria-label="Product"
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
                  aria-label="Quantity"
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
                  aria-label="Selling price per piece"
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
            {!items.length ? (
              <p className="text-sm text-muted-foreground">
                Search above to add the first product.
              </p>
            ) : null}
          </Sec>

          <Sec n={3} title="Packaging (taken from Accessories stock when Delivered)">
            {packs.map((p) => {
              const avail = stock.data?.find((s) => s.item === p.item)?.quantity;
              return (
                <div key={p.key} className="grid gap-2 md:grid-cols-12 items-end">
                  <L label="Accessory item" className="md:col-span-6">
                    <select
                      className={selectClass}
                      value={p.item}
                      onChange={(e) =>
                        setPacks(
                          packs.map((x) => (x.key === p.key ? { ...x, item: e.target.value } : x)),
                        )
                      }
                    >
                      <option value="">Choose an Accessories item…</option>
                      {(stock.data ?? []).map((s) => (
                        <option key={s.item} value={s.item}>
                          {s.item} ({s.quantity} left)
                        </option>
                      ))}
                    </select>
                  </L>
                  <L label="Quantity used" className="md:col-span-4">
                    <Input
                      type="number"
                      min={0}
                      value={p.qty}
                      onChange={(e) =>
                        setPacks(
                          packs.map((x) => (x.key === p.key ? { ...x, qty: e.target.value } : x)),
                        )
                      }
                    />
                  </L>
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
                      Only {avail} left in Accessories. Delivery will be refused.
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
          </Sec>

          <Sec n={4} title="Design (DTF used, taken from DTF stock when Delivered)">
            {dtfs.map((d) => {
              const avail = dtfStock.data?.find((s) => s.dtf_type_id === d.dtf_type_id)?.quantity;
              return (
                <div key={d.key} className="grid gap-2 md:grid-cols-12 items-end">
                  <L label="DTF size / type" className="md:col-span-6">
                    <select
                      className={selectClass}
                      value={d.dtf_type_id}
                      onChange={(e) =>
                        setDtfs(
                          dtfs.map((x) =>
                            x.key === d.key ? { ...x, dtf_type_id: e.target.value } : x,
                          ),
                        )
                      }
                    >
                      <option value="">Choose a DTF size / type…</option>
                      {(dtfStock.data ?? []).map((s) => (
                        <option key={s.dtf_type_id} value={s.dtf_type_id}>
                          {s.name} ({s.quantity} left)
                        </option>
                      ))}
                    </select>
                  </L>
                  <L label="Pieces used" className="md:col-span-4">
                    <Input
                      type="number"
                      min={1}
                      value={d.qty}
                      onChange={(e) =>
                        setDtfs(
                          dtfs.map((x) => (x.key === d.key ? { ...x, qty: e.target.value } : x)),
                        )
                      }
                    />
                  </L>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="md:col-span-1"
                    onClick={() => setDtfs(dtfs.filter((x) => x.key !== d.key))}
                    aria-label="Remove design"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  {avail !== undefined && num(d.qty) > avail ? (
                    <p className="md:col-span-11 text-xs text-destructive">
                      Only {avail} left in DTF stock. Delivery will be refused.
                    </p>
                  ) : null}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setDtfs([...dtfs, { key: crypto.randomUUID(), dtf_type_id: "", qty: "1" }])
              }
            >
              <Plus className="mr-1 h-4 w-4" /> Add design (DTF)
            </Button>
          </Sec>

          <Sec n={5} title="Commission & heat press">
            <div className="grid gap-3 md:grid-cols-4">
              <div className="relative md:col-span-2">
                <L
                  label="Commission person (search by ID or name)"
                  hint={
                    person
                      ? `${person.person_code} · ${person.name} — ${
                          person.method === "fixed_per_order"
                            ? `${money(Number(person.fixed_amount))} per order`
                            : `${Math.round(Number(person.rate) * 10000) / 100}% of ${person.method === "sales_percent" ? "net sales" : "gross profit"}`
                        }. Rules come from the Commission tab.`
                      : "Optional. People and their rules are set in the Commission tab."
                  }
                >
                  <div className="flex gap-2">
                    <Input
                      value={commSearch}
                      placeholder={person ? `${person.person_code} · ${person.name}` : ""}
                      onChange={(e) => setCommSearch(e.target.value)}
                    />
                    {person ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => set("commission_person_id", "")}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                </L>
                {commMatches.length ? (
                  <ul className="absolute z-10 mt-1 w-full rounded-md border bg-popover p-1 shadow-md text-sm">
                    {commMatches.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className="flex w-full justify-between rounded px-2 py-1.5 text-left hover:bg-muted"
                          onClick={() => {
                            set("commission_person_id", p.id);
                            setCommSearch("");
                          }}
                        >
                          <span>
                            {p.person_code} · {p.name}
                          </span>
                          <span className="text-muted-foreground">
                            {p.method === "fixed_per_order"
                              ? `${money(Number(p.fixed_amount))} per order`
                              : `${Math.round(Number(p.rate) * 10000) / 100}%`}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : commSearch.trim() ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    No active commission person matches.
                  </p>
                ) : null}
              </div>
              <L
                label="Heat press cost (BDT)"
                hint="Reduces order profit only; no cash moves until you pay it."
              >
                <Input
                  type="number"
                  min={0}
                  value={head.heat_press_cost}
                  onChange={(e) => set("heat_press_cost", e.target.value)}
                />
              </L>
              <L label="Heat press quantity">
                <Input
                  type="number"
                  min={0}
                  value={head.heat_press_qty}
                  onChange={(e) => set("heat_press_qty", e.target.value)}
                />
              </L>
            </div>
          </Sec>

          <Sec n={6} title="Other costs">
            <div className="grid gap-3 md:grid-cols-5">
              <L label="Courier cost (BDT)">
                <Input
                  type="number"
                  min={0}
                  value={head.courier_cost}
                  onChange={(e) => set("courier_cost", e.target.value)}
                />
              </L>
              {/* Design and DTF printing are costed under DTF used and stock, so this input only shows on an old order that already has a value. */}
              {Number(order?.design_cost ?? 0) > 0 ? (
                <L label="Earlier design cost (BDT, old orders only)">
                  <Input
                    type="number"
                    min={0}
                    value={head.design_cost}
                    onChange={(e) => set("design_cost", e.target.value)}
                  />
                </L>
              ) : null}
              <L label="Boosting / ads cost (BDT)">
                <Input
                  type="number"
                  min={0}
                  value={head.boosting_cost}
                  onChange={(e) => set("boosting_cost", e.target.value)}
                />
              </L>
              <L label="Other cost (BDT)">
                <Input
                  type="number"
                  min={0}
                  value={head.other_cost}
                  onChange={(e) => set("other_cost", e.target.value)}
                />
              </L>
              <L label="Courier / other costs paid from">
                <select
                  className={selectClass}
                  value={head.cost_wallet}
                  onChange={(e) => set("cost_wallet", e.target.value)}
                >
                  <option value="">Not paid yet (payable)</option>
                  {(wallets.data ?? []).map((w) => (
                    <option key={w.name} value={w.name}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </L>
            </div>
          </Sec>

          {!order ? (
            <Sec n={7} title="Payment">
              <div className="grid gap-3 md:grid-cols-4">
                <L label="Payment received?">
                  <select
                    className={selectClass}
                    value={paid}
                    onChange={(e) => setPaid(e.target.value as "yes" | "no")}
                  >
                    <option value="no">No (unpaid, or advance only)</option>
                    <option value="yes">Yes (paid in full)</option>
                  </select>
                </L>
                {paid === "no" ? (
                  <L
                    label="Advance payment (BDT)"
                    hint="A payment, not a discount. The rest becomes a receivable when delivered."
                  >
                    <Input
                      type="number"
                      min={0}
                      value={advance}
                      onChange={(e) => setAdvance(e.target.value)}
                    />
                  </L>
                ) : (
                  <L label="Amount received (BDT)">
                    <Input readOnly className="bg-muted" value={String(total)} />
                  </L>
                )}
                <L label="Payment account">
                  <select
                    className={selectClass}
                    value={payAccount}
                    onChange={(e) => setPayAccount(e.target.value)}
                  >
                    <option value="">Choose…</option>
                    {PAY_ACCOUNTS.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </L>
                <div className="self-end text-sm text-muted-foreground">
                  Unpaid now:{" "}
                  <strong>
                    {money(Math.max(total - (paid === "yes" ? total : num(advance)), 0))}
                  </strong>
                </div>
              </div>
            </Sec>
          ) : null}

          <L label="Note">
            <Textarea value={head.note} onChange={(e) => set("note", e.target.value)} rows={2} />
          </L>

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
  profit,
  isAdmin,
  onClose,
  onChanged,
}: {
  order: Order;
  total: Totals | null;
  profit: Profit | null;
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

        {profit ? (
          <div className="rounded-md border p-3 text-sm">
            <div className="mb-2 font-semibold">
              Profit{" "}
              {profit.is_estimate
                ? "(estimate until Delivered; nothing is posted yet)"
                : "(posted)"}
            </div>
            <div className="grid gap-x-6 gap-y-1 md:grid-cols-2">
              <div className="flex justify-between">
                <span>Selling amount (after discount)</span>
                <span>{money(profit.net_product_sales)}</span>
              </div>
              <div className="flex justify-between">
                <span>Product cost / COGS</span>
                <span>{money(profit.cogs)}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span>Gross profit</span>
                <span>{money(profit.gross_profit)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery income</span>
                <span>{money(profit.delivery_income)}</span>
              </div>
              <div className="flex justify-between">
                <span>Commission person</span>
                <span>
                  {profit.commission_person_code
                    ? `${profit.commission_person_code} · ${profit.commission_person_name ?? ""}`
                    : "None"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Commission rate</span>
                <span>
                  {profit.commission_rate !== null && profit.commission_person_code
                    ? `${Math.round(Number(profit.commission_rate) * 10000) / 100}%`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Commission amount</span>
                <span>{money(profit.commission_amount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Heat press cost ({profit.heat_press_qty} pcs)</span>
                <span>{money(profit.heat_press_cost)}</span>
              </div>
              <div className="flex justify-between">
                <span>Packaging and DTF used</span>
                <span>{money(profit.material_costs)}</span>
              </div>
              <div className="flex justify-between">
                <span>Courier, design, ads and other costs</span>
                <span>{money(profit.other_direct_costs)}</span>
              </div>
              <div className="flex justify-between border-t pt-1 font-semibold md:col-span-2">
                <span>Net profit</span>
                <span>{money(profit.net_profit)}</span>
              </div>
            </div>
          </div>
        ) : null}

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
