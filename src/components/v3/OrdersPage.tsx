import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Page, Stats, Stat, DataTable, Modal, F, Grid, TextIn, WalletSelect, Pill, NativeSelect, Button, Input, ConfirmButton } from "./kit";
import { money, num, today, useIsAdmin, useRows, useRun, type Row } from "@/lib/v3";
import { orderProfit, commissionTerms, type CommissionMethod } from "@/lib/v3-calc";

const isAdminOrDraft = (o: Row, admin: boolean) => admin || o.status === "Draft";
const DeleteImpact = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

const STATUSES = ["Draft", "Confirmed", "Delivered", "Returned", "Cancelled"];
const closed = (o: Row) => o.status === "Cancelled" || o.status === "Returned";
const tone = (s: string) => (s === "Delivered" || s === "Paid" ? "success" : s === "Cancelled" || s === "Returned" ? "danger" : s === "Part-paid" || s === "Confirmed" ? "warning" : "neutral") as "success" | "danger" | "warning" | "neutral";

export function OrdersPage() {
  const orders = useRows<Row>("order_summary", { order: "created_at" });
  const [status, setStatus] = useState(""); const [q, setQ] = useState("");
  const [form, setForm] = useState<{ order?: Row } | null>(null); const [view, setView] = useState<string | null>(null);
  const run = useRun(); const isAdmin = useIsAdmin();
  const list = (orders.data ?? []).filter((o) => !o.archived_at && (!status || o.status === status) && `${o.order_no} ${o.customer_name} ${o.phone ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const sales = (orders.data ?? []).filter((o) => o.is_sale);
  const sum = (k: string) => sales.reduce((s, o) => s + Number(o[k] ?? 0), 0);
  // Returned and cancelled orders are not sales, but what they cost or left behind is part of profit.
  const profit = (k: string) => (orders.data ?? []).filter((o) => o.in_profit).reduce((s, o) => s + Number(o[k] ?? 0), 0);
  return (
    <Page title="Orders" subtitle="One saved order updates stock, profit, commission, COD and receivables. Profit = product sales and delivery charge − product, accessories, DTF, courier, heat press and other costs." actions={<Button onClick={() => setForm({})}><Plus className="size-4" /> New order</Button>}>
      <Stats>
        <Stat label="Sales (Total COD)" value={money(sum("net_sales"))} hint="Confirmed and delivered orders, less refunds" />
        <Stat label="Order Gross Profit" value={money(profit("gross_profit"))} hint="Including losses on returned orders" />
        <Stat label="Commission earned" value={money(sum("commission_earned"))} />
        <Stat label="Net Profit" value={money(profit("net_profit"))} tone={profit("net_profit") < 0 ? "bad" : "good"} hint="Gross profit − commission" />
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
        { h: "Gross profit", right: true, cell: (r) => closed(r) && !r.in_profit ? "—" : money(r.gross_profit) },
        { h: "Net profit", right: true, cell: (r) => r.in_profit ? money(r.net_profit) : "—" },
        { h: "Payment", cell: (r) => closed(r) ? (Number(r.refund_due) > 0 ? <Pill tone="warning">Refund due {money(r.refund_due)}</Pill> : "—") : <Pill tone={tone(r.payment_status)}>{r.payment_status}</Pill> },
        { h: "COD held", right: true, cell: (r) => Number(r.cod_held) > 0 ? money(r.cod_held) : "—" },
        { h: "", cell: (r) => (r.status === "Draft" || isAdmin) ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("delete_order", { _id: r.id, _restock: true, _reason: w }, "Order deleted"); }}>
          <DeleteImpact>Customer payments and costs paid on this order return to their wallets. Stock used is returned to inventory. Commission earned is cancelled. The receivable and COD held disappear. The record is kept in the activity log.</DeleteImpact></ConfirmButton> : null },
      ]} />
      {form && <OrderForm order={form.order} onClose={() => setForm(null)} />}
      {view && <OrderDetail id={view} onClose={() => setView(null)} onEdit={(o) => { setView(null); setForm({ order: o }); }} />}
    </Page>
  );
}

type Line = { item_id: string; query: string; qty: string; unit_price: string };
type Kind = "product" | "accessory" | "dtf";
const blank = (): Line => ({ item_id: "", query: "", qty: "1", unit_price: "" });
const n = (v: unknown) => Number(v || 0);
type Settle = "" | "wallet" | "unpaid" | "cod" | "elsewhere";
type Other = { id?: string; label: string; amount: string; settle: Settle; wallet: string; old?: boolean };
const SETTLE: Record<Exclude<Settle, "">, string> = { wallet: "Paid from a wallet", unpaid: "Not paid yet", cod: "Kept by the courier from the COD", elsewhere: "Already recorded elsewhere" };
const SETTLE_HINT: Record<Exclude<Settle, "">, string> = { wallet: "The wallet goes down once.", unpaid: "Money you owe from delivery until you pay it.", cod: "The courier sends you the COD minus this cost.", elsewhere: "For example in a monthly courier bill. Lowers profit only." };

/** How one order cost is settled, so it is counted exactly once. */
function SettleFields({ name, value, wallet, set, setWallet, courier, old }: { name: string; value: Settle; wallet: string; set: (v: Settle) => void; setWallet: (v: string) => void; courier: boolean; old?: boolean | undefined }) {
  return <Grid>
    <F label={`How is the ${name} paid? *`} hint={value ? SETTLE_HINT[value] : old ? "This older order never said. Leave it, or choose now." : ""}><NativeSelect className="w-full" value={value} onChange={(e) => set(e.target.value as Settle)}><option value="">{old ? "Not stated (older order)" : "Choose…"}</option>{(Object.keys(SETTLE) as (keyof typeof SETTLE)[]).filter((k) => k !== "cod" || courier || value === "cod").map((k) => <option key={k} value={k}>{SETTLE[k]}</option>)}</NativeSelect></F>
    {value === "wallet" && <F label={`Wallet that pays the ${name} *`}><WalletSelect value={wallet} set={setWallet} /></F>}
  </Grid>;
}

function OrderForm({ order, onClose }: { order?: Row; onClose: () => void }) {
  const run = useRun();
  const items = useRows<Row>("stock_item_summary", { order: "name", asc: true });
  const people = useRows<Row>("commission_people", { order: "name", asc: true });
  const customers = useRows<Row>("customers", { order: "name", asc: true });
  const [d, setD] = useState({
    customer_id: order?.customer_id ?? "", customer_name: order?.customer_name ?? "", phone: order?.phone ?? "", address: order?.address ?? "", order_date: order?.order_date ?? today(),
    status: order?.status ?? "Confirmed", delivery_charge: String(order?.delivery_charge ?? 0), courier_cost: String(order?.courier_cost ?? 0),
    heat_press_amount: String(order?.heat_press_amount ?? 0), commission_person_id: order?.commission_person_id ?? "",
    collection_mode: order?.collection_mode ?? "direct", note: order?.note ?? "", pay_wallet: "", pay_amount: "",
    courier_settle: (order?.courier_settle ?? "") as string, courier_wallet: order?.courier_wallet_id ?? "",
  });
  const [lines, setLines] = useState<Record<Kind, Line[]>>({ product: [blank()], accessory: [], dtf: [] });
  const [others, setOthers] = useState<Other[]>([]);
  const [saved, setSaved] = useState<Row[] | null>(order ? null : []);
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  useEffect(() => {
    if (!order) return;
    let alive = true;
    void (async () => {
      const [i, o] = await Promise.all([supabase.from("order_items").select("*, stock_items(module)" as "*").eq("order_id", order.id), supabase.from("order_other_costs").select("*").eq("order_id", order.id)]);
      if (!alive) return;
      if (i.error || o.error) { toast.error("The order could not be opened for editing. Close it and try again."); return; }
      const rows = (i.data ?? []) as Row[];
      const of = (m: Kind) => rows.filter((x) => x.stock_items?.module === m).map((x) => ({ item_id: x.item_id, query: "", qty: String(x.qty), unit_price: String(x.unit_price) }));
      setLines({ product: of("product"), accessory: of("accessory"), dtf: of("dtf") });
      setOthers(((o.data ?? []) as Row[]).map((x) => ({ id: x.id, label: x.label, amount: String(x.amount), settle: x.settle ?? "", wallet: x.wallet_id ?? "", old: !x.settle })));
      setSaved(rows);
    })();
    return () => { alive = false; };
  }, [order]);
  const set = (k: keyof typeof d) => (v: string) => setD((p) => ({ ...p, [k]: v }));
  const setKind = (k: Kind) => (f: (p: Line[]) => Line[]) => setLines((p) => ({ ...p, [k]: f(p[k]) }));

  // Stock this order already took is available to it again while it is edited.
  const own = useMemo(() => { const m = new Map<string, number>(); if (order?.is_sale) for (const x of saved ?? []) m.set(x.item_id, (m.get(x.item_id) ?? 0) + Number(x.qty)); return m; }, [order, saved]);
  const free = (id: string) => Number(byId.get(id)?.qty_on_hand ?? 0) + (own.get(id) ?? 0);
  // Average cost per piece, counting back in what this order already took (the database does the same when it saves).
  const unitCost = (id: string) => {
    const qty = free(id); const back = order?.is_sale ? (saved ?? []).filter((x) => x.item_id === id).reduce((s, x) => s + Number(x.qty) * Number(x.unit_cost), 0) : 0;
    return qty > 0 ? (Number(byId.get(id)?.stock_value ?? 0) + back) / qty : 0;
  };
  const all = [...lines.product, ...lines.accessory, ...lines.dtf];
  const wanted = (id: string) => all.filter((l) => l.item_id === id).reduce((s, l) => s + n(l.qty), 0);
  const costOf = (k: Kind) => lines[k].reduce((s, l) => s + (l.item_id ? n(l.qty) * unitCost(l.item_id) : 0), 0);
  // Accessories and DTF have no selling price. Orders saved before this rule keep the price they had.
  const oldExtras = [...lines.accessory, ...lines.dtf].reduce((s, l) => s + n(l.qty) * n(l.unit_price), 0);
  const oldDesign = n(order?.design_cost) + n(order?.printing_cost);
  const sales = lines.product.reduce((s, l) => s + (l.item_id ? n(l.qty) * n(l.unit_price) : 0), 0);
  const person = (people.data ?? []).find((p) => p.id === d.commission_person_id);
  // A saved order keeps the terms it was first given; choosing another person takes that person's terms.
  const kept = useRows<Row>("orders", { eq: { id: order?.id ?? "00000000-0000-0000-0000-000000000000" }, select: "commission_method,commission_fixed,commission_pct" }).data?.[0];
  const same = !!order && order.commission_person_id === d.commission_person_id && !!kept?.commission_method;
  const method = ((same ? kept.commission_method : person?.method) ?? "gross") as CommissionMethod;
  const pct = Number((same ? kept.commission_pct : person?.pct) ?? 0); const fixed = Number((same ? kept.commission_fixed : person?.fixed_amount) ?? 0);
  const otherAmt = others.reduce((s, o) => s + n(o.amount), 0);
  const f = orderProfit({ productSales: sales + oldExtras, delivery: n(d.delivery_charge), productCost: costOf("product"), accessoryCost: costOf("accessory"), dtfCost: costOf("dtf"), courier: n(d.courier_cost), heatPress: n(d.heat_press_amount), other: otherAmt + oldDesign, pct: person ? pct : 0, method: person ? method : "gross", fixed });
  const pickCustomer = (id: string) => { const c = (customers.data ?? []).find((x) => x.id === id); setD((p) => ({ ...p, customer_id: id, customer_name: c?.name ?? "", phone: c?.phone ?? "", address: c?.address ?? "" })); };

  const problems: string[] = []; const sale = d.status !== "Draft";
  if (!d.customer_name.trim()) problems.push("Customer name is mandatory.");
  if (sale && !lines.product.some((l) => l.item_id)) problems.push("Add at least one product.");
  if (all.some((l) => !l.item_id && l.query.trim())) problems.push("Choose the product from the list that appears while you type.");
  if (all.some((l) => l.item_id && !(n(l.qty) > 0))) problems.push("Every quantity must be more than zero.");
  if (sale && lines.product.some((l) => l.item_id && l.unit_price === "")) problems.push("Type the selling price of every product.");
  if (sale) for (const id of new Set(all.map((l) => l.item_id).filter(Boolean))) if (wanted(id) > free(id)) problems.push(`Only ${num(free(id))} of ${byId.get(id)?.name} in stock.`);
  if (!order && n(d.pay_amount) > 0 && !d.pay_wallet) problems.push("Choose the wallet that received the payment.");
  if (!order && n(d.pay_amount) > f.income) problems.push("The payment received is more than the order total.");
  const oldCourier = !!order && n(order.courier_cost) > 0 && !order.courier_settle;
  const costs = [{ name: "courier cost", amount: d.courier_cost, settle: d.courier_settle, wallet: d.courier_wallet, old: oldCourier }, ...others.map((o) => ({ name: o.label.trim() || "other cost", amount: o.amount, settle: o.settle as string, wallet: o.wallet, old: o.old }))].filter((c) => n(c.amount) > 0);
  for (const c of costs) {
    if (!c.settle && !c.old) problems.push(`Say how the ${c.name} is paid.`);
    if (c.settle === "wallet" && !c.wallet) problems.push(`Choose the wallet that pays the ${c.name}.`);
    if (c.settle === "cod" && d.collection_mode !== "courier") problems.push(`The courier can keep the ${c.name} only when the courier collects the COD.`);
  }
  const [tried, setTried] = useState(false);
  const save = async () => {
    setTried(true); if (problems.length || busy) return;
    const payload: any = { id: order?.id ?? null, customer_id: d.customer_id || null, customer_name: d.customer_name, phone: d.phone, address: d.address, order_date: d.order_date, status: d.status,
      delivery_charge: n(d.delivery_charge), courier_cost: n(d.courier_cost), design_cost: n(order?.design_cost), printing_cost: n(order?.printing_cost), heat_press_amount: n(d.heat_press_amount),
      commission_person_id: d.commission_person_id || null, collection_mode: d.collection_mode, note: d.note, courier_settle: d.courier_settle, courier_wallet_id: d.courier_settle === "wallet" ? d.courier_wallet : null, courier_paid_on: order?.courier_wallet_id === d.courier_wallet ? order?.courier_paid_on ?? null : null,
      items: all.filter((l) => l.item_id).map((l) => ({ item_id: l.item_id, qty: n(l.qty), unit_price: n(l.unit_price) })), other_costs: others.filter((o) => n(o.amount) > 0).map((o) => ({ id: o.id ?? null, label: o.label, amount: n(o.amount), settle: o.settle, wallet_id: o.settle === "wallet" ? o.wallet : null })) };
    if (!order && n(d.pay_amount) > 0) payload.initial_payment = { wallet_id: d.pay_wallet, amount: n(d.pay_amount), date: d.order_date };
    setBusy(true); const r = await run("save_order", { _p: payload }, "Order saved"); setBusy(false);
    if (r.ok) onClose();
  };
  const sum = (label: string, v: number, strong = false) => <div className={"flex justify-between gap-4 text-sm " + (strong ? "border-t border-border pt-1 font-semibold" : "")}><span className={strong ? "" : "text-muted-foreground"}>{label}</span><span className="tabular-nums">{money(v)}</span></div>;

  return (
    <Modal wide open onClose={onClose} title={order ? `Edit ${order.order_no}` : "New order"} description="Draft does not touch stock. Confirmed or Delivered counts as a real sale: it reduces stock and earns commission." footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={busy || !saved} onClick={() => void save()}>{busy ? "Saving…" : "Save order"}</Button></>}>
      <Grid cols={3}>
        <F label="Existing customer"><NativeSelect className="w-full" value={d.customer_id} onChange={(e) => pickCustomer(e.target.value)}><option value="">New customer…</option>{(customers.data ?? []).filter((c) => !c.voided_at || c.id === d.customer_id).map((c) => <option key={c.id} value={c.id}>{c.name} {c.phone ?? ""}</option>)}</NativeSelect></F>
        <F label="Customer name *"><TextIn value={d.customer_name} set={set("customer_name")} /></F>
        <F label="Phone"><TextIn value={d.phone} set={set("phone")} /></F>
        <F label="Address" className="sm:col-span-2"><TextIn value={d.address} set={set("address")} /></F>
        <F label="Order date"><TextIn type="date" value={d.order_date} set={set("order_date")} /></F>
        <F label="Status"><NativeSelect className="w-full" value={d.status} onChange={(e) => set("status")(e.target.value)}>{["Draft", "Confirmed", "Delivered"].map((s) => <option key={s}>{s}</option>)}</NativeSelect></F>
      </Grid>

      <Part title="Income" hint="What the customer pays: the selling price of the products and the delivery charge.">
        <h4 className="text-sm font-medium">Product</h4>
        {lines.product.map((l, i) => <ProductLine key={i} l={l} first={i === 0} items={items.data ?? []} item={byId.get(l.item_id)} free={free(l.item_id)}
          upd={(v) => setKind("product")((p) => p.map((x, k) => (k === i ? { ...x, ...v } : x)))} remove={() => setKind("product")((p) => p.filter((_, k) => k !== i))} />)}
        <Button size="sm" variant="outline" onClick={() => setKind("product")((p) => [...p, blank()])}><Plus className="size-4" /> Add product</Button>
        <Grid><F label="Delivery charge collected from the customer"><TextIn type="number" value={d.delivery_charge} set={set("delivery_charge")} /></F></Grid>
        {oldExtras > 0 && sum("Accessories and DTF priced on this older order", oldExtras)}
        {sum("Total the customer pays (COD)", f.income, true)}
      </Part>

      <Part title="Cost" hint="Stock costs come from inventory by themselves. Accessories and DTF have no selling price.">
        {sum("Product cost (automatic)", costOf("product"))}
        <PickSection kind="accessory" title="Accessories" add="Add accessory" empty="Zipper poly, courier poly…" lines={lines.accessory} setLines={setKind("accessory")} items={items.data ?? []} free={free} unitCost={unitCost} total={costOf("accessory")} />
        <PickSection kind="dtf" title="DTF" add="Add DTF size" empty="Choose the print size…" lines={lines.dtf} setLines={setKind("dtf")} items={items.data ?? []} free={free} unitCost={unitCost} total={costOf("dtf")} />
        <Grid>
          <F label="Courier cost (what the courier charges you)" hint={`Collected ${money(d.delivery_charge)}: ${n(d.delivery_charge) >= n(d.courier_cost) ? "adds" : "takes"} ${money(Math.abs(n(d.delivery_charge) - n(d.courier_cost)))} ${n(d.delivery_charge) >= n(d.courier_cost) ? "to" : "from"} profit`}><TextIn type="number" value={d.courier_cost} set={set("courier_cost")} /></F>
          <F label="Heat press" hint="Internal: reduces profit, never a wallet or an expense"><TextIn type="number" value={d.heat_press_amount} set={set("heat_press_amount")} /></F>
        </Grid>
        {n(d.courier_cost) > 0 && <SettleFields name="courier cost" value={d.courier_settle as Settle} wallet={d.courier_wallet} set={set("courier_settle")} setWallet={set("courier_wallet")} courier={d.collection_mode === "courier"} old={oldCourier} />}
        {others.map((o, i) => (
          <div key={i} className="space-y-2"><div className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
            <TextIn value={o.label} set={(v) => setOthers((p) => p.map((x, j) => j === i ? { ...x, label: v } : x))} placeholder="Other cost name" />
            <TextIn type="number" value={o.amount} set={(v) => setOthers((p) => p.map((x, j) => j === i ? { ...x, amount: v } : x))} placeholder="Amount" />
            <Button size="icon" variant="ghost" aria-label="Remove cost" onClick={() => setOthers((p) => p.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button></div>
            {n(o.amount) > 0 && <SettleFields name={o.label.trim() || "other cost"} value={o.settle} wallet={o.wallet} set={(v) => setOthers((p) => p.map((x, j) => j === i ? { ...x, settle: v } : x))} setWallet={(v) => setOthers((p) => p.map((x, j) => j === i ? { ...x, wallet: v } : x))} courier={d.collection_mode === "courier"} old={o.old} />}
          </div>))}
        <Button size="sm" variant="outline" onClick={() => setOthers((p) => [...p, { label: "", amount: "", settle: "", wallet: "" }])}><Plus className="size-4" /> Other cost</Button>
        {oldDesign > 0 && sum("Design and printing cost kept from this older order", oldDesign)}
        {sum("Total cost", f.cost, true)}
      </Part>

      <Part title="Commission and profit">
        <Grid>
          <F label="Commission person"><NativeSelect className="w-full" value={d.commission_person_id} onChange={(e) => set("commission_person_id")(e.target.value)}><option value="">None</option>{(people.data ?? []).filter((p) => (p.is_active && !p.voided_at) || p.id === d.commission_person_id).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.code} · {commissionTerms(p.method, p.pct, p.fixed_amount)}</option>)}</NativeSelect></F>
        </Grid>
        <div className="space-y-1 rounded-lg bg-secondary/40 p-3 text-sm">
          {sum("Product sales", sales)}{oldExtras > 0 && sum("Accessories and DTF (older order)", oldExtras)}{sum("Delivery charge collected", n(d.delivery_charge))}
          {sum("Product cost", -costOf("product"))}{sum("Accessories cost", -costOf("accessory"))}{sum("DTF cost", -costOf("dtf"))}{sum("Courier cost", -n(d.courier_cost))}{sum("Heat press", -n(d.heat_press_amount))}{otherAmt > 0 && sum("Other costs", -otherAmt)}{oldDesign > 0 && sum("Design and printing (older order)", -oldDesign)}
          {sum("Gross profit", f.gross, true)}{sum(`Commission${person ? ` (${person.name}, ${commissionTerms(method, pct, fixed)})` : ""}`, -f.commission)}{sum("Net profit", f.net, true)}
          <p className="text-xs text-muted-foreground">Preview. The final cost is the average cost at the moment of saving.</p>
        </div>
      </Part>

      <Part title="Payment">
        <Grid>
          <F label="Who collects the COD?"><NativeSelect className="w-full" value={d.collection_mode} onChange={(e) => set("collection_mode")(e.target.value)}><option value="direct">Business receives money directly</option><option value="courier">Courier holds COD (awaiting settlement)</option></NativeSelect></F>
          {!order && <><F label="Payment received now into wallet"><WalletSelect value={d.pay_wallet} set={set("pay_wallet")} allowNone="No payment now" /></F>
          <F label="Amount received now"><TextIn type="number" value={d.pay_amount} set={set("pay_amount")} /></F></>}
        </Grid>
        <p className="text-xs text-muted-foreground">{d.collection_mode === "courier" ? "When delivered, the unpaid part is shown as COD held by the courier and is not cash until the courier settles it." : "When delivered, any unpaid part appears in Receivables by itself."}</p>
      </Part>
      <F label="Note"><TextIn value={d.note} set={set("note")} /></F>
      {tried && problems.length > 0 && <p role="alert" className="text-sm text-destructive">{problems.join(" ")}</p>}
    </Modal>
  );
}

const Part = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <section className="space-y-3 rounded-lg border border-border p-3"><div><h3 className="font-semibold">{title}</h3>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>{children}</section>
);

/** Type 2 or 3 letters of the name or SKU, pick the product, then type its selling price. */
function ProductLine({ l, first, items, item, free, upd, remove }: { l: Line; first: boolean; items: Row[]; item?: Row | undefined; free: number; upd: (v: Partial<Line>) => void; remove: () => void }) {
  const q = l.query.trim().toLowerCase();
  const found = !l.item_id && q.length >= 2 ? items.filter((x) => x.module === "product" && x.is_active && !x.archived_at && `${x.name} ${x.sku ?? ""}`.toLowerCase().includes(q)).slice(0, 8) : [];
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 sm:grid-cols-[1fr_80px_120px_auto]">
        <F label={first ? "Name or SKU" : ""} className="col-span-3 sm:col-span-1">
          {l.item_id ? <div className="flex h-9 items-center justify-between gap-2 rounded-md border border-border px-3 text-sm"><span className="truncate"><b>{item?.name ?? "…"}</b>{item?.sku ? ` · ${item.sku}` : ""}</span><button type="button" className="shrink-0 text-xs text-primary" onClick={(e) => { e.preventDefault(); upd({ item_id: "", query: "" }); }}>Change</button></div>
            : <TextIn value={l.query} set={(v) => upd({ query: v })} placeholder="Type 2 or 3 letters…" />}
        </F>
        <F label={first ? "Qty" : ""}><TextIn type="number" aria-label="Quantity" value={l.qty} set={(v) => upd({ qty: v })} /></F>
        <F label={first ? "Selling price" : ""}><TextIn type="number" aria-label="Selling price" value={l.unit_price} set={(v) => upd({ unit_price: v })} /></F>
        <Button size="icon" variant="ghost" aria-label="Remove product" onClick={remove}><Trash2 className="size-4" /></Button>
      </div>
      {found.length > 0 && <ul className="max-h-56 divide-y overflow-y-auto rounded-md border">{found.map((x) => <li key={x.id}><button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => upd({ item_id: x.id, query: "" })}><span>{x.name}{x.sku ? ` · ${x.sku}` : ""}</span><span className="text-muted-foreground">{num(x.qty_on_hand)} in stock</span></button></li>)}</ul>}
      {q.length >= 2 && !l.item_id && found.length === 0 && <p className="text-xs text-muted-foreground">No product matches “{l.query}”.</p>}
      {item && <p className={"text-xs " + (n(l.qty) > free ? "text-destructive" : "text-muted-foreground")}>{num(free)} in stock</p>}
    </div>
  );
}

/** Accessories and DTF: pick the item, the cost comes from stock. There is no selling price. */
function PickSection({ kind, title, add, empty, lines, setLines, items, free, unitCost, total }: { kind: Kind; title: string; add: string; empty: string; lines: Line[]; setLines: (f: (p: Line[]) => Line[]) => void; items: Row[]; free: (id: string) => number; unitCost: (id: string) => number; total: number }) {
  const upd = (i: number, v: Partial<Line>) => setLines((p) => p.map((x, k) => (k === i ? { ...x, ...v } : x)));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm"><h4 className="font-medium">{title}</h4><span className="tabular-nums">{money(total)}</span></div>
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[1fr_70px_90px_auto] items-center gap-2">
          <NativeSelect aria-label={title} className="w-full" value={l.item_id} onChange={(e) => upd(i, { item_id: e.target.value })}><option value="">{empty}</option>{items.filter((x) => x.module === kind && ((x.is_active && !x.archived_at) || x.id === l.item_id)).map((x) => <option key={x.id} value={x.id}>{x.name} ({num(free(x.id))} left)</option>)}</NativeSelect>
          <TextIn type="number" aria-label={`${title} quantity`} value={l.qty} set={(v) => upd(i, { qty: v })} />
          <span className="text-right text-sm tabular-nums" title="Cost, from stock">{l.item_id ? money(n(l.qty) * unitCost(l.item_id)) : "—"}</span>
          <Button size="icon" variant="ghost" aria-label={`Remove ${title}`} onClick={() => setLines((p) => p.filter((_, k) => k !== i))}><Trash2 className="size-4" /></Button>
          {l.item_id && n(l.qty) > free(l.item_id) && <p className="col-span-4 text-xs text-destructive">Only {num(free(l.item_id))} in stock.</p>}
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => setLines((p) => [...p, blank()])}><Plus className="size-4" /> {add}</Button>
    </div>
  );
}

function OrderDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (o: Row) => void }) {
  const run = useRun(); const isAdmin = useIsAdmin();
  const orders = useRows<Row>("order_summary", {}); const pays = useRows<Row>("order_payments", { eq: { order_id: id }, order: "created_at" });
  const lines = useRows<Row>("order_items", { eq: { order_id: id } }); const items = useRows<Row>("stock_items", {});
  const others = useRows<Row>("order_other_costs", { eq: { order_id: id } }); const wallets = useRows<Row>("wallets", {});
  const costPays = useRows<Row>("order_cost_payments", { eq: { order_id: id }, order: "created_at" });
  const [pay, setPay] = useState<"receipt" | "cod_settlement" | "refund" | null>(null);
  const [closing, setClosing] = useState<"Returned" | "Cancelled" | null>(null); const [payCost, setPayCost] = useState<{ id: string | null; label: string; amount: number } | null>(null); const [fix, setFix] = useState(false);
  const terms = useRows<Row>("orders", { eq: { id }, select: "commission_method,commission_fixed,commission_pct" }).data?.[0];
  const o = (orders.data ?? []).find((x) => x.id === id);
  if (!o) return null;
  const nm = (i: string) => (items.data ?? []).find((x) => x.id === i)?.name ?? "—"; const wn = (i: string) => (wallets.data ?? []).find((x) => x.id === i)?.name ?? "—";
  const cancelled = closed(o);
  const deliver = async () => {
    const p = { id: o.id, customer_id: o.customer_id, customer_name: o.customer_name, phone: o.phone, address: o.address, order_date: o.order_date, status: "Delivered", delivery_charge: o.delivery_charge, courier_cost: o.courier_cost, design_cost: o.design_cost, printing_cost: o.printing_cost, heat_press_amount: o.heat_press_amount, commission_person_id: o.commission_person_id, collection_mode: o.collection_mode, note: o.note,
      items: (lines.data ?? []).map((l) => ({ item_id: l.item_id, qty: l.qty, unit_price: l.unit_price })), other_costs: (others.data ?? []).map((x) => ({ id: x.id, label: x.label, amount: x.amount })) };
    await run("save_order", { _p: p }, "Marked delivered");
  };
  const mod = (i: string) => (items.data ?? []).find((x) => x.id === i)?.module;
  const group = (title: string, m: Kind) => { const g = (lines.data ?? []).filter((l) => mod(l.item_id) === m); return g.length ? <><div className="mb-1 mt-2 font-medium first:mt-0">{title}</div>{g.map((l) => <div key={l.id}>{row(`${nm(l.item_id)} × ${num(l.qty)}`, m === "product" ? money(l.qty * l.unit_price) : `cost ${money(l.qty * l.unit_cost)}`)}</div>)}</> : null; };
  const how = (s: string | null, w: string | null) => s === "wallet" ? `paid from ${wn(w ?? "")}` : s === "unpaid" ? (Number(o.cost_due) > 0 ? "not paid yet" : "not paid") : s === "cod" ? "kept by the courier" : s === "elsewhere" ? "recorded elsewhere" : "payment not stated";
  const costRow = (cid: string | null, label: string, amount: number, s: string | null, w: string | null) => <div key={cid ?? "courier"} className="flex justify-between gap-4 py-0.5"><span className="text-muted-foreground">{label}{Number(amount) > 0 && ` (${how(s, w)})`}{s === "unpaid" && Number(amount) > 0 && Number(o.cost_due) > 0 && <button type="button" className="ml-2 text-xs text-primary" onClick={() => setPayCost({ id: cid, label, amount: Number(amount) })}>Pay {label.toLowerCase()}</button>}</span><span className="tabular-nums">{money(amount)}</span></div>;
  const row = (l: string, v: React.ReactNode, strong = false) => <div className={"flex justify-between gap-4 py-0.5 " + (strong ? "border-t border-border pt-1.5 font-semibold" : "")}><span className="text-muted-foreground">{l}</span><span className="tabular-nums">{v}</span></div>;
  return (
    <Modal wide open onClose={onClose} title={`${o.order_no} · ${o.customer_name}`} description={`${o.order_date} · ${o.phone ?? ""} ${o.address ?? ""}`} footer={!cancelled && <>
      <Button variant="outline" onClick={() => onEdit(o)}><Pencil className="size-4" /> Edit</Button>
      {o.status === "Confirmed" && <Button variant="outline" disabled={!lines.data || !others.data} onClick={() => void deliver()}>Mark delivered</Button>}
      {o.is_sale && <Button variant="outline" disabled={!lines.data} onClick={() => setClosing("Returned")}>Returned</Button>}
      {isAdminOrDraft(o, isAdmin) && <ConfirmButton label="Delete order" reason variant="destructive" onConfirm={async (w) => { const r = await run("delete_order", { _id: o.id, _restock: true, _reason: w }, "Order deleted"); if (r.ok) onClose(); }}>
        <DeleteImpact>Reverses every payment (wallets), the stock used (goods returned), commission, receivable and COD held. Customer payments return to their wallets.</DeleteImpact></ConfirmButton>}
      <Button variant="outline" disabled={!lines.data} onClick={() => setClosing("Cancelled")}>Cancel order</Button></>}>
      <div className="flex flex-wrap gap-2"><Pill tone={tone(o.status)}>{o.status}</Pill>{!cancelled && <Pill tone={tone(o.payment_status)}>{o.payment_status}</Pill>}{o.restocked === false && <Pill tone="warning">Goods not restocked</Pill>}{o.restocked && Number(o.lost_goods) > 0 && <Pill tone="warning">Part of the goods lost</Pill>}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-3 text-sm">
          <div className="mb-1 font-medium">Income</div>
          {row("Product sales", money(o.product_amount))}{row("Delivery charge collected", money(o.delivery_charge))}{row("Total income (COD)", money(o.total_cod), true)}
          {Number(o.price_refunds) > 0 && o.is_sale && <>{row("Refunded after delivery", money(-o.price_refunds))}{row("Sales after refunds", money(o.net_sales), true)}</>}
          {Number(o.refund_due) > 0 && row("Still to refund to the customer", money(o.refund_due), true)}
          <div className="mb-1 mt-2 font-medium">Cost</div>
          {row("Product cost", money(o.goods_cost ?? o.product_cost))}{row("Accessories cost", money(o.accessory_cost))}{row("DTF cost", money(o.dtf_cost))}{costRow(null, "Courier cost", o.courier_cost, o.courier_settle, o.courier_wallet_id)}{row("Heat press", money(o.heat_press_amount))}
          {Number(o.design_cost) > 0 && row("Design cost (older order)", money(o.design_cost))}{Number(o.printing_cost) > 0 && row("Printing cost (older order)", money(o.printing_cost))}
          {((others.data ?? []) as Row[]).map((x) => costRow(x.id, x.label, x.amount, x.settle, x.wallet_id))}
          {o.closed_from && <><div className="mb-1 mt-2 font-medium">Result of this {o.status.toLowerCase()} order</div>
            {row("Money kept (no commission)", money(o.retained))}{row("Order costs spent", money(-o.cost_spent))}{row("Goods lost or damaged", money(-o.lost_goods))}</>}
          {(!cancelled || o.in_profit) && <>{row("Gross profit", money(o.gross_profit), true)}{row(`Commission${o.commission_person_name ? ` (${o.commission_person_name}${terms?.commission_method ? `, ${commissionTerms(terms.commission_method, terms.commission_pct, terms.commission_fixed)}` : ""})` : ""}`, money(o.commission_earned))}{row("Net profit", money(o.net_profit), true)}</>}
          {cancelled && <p className="mt-2 text-xs text-muted-foreground">{o.in_profit ? `${o.status} orders are not sales. The income and costs above show the order as it was; only the result counts in profit.` : `This order was ${o.status.toLowerCase()} before the return rules existed, so it is not counted in sales or profit.`}</p>}
        </div>
        <div className="rounded-lg border border-border p-3 text-sm">
          {group("Product", "product")}{group("Accessories", "accessory")}{group("DTF", "dtf")}
          <div className="mb-1 mt-3 font-medium">Money</div>
          {row("Received into wallets", money(o.receipts + o.settlements - o.refunds))}{Number(o.cost_kept) > 0 && row("Costs kept by the courier", money(o.cost_kept))}{Number(o.cost_due) > 0 && row("Order costs you still owe", money(o.cost_due))}{o.closed_from && row("Refundable amount agreed", money(o.refund_agreed))}{row("COD held by courier", money(o.cod_held))}{row("Customer still owes (receivable)", money(o.receivable))}
        </div>
      </div>
      {(!cancelled || Number(o.received_total) > 0 || Number(o.customer_paid) > 0) && <div className="flex flex-wrap gap-2">
        {!cancelled && <><Button size="sm" onClick={() => setPay("receipt")} disabled={o.total_cod - o.receipts + Number(o.advance_refunds ?? 0) - o.cod_courier_amount <= 0}>Record customer payment</Button>
        <Button size="sm" variant="outline" onClick={() => setPay("cod_settlement")} disabled={Number(o.cod_held) <= 0}>Courier settled COD</Button></>}
        {isAdmin && <Button size="sm" variant="outline" onClick={() => setPay("refund")} disabled={(o.closed_from ? Number(o.refund_due) : Number(o.customer_paid)) <= 0}>Refund customer</Button>}
        {isAdmin && o.closed_from && <Button size="sm" variant="outline" onClick={() => setFix(true)}>Change refundable amount</Button>}
      </div>}
      <DataTable rows={pays.data ?? []} empty="No payments yet." cols={[
        { h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.pay_date },
        { h: "Type", cell: (r) => <Pill tone={r.voided_at ? "danger" : "neutral"}>{r.voided_at ? "Void" : r.kind === "receipt" ? "Customer payment" : r.kind === "cod_settlement" ? "Courier settlement" : "Refund"}</Pill> },
        { h: "Wallet", cell: (r) => wn(r.wallet_id) }, { h: "Amount", right: true, cell: (r) => money(r.amount) },
        { h: "", cell: (r) => isAdmin && !r.voided_at ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_order_payment", { _id: r.id, _reason: w }, "Payment voided"); }} /> : null },
      ]} />
      {(costPays.data ?? []).length > 0 && <DataTable rows={costPays.data ?? []} cols={[
        { h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.pay_date }, { h: "Cost paid", cell: (r) => <>{r.label} {r.voided_at && <Pill tone="danger">Void</Pill>}</> },
        { h: "Wallet", cell: (r) => wn(r.wallet_id) }, { h: "Amount", right: true, cell: (r) => money(r.amount) },
        { h: "", cell: (r) => isAdmin && !r.voided_at ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_order_cost_payment", { _id: r.id, _reason: w }, "Cost payment deleted"); }}><DeleteImpact>The wallet gets this money back and the cost is not paid yet again.</DeleteImpact></ConfirmButton> : null },
      ]} />}
      {closing && <CloseDialog order={o} status={closing} lines={lines.data ?? []} name={nm} isAdmin={isAdmin} onClose={() => setClosing(null)} onDone={onClose} />}
      {payCost && <PayCostDialog order={o} cost={payCost} onClose={() => setPayCost(null)} />}
      {fix && <RefundableDialog order={o} onClose={() => setFix(false)} />}
      {pay && <PayDialog order={o} kind={pay} onClose={() => setPay(null)} />}
    </Modal>
  );
}

/** What came back, and how much the customer gets back. Nothing is assumed: both are typed. */
function CloseDialog({ order, status, lines, name, isAdmin, onClose, onDone }: { order: Row; status: "Returned" | "Cancelled"; lines: Row[]; name: (id: string) => string; isAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const run = useRun(); const [goods, setGoods] = useState(""); const [back, setBack] = useState<Record<string, string>>({}); const [amount, setAmount] = useState(""); const [busy, setBusy] = useState(false);
  const paid = Number(order.customer_paid ?? order.received_total); const took = !!order.is_sale;
  const qty = (l: Row) => goods === "all" ? Number(l.qty) : goods === "none" ? 0 : n(back[l.id]);
  const lost = took && goods ? lines.reduce((s, l) => s + (Number(l.qty) - qty(l)) * Number(l.unit_cost), 0) : 0;
  const badQty = goods === "some" && lines.some((l) => n(back[l.id]) < 0 || n(back[l.id]) > Number(l.qty));
  const badAmount = paid > 0 && (amount === "" || Number(amount) < 0 || Number(amount) > paid);
  const blocked = paid > 0 && !isAdmin;
  const word = status === "Returned" ? "return" : "cancellation";
  const save = async () => {
    setBusy(true);
    const r = await run(status === "Returned" ? "return_order" : "cancel_order", { _order: order.id, _restock: goods === "all", _reason: `${status}, ${!took ? "no goods had left" : goods === "all" ? "goods returned to stock" : goods === "none" ? "goods lost or damaged" : "part of the goods returned to stock"}`,
      _refundable: paid > 0 ? Number(amount) : 0, _back: took && goods === "some" ? lines.map((l) => ({ id: l.id, qty: n(back[l.id]) })) : null }, `Order ${status.toLowerCase()}`);
    setBusy(false); if (r.ok) onDone();
  };
  return (
    <Modal open onClose={onClose} title={status === "Returned" ? "Order returned" : "Cancel order"} description="The sale, its commission and anything the customer still owed are cancelled." footer={<><Button variant="ghost" onClick={onClose}>Back</Button><Button disabled={busy || blocked || (took && !goods) || badQty || badAmount} onClick={() => void save()}>Save {word}</Button></>}>
      {blocked && <p role="alert" className="text-sm text-destructive">The customer paid {money(paid)}, so an administrator has to enter the refundable amount.</p>}
      {took && <F label="What happened to the goods? *" hint="Only goods that can be sold again go back to stock, at their original cost."><NativeSelect className="w-full" value={goods} onChange={(e) => setGoods(e.target.value)}><option value="">Choose…</option><option value="all">All can be sold again</option><option value="none">All lost or damaged</option><option value="some">Some can be sold again</option></NativeSelect></F>}
      {goods === "some" && <Grid>{lines.map((l) => <F key={l.id} label={`${name(l.item_id)}: how many of ${num(l.qty)} can be sold again`}><TextIn type="number" value={back[l.id] ?? ""} set={(v) => setBack((p) => ({ ...p, [l.id]: v }))} placeholder="0" /></F>)}</Grid>}
      {paid > 0 && !blocked && <F label="Refundable amount *" hint={`The customer paid ${money(paid)}. Delivery charge on this order: ${money(order.delivery_charge)}. Type what goes back to the customer, 0 if nothing.`}><TextIn type="number" value={amount} set={setAmount} /></F>}
      {(lost > 0 || (paid > 0 && !badAmount)) && <div className="space-y-1 rounded-lg bg-secondary/40 p-3 text-sm">
        {paid > 0 && !badAmount && <><div className="flex justify-between"><span className="text-muted-foreground">Owed to the customer until you refund it</span><span>{money(amount)}</span></div><div className="flex justify-between"><span className="text-muted-foreground">Kept as income, without commission</span><span>{money(paid - Number(amount))}</span></div></>}
        {lost > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Goods lost, at cost (loss on this order)</span><span>{money(-lost)}</span></div>}</div>}
    </Modal>
  );
}

function PayCostDialog({ order, cost, onClose }: { order: Row; cost: { id: string | null; label: string; amount: number }; onClose: () => void }) {
  const run = useRun(); const [w, setW] = useState(""); const [d, setD] = useState(today());
  return <Modal open onClose={onClose} title={`Pay: ${cost.label}`} description={`${money(cost.amount)} for ${order.order_no}. The wallet and what you owe go down together. Profit does not change.`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!w} onClick={async () => { const r = await run("pay_order_cost", { _order: order.id, _cost: cost.id, _wallet: w, _date: d }, "Cost paid"); if (r.ok) onClose(); }}>Save</Button></>}>
    <Grid><F label="Wallet"><WalletSelect value={w} set={setW} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F></Grid></Modal>;
}

function RefundableDialog({ order, onClose }: { order: Row; onClose: () => void }) {
  const run = useRun(); const [a, setA] = useState(String(order.refund_agreed)); const [why, setWhy] = useState(""); const max = Number(order.customer_paid) + Number(order.return_refunds);
  return <Modal open onClose={onClose} title="Change the refundable amount" description={`Already refunded ${money(order.return_refunds)}. The customer paid ${money(max)}. The change stays in the activity log.`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={a === "" || Number(a) < Number(order.return_refunds) || Number(a) > max || why.trim().length < 3} onClick={async () => { const r = await run("set_refundable", { _order: order.id, _amount: Number(a), _reason: why }, "Refundable amount changed"); if (r.ok) onClose(); }}>Save</Button></>}>
    <Grid><F label="Refundable amount"><TextIn type="number" value={a} set={setA} /></F><F label="Reason (required)"><TextIn value={why} set={setWhy} /></F></Grid></Modal>;
}

function PayDialog({ order, kind, onClose }: { order: Row; kind: "receipt" | "cod_settlement" | "refund"; onClose: () => void }) {
  const run = useRun(); const max = kind === "receipt" ? order.total_cod - order.receipts + Number(order.advance_refunds ?? 0) - order.cod_courier_amount : kind === "cod_settlement" ? order.cod_held : order.closed_from ? order.refund_due : order.customer_paid;
  const [w, setW] = useState(""); const [a, setA] = useState(String(max)); const [date, setDate] = useState(today());
  return (
    <Modal open onClose={onClose} title={kind === "receipt" ? "Record customer payment" : kind === "cod_settlement" ? "Courier settled COD" : "Refund customer"} description={`Up to ${money(max)}. The selected wallet ${kind === "refund" ? "decreases" : "increases"}.`} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!w || !(Number(a) > 0)} onClick={async () => { const r = await run("record_order_payment", { _order: order.id, _kind: kind, _wallet: w, _amount: Number(a), _date: date }, "Saved"); if (r.ok) onClose(); }}>Save</Button></>}>
      <Grid cols={3}><F label="Wallet"><WalletSelect value={w} set={setW} /></F><F label="Amount"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={date} set={setDate} /></F></Grid>
    </Modal>
  );
}
