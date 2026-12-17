import { useMemo, useState } from "react";
import { Plus, Trash2, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Page, Stats, Stat, DataTable, Modal, F, Grid, TextIn, WalletSelect, Pill, NativeSelect, Button, Input, ConfirmButton, Section } from "./kit";
import { money, num, today, useIsAdmin, useRows, useRun, type Row } from "@/lib/v3";

const isAdminOrDraft = (o: Row, admin: boolean) => admin || o.status === "Draft";
const DeleteImpact = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

const STATUSES = ["Draft", "Confirmed", "Delivered", "Cancelled"];
const tone = (s: string) => (s === "Delivered" || s === "Paid" ? "success" : s === "Cancelled" ? "danger" : s === "Part-paid" || s === "Confirmed" ? "warning" : "neutral") as "success" | "danger" | "warning" | "neutral";

export function OrdersPage() {
  const orders = useRows<Row>("order_summary", { order: "created_at" });
  const [status, setStatus] = useState(""); const [q, setQ] = useState("");
  const [form, setForm] = useState<{ order?: Row } | null>(null); const [view, setView] = useState<string | null>(null);
  const run = useRun(); const isAdmin = useIsAdmin();
  const list = (orders.data ?? []).filter((o) => !o.archived_at && (!status || o.status === status) && `${o.order_no} ${o.customer_name} ${o.phone ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const sales = (orders.data ?? []).filter((o) => o.is_sale);
  const sum = (k: string) => sales.reduce((s, o) => s + Number(o[k] ?? 0), 0);
  return (
    <Page title="Orders" subtitle="One saved order updates stock, profit, commission, COD and receivables. Profit = Total COD − product, courier, design, printing, heat press and other costs." actions={<Button onClick={() => setForm({})}><Plus className="size-4" /> New order</Button>}>
      <Stats>
        <Stat label="Sales (Total COD)" value={money(sum("total_cod"))} hint="Confirmed and delivered orders" />
        <Stat label="Order Gross Profit" value={money(sum("gross_profit"))} />
        <Stat label="Commission earned" value={money(sum("commission_earned"))} />
        <Stat label="Net Profit" value={money(sum("net_profit"))} tone={sum("net_profit") < 0 ? "bad" : "good"} />
      </Stats>
      <div className="flex flex-wrap items-center gap-2">
        <Input placeholder="Search order, customer, phone…" className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} />
        {["", ...STATUSES].map((s) => <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => setStatus(s)}>{s || "All"}</Button>)}
      </div>
      <DataTable rows={list} loading={orders.isLoading} onRow={(r) => setView(r.id)} cols={[
        { h: "Order", cell: (r) => <span className="font-mono text-xs">{r.order_no}</span> },
        { h: "Date", cell: (r) => r.order_date },
        { h: "Customer", cell: (r) => <div><div className="font-medium">{r.customer_name}</div><div className="text-xs text-muted-foreground">{r.phone}</div></div> },
        { h: "Status", cell: (r) => <Pill tone={tone(r.status)}>{r.status}</Pill> },
        { h: "Total COD", right: true, cell: (r) => money(r.total_cod) },
        { h: "Gross profit", right: true, cell: (r) => r.status === "Cancelled" ? "—" : money(r.gross_profit) },
        { h: "Net profit", right: true, cell: (r) => r.is_sale ? money(r.net_profit) : "—" },
        { h: "Payment", cell: (r) => r.status === "Cancelled" ? "—" : <Pill tone={tone(r.payment_status)}>{r.payment_status}</Pill> },
        { h: "COD held", right: true, cell: (r) => Number(r.cod_held) > 0 ? money(r.cod_held) : "—" },
        { h: "", cell: (r) => (r.status === "Draft" || isAdmin) ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("delete_order", { _id: r.id, _restock: true, _reason: w }, "Order deleted"); }}>
          <DeleteImpact>Customer payments on this order return to their wallets. Stock used is returned to inventory. Commission earned is cancelled. The receivable and COD held disappear. The record is kept in the activity log.</DeleteImpact></ConfirmButton> : null },
      ]} />
      {form && <OrderForm order={form.order} onClose={() => setForm(null)} />}
      {view && <OrderDetail id={view} onClose={() => setView(null)} onEdit={(o) => { setView(null); setForm({ order: o }); }} />}
    </Page>
  );
}

type Line = { item_id: string; qty: string; unit_price: string };
function OrderForm({ order, onClose }: { order?: Row; onClose: () => void }) {
  const run = useRun();
  const items = useRows<Row>("stock_item_summary", { order: "name", asc: true });
  const people = useRows<Row>("commission_people", { order: "name", asc: true });
  const customers = useRows<Row>("customers", { order: "name", asc: true });
  const [d, setD] = useState({
    customer_id: order?.customer_id ?? "", customer_name: order?.customer_name ?? "", phone: order?.phone ?? "", address: order?.address ?? "", order_date: order?.order_date ?? today(),
    status: order?.status ?? "Confirmed", delivery_charge: String(order?.delivery_charge ?? 0), courier_cost: String(order?.courier_cost ?? 0), design_cost: String(order?.design_cost ?? 0),
    printing_cost: String(order?.printing_cost ?? 0), heat_press_amount: String(order?.heat_press_amount ?? 0), commission_person_id: order?.commission_person_id ?? "",
    collection_mode: order?.collection_mode ?? "direct", note: order?.note ?? "", pay_wallet: "", pay_amount: "",
  });
  const [lines, setLines] = useState<Line[]>([{ item_id: "", qty: "1", unit_price: "" }]);
  const [others, setOthers] = useState<{ label: string; amount: string }[]>([]);
  const [loaded, setLoaded] = useState(!order);
  if (order && !loaded) {
    void (async () => {
      const [i, o] = await Promise.all([supabase.from("order_items").select("*").eq("order_id", order.id), supabase.from("order_other_costs").select("*").eq("order_id", order.id)]);
      setLines((i.data ?? []).map((x: any) => ({ item_id: x.item_id, qty: String(x.qty), unit_price: String(x.unit_price) })));
      setOthers((o.data ?? []).map((x: any) => ({ label: x.label, amount: String(x.amount) })));
      setLoaded(true);
    })();
  }
  const set = (k: keyof typeof d) => (v: string) => setD((p) => ({ ...p, [k]: v }));
  const byId = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  const n = (v: string) => Number(v || 0);
  const productAmt = lines.reduce((s, l) => s + n(l.qty) * n(l.unit_price), 0);
  const prodCost = lines.reduce((s, l) => s + n(l.qty) * Number(byId.get(l.item_id)?.avg_cost ?? 0), 0);
  const otherAmt = others.reduce((s, o) => s + n(o.amount), 0);
  const totalCod = productAmt + n(d.delivery_charge);
  const gross = totalCod - prodCost - n(d.courier_cost) - n(d.design_cost) - n(d.printing_cost) - n(d.heat_press_amount) - otherAmt;
  const person = (people.data ?? []).find((p) => p.id === d.commission_person_id);
  const pct = Number(order && order.commission_person_id === d.commission_person_id && order.commission_pct != null ? order.commission_pct : person?.pct ?? 0);
  const comm = Math.round(Math.max(gross, 0) * pct) / 100;
  const pickCustomer = (id: string) => { const c = (customers.data ?? []).find((x) => x.id === id); setD((p) => ({ ...p, customer_id: id, customer_name: c?.name ?? p.customer_name, phone: c?.phone ?? p.phone, address: c?.address ?? p.address })); };
  const valid = d.customer_name.trim() && (d.status === "Draft" || lines.some((l) => l.item_id && n(l.qty) > 0));

  return (
    <Modal wide open onClose={onClose} title={order ? `Edit ${order.order_no}` : "New order"} description="Draft does not touch stock. Confirmed or Delivered counts as a real sale: it reduces stock and earns commission." footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!valid || !loaded} onClick={async () => {
        const payload: any = { id: order?.id ?? null, customer_id: d.customer_id || null, customer_name: d.customer_name, phone: d.phone, address: d.address, order_date: d.order_date, status: d.status,
          delivery_charge: n(d.delivery_charge), courier_cost: n(d.courier_cost), design_cost: n(d.design_cost), printing_cost: n(d.printing_cost), heat_press_amount: n(d.heat_press_amount),
          commission_person_id: d.commission_person_id || null, collection_mode: d.collection_mode, note: d.note,
          items: lines.filter((l) => l.item_id).map((l) => ({ item_id: l.item_id, qty: n(l.qty), unit_price: n(l.unit_price) })), other_costs: others.filter((o) => n(o.amount) > 0).map((o) => ({ label: o.label, amount: n(o.amount) })) };
        if (!order && n(d.pay_amount) > 0) payload.initial_payment = { wallet_id: d.pay_wallet, amount: n(d.pay_amount), date: d.order_date };
        const r = await run("save_order", { _p: payload }, "Order saved");
        if (r.ok) onClose();
      }}>Save order</Button></>}>
      <Grid cols={3}>
        <F label="Existing customer"><NativeSelect className="w-full" value={d.customer_id} onChange={(e) => pickCustomer(e.target.value)}><option value="">New customer…</option>{(customers.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name} {c.phone ?? ""}</option>)}</NativeSelect></F>
        <F label="Customer name"><TextIn value={d.customer_name} set={set("customer_name")} /></F>
        <F label="Phone"><TextIn value={d.phone} set={set("phone")} /></F>
        <F label="Address" className="sm:col-span-2"><TextIn value={d.address} set={set("address")} /></F>
        <F label="Order date"><TextIn type="date" value={d.order_date} set={set("order_date")} /></F>
        <F label="Status"><NativeSelect className="w-full" value={d.status} onChange={(e) => set("status")(e.target.value)}>{["Draft", "Confirmed", "Delivered"].map((s) => <option key={s}>{s}</option>)}</NativeSelect></F>
      </Grid>
      <Section title="Products, accessories and DTF used">
        {lines.map((l, i) => {
          const it = byId.get(l.item_id);
          return (
            <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_90px_110px_auto]">
              <F label={i === 0 ? "Item" : ""}><NativeSelect className="w-full" value={l.item_id} onChange={(e) => { const s = byId.get(e.target.value); setLines((p) => p.map((x, j) => j === i ? { ...x, item_id: e.target.value, unit_price: x.unit_price || String(s?.selling_price ?? "") } : x)); }}>
                <option value="">Choose item…</option>{(items.data ?? []).filter((x) => x.is_active).map((x) => <option key={x.id} value={x.id}>[{x.module}] {x.sku ? x.sku + " · " : ""}{x.name} ({num(x.qty_on_hand)} left)</option>)}</NativeSelect></F>
              <F label={i === 0 ? "Qty" : ""}><TextIn type="number" value={l.qty} set={(v) => setLines((p) => p.map((x, j) => j === i ? { ...x, qty: v } : x))} /></F>
              <F label={i === 0 ? "Selling price" : ""}><TextIn type="number" value={l.unit_price} set={(v) => setLines((p) => p.map((x, j) => j === i ? { ...x, unit_price: v } : x))} /></F>
              <Button size="icon" variant="ghost" aria-label="Remove line" onClick={() => setLines((p) => p.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
              {it && n(l.qty) > Number(it.qty_on_hand) && d.status !== "Draft" && <p className="text-xs text-destructive sm:col-span-4">Only {num(it.qty_on_hand)} in stock.</p>}
            </div>
          );
        })}
        <Button size="sm" variant="outline" onClick={() => setLines((p) => [...p, { item_id: "", qty: "1", unit_price: "" }])}><Plus className="size-4" /> Add item</Button>
      </Section>
      <Section title="Delivery, costs and heat press">
        <Grid cols={3}>
          <F label="Delivery charge collected"><TextIn type="number" value={d.delivery_charge} set={set("delivery_charge")} /></F>
          <F label="Courier cost"><TextIn type="number" value={d.courier_cost} set={set("courier_cost")} /></F>
          <F label="Design cost"><TextIn type="number" value={d.design_cost} set={set("design_cost")} /></F>
          <F label="Printing / DTF cost"><TextIn type="number" value={d.printing_cost} set={set("printing_cost")} /></F>
          <F label="Heat press amount" hint="Reduces profit; not a cash expense"><TextIn type="number" value={d.heat_press_amount} set={set("heat_press_amount")} /></F>
        </Grid>
        {others.map((o, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
            <TextIn value={o.label} set={(v) => setOthers((p) => p.map((x, j) => j === i ? { ...x, label: v } : x))} placeholder="Other cost label" />
            <TextIn type="number" value={o.amount} set={(v) => setOthers((p) => p.map((x, j) => j === i ? { ...x, amount: v } : x))} placeholder="Amount" />
            <Button size="icon" variant="ghost" onClick={() => setOthers((p) => p.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
          </div>))}
        <Button size="sm" variant="outline" onClick={() => setOthers((p) => [...p, { label: "", amount: "" }])}><Plus className="size-4" /> Other cost</Button>
      </Section>
      <Section title="Commission and collection">
        <Grid>
          <F label="Commission person (name or ID)"><NativeSelect className="w-full" value={d.commission_person_id} onChange={(e) => set("commission_person_id")(e.target.value)}><option value="">None</option>{(people.data ?? []).filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code} · {p.pct}%</option>)}</NativeSelect></F>
          <F label="Who collects the COD?"><NativeSelect className="w-full" value={d.collection_mode} onChange={(e) => set("collection_mode")(e.target.value)}><option value="direct">Business receives money directly</option><option value="courier">Courier holds COD (awaiting settlement)</option></NativeSelect></F>
          {!order && <><F label="Payment received now into wallet"><WalletSelect value={d.pay_wallet} set={set("pay_wallet")} allowNone="No payment now" /></F>
          <F label="Amount received now"><TextIn type="number" value={d.pay_amount} set={set("pay_amount")} /></F></>}
        </Grid>
        {d.collection_mode === "courier" && d.status === "Delivered" && <p className="text-xs text-muted-foreground">When delivered, the unpaid COD is shown as COD Held and is not counted as cash until the courier settles it.</p>}
      </Section>
      <div className="rounded-lg border border-border bg-secondary/40 p-3 text-sm">
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <span>Product selling amount: <b>{money(productAmt)}</b></span><span>Total COD: <b>{money(totalCod)}</b></span>
          <span>Product cost (average cost): <b>{money(prodCost)}</b></span><span>Other costs: <b>{money(otherAmt)}</b></span>
          <span>Order Gross Profit: <b>{money(gross)}</b></span><span>Commission ({pct}%): <b>{money(comm)}</b></span>
          <span className="sm:col-span-2">Net Profit: <b>{money(gross - comm)}</b> <span className="text-xs text-muted-foreground">(preview; final cost is the average cost at save time)</span></span>
        </div>
      </div>
      <F label="Note"><TextIn value={d.note} set={set("note")} /></F>
    </Modal>
  );
}

function OrderDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (o: Row) => void }) {
  const run = useRun(); const isAdmin = useIsAdmin();
  const orders = useRows<Row>("order_summary", {}); const pays = useRows<Row>("order_payments", { eq: { order_id: id }, order: "created_at" });
  const lines = useRows<Row>("order_items", { eq: { order_id: id } }); const items = useRows<Row>("stock_items", {});
  const others = useRows<Row>("order_other_costs", { eq: { order_id: id } }); const wallets = useRows<Row>("wallets", {});
  const [pay, setPay] = useState<"receipt" | "cod_settlement" | "refund" | null>(null);
  const o = (orders.data ?? []).find((x) => x.id === id);
  if (!o) return null;
  const nm = (i: string) => (items.data ?? []).find((x) => x.id === i)?.name ?? "—"; const wn = (i: string) => (wallets.data ?? []).find((x) => x.id === i)?.name ?? "—";
  const cancelled = o.status === "Cancelled";
  const row = (l: string, v: React.ReactNode, strong = false) => <div className={"flex justify-between gap-4 py-0.5 " + (strong ? "border-t border-border pt-1.5 font-semibold" : "")}><span className="text-muted-foreground">{l}</span><span className="tabular-nums">{v}</span></div>;
  return (
    <Modal wide open onClose={onClose} title={`${o.order_no} · ${o.customer_name}`} description={`${o.order_date} · ${o.phone ?? ""} ${o.address ?? ""}`} footer={!cancelled && <>
      <Button variant="outline" onClick={() => onEdit(o)}><Pencil className="size-4" /> Edit</Button>
      {o.status === "Confirmed" && <Button variant="outline" onClick={() => void run("save_order", { _p: { ...o, id: o.id, items: (lines.data ?? []).map((l) => ({ item_id: l.item_id, qty: l.qty, unit_price: l.unit_price })), other_costs: (others.data ?? []).map((x) => ({ label: x.label, amount: x.amount })), status: "Delivered", cod_courier_amount: null } }, "Marked delivered")}>Mark delivered</Button>}
      {isAdminOrDraft(o, isAdmin) && <ConfirmButton label="Delete order" reason variant="destructive" onConfirm={async (w) => { const r = await run("delete_order", { _id: o.id, _restock: true, _reason: w }, "Order deleted"); if (r.ok) onClose(); }}>
        <DeleteImpact>Reverses every payment (wallets), the stock used (goods returned), commission, receivable and COD held. Customer payments return to their wallets.</DeleteImpact></ConfirmButton>}
      <ConfirmButton label="Cancel order" variant="destructive" onConfirm={async () => undefined}>
        <p className="text-sm">Choose what happened to the goods. Money already received stays in the wallet until you record a refund.</p>
        <div className="flex gap-2"><Button variant="outline" onClick={async () => { await run("cancel_order", { _order: o.id, _restock: true, _reason: "Cancelled, goods returned to stock" }, "Order cancelled and stock restored"); onClose(); }}>Goods returned: restock</Button>
        <Button variant="outline" onClick={async () => { await run("cancel_order", { _order: o.id, _restock: false, _reason: "Cancelled, goods not restocked" }, "Order cancelled, stock not restored"); onClose(); }}>Not returned: do not restock</Button></div>
      </ConfirmButton></>}>
      <div className="flex flex-wrap gap-2"><Pill tone={tone(o.status)}>{o.status}</Pill>{!cancelled && <Pill tone={tone(o.payment_status)}>{o.payment_status}</Pill>}{o.restocked === false && <Pill tone="warning">Goods not restocked</Pill>}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3 text-sm">
          <div className="mb-1 font-medium">Profit</div>
          {row("Product selling amount", money(o.product_amount))}{row("Delivery charge collected", money(o.delivery_charge))}{row("Total COD", money(o.total_cod), true)}
          {row("Product cost", money(o.product_cost))}{row("Courier cost", money(o.courier_cost))}{row("Design cost", money(o.design_cost))}{row("Printing cost", money(o.printing_cost))}{row("Heat press amount", money(o.heat_press_amount))}
          {(others.data ?? []).map((x) => row(`Other: ${x.label}`, money(x.amount)))}
          {row("Order Gross Profit", money(o.gross_profit), true)}{row(`Commission earned${o.commission_person_name ? ` (${o.commission_person_name}, ${o.commission_pct}%)` : ""}`, money(o.commission_earned))}{row("Net Profit", money(o.net_profit), true)}
        </div>
        <div className="rounded-lg border border-border p-3 text-sm">
          <div className="mb-1 font-medium">Items</div>
          {(lines.data ?? []).map((l) => row(`${nm(l.item_id)} × ${num(l.qty)}`, money(l.qty * l.unit_price)))}
          <div className="mb-1 mt-3 font-medium">Money</div>
          {row("Received into wallets", money(o.receipts + o.settlements - o.refunds))}{row("COD held by courier", money(o.cod_held))}{row("Customer still owes (receivable)", money(o.receivable))}
        </div>
      </div>
      {!cancelled && <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setPay("receipt")} disabled={o.total_cod - o.receipts - o.cod_courier_amount <= 0}>Record customer payment</Button>
        <Button size="sm" variant="outline" onClick={() => setPay("cod_settlement")} disabled={Number(o.cod_held) <= 0}>Courier settled COD</Button>
        {isAdmin && <Button size="sm" variant="outline" onClick={() => setPay("refund")} disabled={Number(o.received_total) <= 0}>Refund customer</Button>}
      </div>}
      <DataTable rows={pays.data ?? []} empty="No payments yet." cols={[
        { h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.pay_date },
        { h: "Type", cell: (r) => <Pill tone={r.voided_at ? "danger" : "neutral"}>{r.voided_at ? "Void" : r.kind === "receipt" ? "Customer payment" : r.kind === "cod_settlement" ? "Courier settlement" : "Refund"}</Pill> },
        { h: "Wallet", cell: (r) => wn(r.wallet_id) }, { h: "Amount", right: true, cell: (r) => money(r.amount) },
        { h: "", cell: (r) => isAdmin && !r.voided_at ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_order_payment", { _id: r.id, _reason: w }, "Payment voided"); }} /> : null },
      ]} />
      {pay && <PayDialog order={o} kind={pay} onClose={() => setPay(null)} />}
    </Modal>
  );
}

function PayDialog({ order, kind, onClose }: { order: Row; kind: "receipt" | "cod_settlement" | "refund"; onClose: () => void }) {
  const run = useRun(); const max = kind === "receipt" ? order.total_cod - order.receipts - order.cod_courier_amount : kind === "cod_settlement" ? order.cod_held : order.received_total;
  const [w, setW] = useState(""); const [a, setA] = useState(String(max)); const [date, setDate] = useState(today());
  return (
    <Modal open onClose={onClose} title={kind === "receipt" ? "Record customer payment" : kind === "cod_settlement" ? "Courier settled COD" : "Refund customer"} description={`Up to ${money(max)}. The selected wallet ${kind === "refund" ? "decreases" : "increases"}.`} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!w || !(Number(a) > 0)} onClick={async () => { const r = await run("record_order_payment", { _order: order.id, _kind: kind, _wallet: w, _amount: Number(a), _date: date }, "Saved"); if (r.ok) onClose(); }}>Save</Button></>}>
      <Grid cols={3}><F label="Wallet"><WalletSelect value={w} set={setW} /></F><F label="Amount"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={date} set={setDate} /></F></Grid>
    </Modal>
  );
}
