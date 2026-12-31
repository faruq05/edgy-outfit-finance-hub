import { useMemo, useState } from "react";
import { Plus, Download, Settings, ShoppingBag, Wallet, Boxes, Receipt, HandCoins, Percent, Flame, Users, TrendingUp, Landmark, PieChart } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Page, Section, Stats, Stat, DataTable, Modal, F, Grid, TextIn, WalletSelect, Pill, NativeSelect, Button, Input, ConfirmButton, OldNew } from "./kit";
import { money, num, today, useIsAdmin, useRows, useRpcQuery, useRun, useSaveRow, type Row } from "@/lib/v3";
import { yearChoices } from "@/lib/v3-calc";
import { TeamMembers } from "@/components/app/TeamMembers";
import { toCSV, download } from "@/lib/export";
import { DashboardExtrasSection } from "./DashboardExtras";

// ---------------- Customers ----------------
export function CustomersPage() {
  const cust = useRows<Row>("customers", { order: "name", asc: true }); const rec = useRows<Row>("receivables_all", {}); const orders = useRows<Row>("order_summary", {});
  const save = useSaveRow("customers"); const [edit, setEdit] = useState<Row | "new" | null>(null); const [q, setQ] = useState(""); const [open, setOpen] = useState<Row | null>(null);
  const stat = (id: string) => { const o = (orders.data ?? []).filter((x) => x.customer_id === id && x.status !== "Cancelled" && x.status !== "Returned"); return { n: o.length, total: o.reduce((s, x) => s + Number(x.total_cod), 0), owed: (rec.data ?? []).filter((r) => r.customer_id === id).reduce((s, r) => s + Number(r.remaining), 0) }; };
  const run = useRun(); const isAdmin = useIsAdmin();
  const list = (cust.data ?? []).filter((c) => !c.archived_at && !c.voided_at && `${c.name} ${c.phone ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title="Customers" subtitle="Customer details, order history, payments and remaining receivables." actions={<Button onClick={() => setEdit("new")}><Plus className="size-4" /> Add customer</Button>}>
      <Input className="max-w-sm" placeholder="Search name or phone…" value={q} onChange={(e) => setQ(e.target.value)} />
      <DataTable rows={list} loading={cust.isLoading} onRow={setOpen} cols={[{ h: "Customer", cell: (r) => <span className="font-medium">{r.name}</span> }, { h: "Phone", cell: (r) => r.phone ?? "" }, { h: "Address", cell: (r) => r.address ?? "" },
        { h: "Orders", right: true, cell: (r) => stat(r.id).n }, { h: "Total ordered", right: true, cell: (r) => money(stat(r.id).total) }, { h: "Owes", right: true, cell: (r) => { const o = stat(r.id).owed; return o > 0 ? <Pill tone="danger">{money(o)}</Pill> : "—"; } },
        { h: "", cell: (r) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setEdit(r); }}>Edit</Button>{isAdmin && <ConfirmButton label="Delete" variant="destructive" onConfirm={async () => { await run("delete_customer", { _id: r.id }, "Customer deleted"); }}><p className="text-sm text-muted-foreground">Refused while the customer has orders or receivables. Delete those first.</p></ConfirmButton>}</div> }]} />
      {edit && <CustomerDialog row={edit === "new" ? null : edit} save={save} onClose={() => setEdit(null)} />}
      {open && <Modal wide open onClose={() => setOpen(null)} title={open.name} description={`${open.phone ?? ""} ${open.address ?? ""}`}>
        <DataTable rows={(orders.data ?? []).filter((o) => o.customer_id === open.id)} cols={[{ h: "Order", cell: (r) => r.order_no }, { h: "Date", cell: (r) => r.order_date }, { h: "Status", cell: (r) => r.status }, { h: "Total", right: true, cell: (r) => money(r.total_cod) }, { h: "Received", right: true, cell: (r) => money(r.received_total) }, { h: "Owes", right: true, cell: (r) => money(r.receivable) }]} /></Modal>}
    </Page>
  );
}
function CustomerDialog({ row, save, onClose }: { row: Row | null; save: (id: string | undefined, v: Record<string, unknown>) => Promise<boolean>; onClose: () => void }) {
  const [n, setN] = useState(row?.name ?? ""); const [p, setP] = useState(row?.phone ?? ""); const [a, setA] = useState(row?.address ?? "");
  return (<Modal open onClose={onClose} title={row ? "Edit customer" : "Add customer"} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!n.trim()} onClick={async () => { if (await save(row?.id, { name: n.trim(), phone: p.trim() || null, address: a.trim() || null })) onClose(); }}>Save</Button></>}>
    <Grid><F label="Name"><TextIn value={n} set={setN} /></F><F label="Phone"><TextIn value={p} set={setP} /></F></Grid><F label="Address"><TextIn value={a} set={setA} /></F></Modal>);
}

// ---------------- Shareholders ----------------
export function ShareholdersPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const sh = useRows<Row>("shareholder_summary", {}); const inv = useRows<Row>("investments", { order: "created_at" }); const snaps = useRows<Row>("valuation_snapshots", { order: "created_at" });
  const settings = useRows<Row>("business_settings", {}); const val = useRpcQuery<any>("business_valuation"); const saveSh = useSaveRow("shareholders"); const saveSet = useSaveRow("business_settings");
  const [dlg, setDlg] = useState<"inv" | "new" | null>(null); const method = settings.data?.[0]?.ownership_method ?? "unconfirmed"; const v = val.data;
  const net = Number(v?.net_business_value ?? 0);
  return (
    <Page title="Shareholders" subtitle="Ownership, investments and business valuation. Opening investments are historical capital, not new cash." actions={isAdmin ? <><Button variant="outline" onClick={() => setDlg("new")}>Add shareholder</Button><Button onClick={() => setDlg("inv")}><Plus className="size-4" /> New investment</Button></> : undefined}>
      <Stats><Stat label="Total capital invested" value={money((sh.data ?? []).reduce((s, r) => s + Number(r.capital), 0))} /><Stat label="Net Business Value (estimate)" value={money(net)} hint="Total assets − total liabilities" /><Stat label="Total assets" value={money(v?.total_assets)} /><Stat label="Total liabilities" value={money(v?.total_liabilities)} /></Stats>
      <Tabs defaultValue="list"><TabsList><TabsTrigger value="list">Shareholders</TabsTrigger><TabsTrigger value="inv">Investments</TabsTrigger><TabsTrigger value="val">Valuation</TabsTrigger></TabsList>
        <TabsContent value="list" className="space-y-3">
          <DataTable rows={sh.data ?? []} cols={[{ h: "Shareholder", cell: (r) => <span className="font-medium">{r.name}</span> }, { h: "Capital invested", right: true, cell: (r) => money(r.capital) }, { h: "Ownership %", right: true, cell: (r) => r.ownership_pct == null ? "—" : `${num(r.ownership_pct)}%` }, { h: "Capital ratio %", right: true, cell: (r) => `${num(r.capital_ratio_pct)}%` },
            { h: "Share of value", right: true, cell: (r) => r.ownership_pct == null ? "—" : money(net * Number(r.ownership_pct) / 100) }, { h: "", cell: (r) => isAdmin ? <Button size="sm" variant="ghost" onClick={async () => { const p = prompt(`Recorded ownership % for ${r.name}`, String(r.recorded_pct ?? "")); if (p !== null && p !== "") await saveSh(r.id, { ownership_pct: Number(p) }); }}>Set %</Button> : null }]} />
          <div className="rounded-lg border border-border bg-card/60 p-3 text-sm space-y-2">
            <p><b>Ownership method:</b> {method === "unconfirmed" ? "not confirmed yet. Recorded percentages are kept as entered and never change automatically." : method === "shares" ? "issued shares." : "capital-contribution ratio."}</p>
            <p className="text-muted-foreground">A cash contribution alone does not define legal ownership. Confirm the method before percentages are recalculated automatically.</p>
            {isAdmin && <NativeSelect value={method} onChange={async (e) => { if (confirm("Change how ownership percentages are worked out?")) await saveSet("1" as never, { ownership_method: e.target.value }); }}><option value="unconfirmed">Not confirmed (keep recorded %)</option><option value="shares">Issued shares</option><option value="capital_ratio">Capital contribution ratio</option></NativeSelect>}
          </div>
        </TabsContent>
        <TabsContent value="inv"><DataTable rows={inv.data ?? []} cols={[{ h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.inv_date }, { h: "Shareholder", cell: (r) => (sh.data ?? []).find((s) => s.id === r.shareholder_id)?.name ?? "—" }, { h: "Type", cell: (r) => <Pill tone={r.voided_at ? "danger" : r.entry_type === "opening" ? "info" : "success"}>{r.voided_at ? "Void" : r.entry_type === "opening" ? "Opening (historical)" : "New investment"}</Pill> }, { h: "Amount", right: true, cell: (r) => money(r.amount) },
          { h: "", cell: (r) => !isAdmin || r.voided_at ? null : r.entry_type === "opening" ? <Button size="sm" variant="outline" onClick={async () => { const a = prompt("Corrected opening amount (BDT)", String(r.amount)); if (!a) return; const why = prompt("Reason for this correction (required)"); if (!why || why.trim().length < 3) return; await run("correct_opening_investment", { _id: r.id, _amount: Number(a), _reason: why }, "Opening investment corrected"); }}>Correct</Button> : <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_investment", { _id: r.id, _reason: w }, "Investment deleted and reversed"); }}><p className="text-sm text-muted-foreground">Reverses the wallet receipt and the capital it added.</p></ConfirmButton> }]} /></TabsContent>
        <TabsContent value="val" className="space-y-3">
          <p className="text-sm text-muted-foreground">{String(v?.note ?? "Estimate based on recorded assets and liabilities, not a guaranteed market price.")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border p-3 text-sm space-y-1"><div className="font-medium">Assets</div>{([["Settled wallet cash", "settled_cash"], ["Product inventory", "product_inventory"], ["Accessories inventory", "accessory_inventory"], ["DTF inventory", "dtf_inventory"], ["Fixed assets", "fixed_assets"], ["Receivables", "receivables"], ["COD held by couriers", "cod_held"], ["Total assets", "total_assets"]] as const).map(([l, k]) => <div key={k} className="flex justify-between"><span className="text-muted-foreground">{l}</span><span>{money(v?.[k])}</span></div>)}</div>
            <div className="rounded-lg border border-border p-3 text-sm space-y-1"><div className="font-medium">Liabilities</div>{([["Supplier and other payables", "supplier_and_other_payables"], ["Loans to repay", "loans_to_repay"], ["Unpaid commission", "unpaid_commission"], ["Total liabilities", "total_liabilities"]] as const).map(([l, k]) => <div key={k} className="flex justify-between"><span className="text-muted-foreground">{l}</span><span>{money(v?.[k])}</span></div>)}<div className="flex justify-between border-t border-border pt-1 font-semibold"><span>Net Business Value</span><span>{money(net)}</span></div></div>
          </div>
          <Section title="Valuation history" actions={isAdmin ? <Button size="sm" variant="outline" onClick={() => void run("take_valuation_snapshot", { _note: "Manual snapshot", _source: "manual" }, "Snapshot saved")}>Save snapshot now</Button> : undefined}>
            <DataTable rows={snaps.data ?? []} empty="No snapshots yet. One is saved automatically on the 1st of each month." cols={[{ h: "Date", cell: (r) => r.snap_date }, { h: "Source", cell: (r) => r.source }, { h: "Total assets", right: true, cell: (r) => money(r.data.total_assets) }, { h: "Liabilities", right: true, cell: (r) => money(r.data.total_liabilities) }, { h: "Net value", right: true, cell: (r) => money(r.data.net_business_value) }]} /></Section>
        </TabsContent></Tabs>
      {dlg === "inv" && <InvestDialog shareholders={sh.data ?? []} onClose={() => setDlg(null)} />}
      {dlg === "new" && <NewShareholder onClose={() => setDlg(null)} />}
    </Page>
  );
}
function NewShareholder({ onClose }: { onClose: () => void }) {
  const run = useRun(); const [n, setN] = useState(""); const [p, setP] = useState(""); const [type, setType] = useState<"old" | "new">("old"); const [a, setA] = useState(""); const [w, setW] = useState(""); const [d, setD] = useState(today()); const old = type === "old";
  const bad = !n.trim() || Number(p) < 0 || Number(p) > 100 || Number(a) < 0 || (!old && !(Number(a) > 0 && w));
  return <Modal open onClose={onClose} title="Add shareholder" description="OLD = invested before you started the system: no cash moves. NEW = the money comes in now: the wallet goes up." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={bad} onClick={async () => { const r = await run("add_shareholder", { _name: n.trim(), _pct: p === "" ? null : Number(p), _type: type, _amount: Number(a || 0), _date: d, _wallet: old ? null : w }, "Shareholder saved"); if (r.ok) onClose(); }}>Save</Button></>}>
    <OldNew value={type} set={setType} oldText="OLD (already invested)" newText="NEW (money received now)" />
    <Grid><F label="Name *"><TextIn value={n} set={setN} /></F><F label="Ownership %"><TextIn type="number" value={p} set={setP} /></F><F label={old ? "Investment (BDT)" : "Investment (BDT) *"}><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F></Grid>
    <fieldset disabled={old} className={old ? "opacity-60" : ""}><F label="Received into wallet" hint={old ? "OLD never moves cash" : "Mandatory for NEW"}><WalletSelect value={old ? "" : w} set={setW} /></F></fieldset></Modal>;
}
function InvestDialog({ shareholders, onClose }: { shareholders: Row[]; onClose: () => void }) {
  const run = useRun(); const [s, setS] = useState(""); const [a, setA] = useState(""); const [w, setW] = useState(""); const [d, setD] = useState(today());
  return (<Modal open onClose={onClose} title="New investment received" description="Money actually received: the wallet and shareholder capital increase. It is not sales income or profit, and ownership percentages are not changed automatically." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!s || !w || !(Number(a) > 0)} onClick={async () => { const r = await run("post_investment", { _shareholder: s, _type: "new", _amount: Number(a), _date: d, _wallet: w, _note: null }, "Investment saved"); if (r.ok) onClose(); }}>Save</Button></>}>
    <Grid><F label="Shareholder"><NativeSelect className="w-full" value={s} onChange={(e) => setS(e.target.value)}><option value="">Choose…</option>{shareholders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect></F><F label="Receiving wallet"><WalletSelect value={w} set={setW} /></F><F label="Amount"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F></Grid></Modal>);
}

// ---------------- Dashboard ----------------
const DASH_KEY = "edgy-v3-dashboard-sections-v1";
const DASH_SECTIONS = [
  { id: "overview", title: "Business overview" },
  { id: "financial", title: "Financial overview" },
  { id: "assets", title: "Assets and liabilities" },
  { id: "inventory", title: "Inventory" },
  { id: "commission", title: "Commission and special tracking" },
  { id: "analytics", title: "Business analytics (monthly sales, net profit, cash by account)" },
  { id: "deadlines", title: "Upcoming deadlines" },
  { id: "quick", title: "Quick actions" },
] as const;
type DashId = (typeof DASH_SECTIONS)[number]["id"];
function useDashSections() {
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(DASH_KEY) ?? "{}"); } catch { return {}; } });
  const isOn = (id: DashId) => prefs[id] !== false;
  const setOn = (id: DashId, on: boolean) => { const next = { ...prefs, [id]: on }; setPrefs(next); try { localStorage.setItem(DASH_KEY, JSON.stringify(next)); } catch { /* this visit only */ } };
  return { isOn, setOn };
}
function DashboardCards() {
  const [year, setYear] = useState(new Date().getFullYear()); const d = useRpcQuery<any>("dashboard_summary", { _year: year });
  const { isOn, setOn } = useDashSections();
  const x = d.data; const b = x?.business ?? {}; const f = x?.financial ?? {}; const al = x?.assets_liabilities ?? {}; const inv = x?.inventory ?? {}; const c = x?.commission ?? {}; const h = x?.heat_press ?? {};
  return (
    <Page title="Dashboard" subtitle="Every figure is calculated from saved records. Nothing here is typed in by hand." actions={
      <div className="flex items-center gap-2">
        <NativeSelect value={year} onChange={(e) => setYear(Number(e.target.value))}>{yearChoices(new Date().getFullYear()).map((y) => <option key={y}>{y}</option>)}</NativeSelect>
        <Dialog>
          <DialogTrigger asChild><Button variant="outline" size="icon" aria-label="Customise dashboard sections" title="Customise dashboard sections"><Settings className="h-4 w-4" /></Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Dashboard sections</DialogTitle><DialogDescription>Choose which sections appear. Hiding a section does not change any record.</DialogDescription></DialogHeader>
            <ul className="space-y-2">{DASH_SECTIONS.map((m) => <li key={m.id} className="flex items-center justify-between gap-3"><span className="text-sm">{m.title}</span><Switch checked={isOn(m.id)} onCheckedChange={(v) => setOn(m.id, v)} aria-label={`Show ${m.title}`} /></li>)}</ul>
          </DialogContent>
        </Dialog>
      </div>}>
      {d.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {isOn("overview") && <Section title="Business overview"><Stats><Stat label="Active products" value={b.active_products ?? 0} hint={`${b.inactive_products ?? 0} inactive`} icon={Boxes} to="/products" /><Stat label="Customers" value={b.customers ?? 0} icon={Users} to="/customers" /><Stat label="Total orders" value={b.total_orders ?? 0} icon={ShoppingBag} to="/orders" /><Stat label={`Sales ${x?.year ?? ""}`} value={money(b.sales_this_year)} icon={TrendingUp} to="/orders" /><Stat label="Delivered orders" value={b.delivered_orders ?? 0} icon={ShoppingBag} to="/orders" /><Stat label="Pending orders" value={b.pending_orders ?? 0} hint={`${b.returned_orders ?? 0} returned`} icon={ShoppingBag} to="/orders" /></Stats></Section>}
      {isOn("financial") && <Section title="Financial overview"><Stats><Stat label="Settled cash" value={money(f.settled_cash)} icon={Wallet} to="/accounts" /><Stat label="Receivables" value={money(f.receivables)} icon={HandCoins} to="/dues" /><Stat label="COD held by couriers" value={money(f.cod_held)} icon={Wallet} to="/accounts" /><Stat label="Payables" value={money(f.payables)} icon={HandCoins} to="/dues" /><Stat label={`Expenses ${x?.year ?? ""}`} value={money(f.expenses_this_year)} icon={Receipt} to="/expenses" /><Stat label={`Gross Profit ${x?.year ?? ""}`} value={money(f.gross_profit_this_year)} icon={TrendingUp} to="/reports" /><Stat label={`Net Profit ${x?.year ?? ""}`} value={money(f.net_profit_this_year)} icon={PieChart} to="/reports" tone={Number(f.net_profit_this_year) < 0 ? "bad" : "good"} /><Stat label="All-time Net Profit" value={money(f.net_profit_all_time)} icon={PieChart} to="/reports" /></Stats></Section>}
      {isOn("assets") && <Section title="Assets and liabilities"><Stats><Stat label="Total assets" value={money(al.total_assets)} icon={Landmark} to="/reports" /><Stat label="Fixed asset value" value={money(al.fixed_assets)} icon={Landmark} to="/assets" /><Stat label="Total liabilities" value={money(al.total_liabilities)} icon={HandCoins} to="/dues" /><Stat label="Estimated business valuation" value={money(al.business_valuation)} hint="Estimate from recorded assets and liabilities" icon={Landmark} to="/shareholders" /></Stats></Section>}
      {isOn("inventory") && <Section title="Inventory"><Stats>{(["product", "dtf", "accessory"] as const).map((m) => <Stat key={m} label={`${m === "product" ? "Product" : m === "dtf" ? "DTF" : "Accessories"} inventory`} value={money(inv[m]?.value)} hint={`${num(inv[m]?.qty)} in stock`} icon={Boxes} to={m === "product" ? "/products" : m === "dtf" ? "/dtf" : "/accessories"} />)}</Stats></Section>}
      {isOn("commission") && <Section title="Commission and special tracking"><Stats><Stat label="Commission earned" value={money(c.earned)} icon={Percent} to="/commission" /><Stat label="Commission paid" value={money(c.paid)} icon={Percent} to="/commission" /><Stat label="Commission outstanding" value={money(c.outstanding)} icon={Percent} to="/commission" /><Stat label="Heat press total" value={money(h.total)} hint={`${h.orders ?? 0} orders, separate from expenses`} icon={Flame} to="/orders" /></Stats></Section>}
      <DashboardExtrasSection year={year} show={{ analytics: isOn("analytics"), deadlines: isOn("deadlines"), quick: isOn("quick") }} />
    </Page>
  );
}
export function DashboardPage() { return <DashboardCards />; }

// ---------------- Reports ----------------
const bucket = (d: string, g: string) => g === "year" ? d.slice(0, 4) : g === "month" ? d.slice(0, 7) : d;
export function ReportsPage() {
  const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [g, setG] = useState("month");
  const orders = useRows<Row>("order_summary", {}); const bal = useRows<Row>("wallet_balances", {}); const tx = useRows<Row>("wallet_txns", { order: "txn_date" }); const stock = useRows<Row>("stock_item_summary", { order: "name", asc: true }); const entries = useRows<Row>("stock_entries", {});
  const rec = useRows<Row>("receivables_all", {}); const pay = useRows<Row>("payables_summary", {}); const com = useRows<Row>("commission_summary", {}); const exp = useRows<Row>("expenses", {}); const sh = useRows<Row>("shareholder_summary", {}); const snaps = useRows<Row>("valuation_snapshots", { order: "snap_date" });
  const inR = (d: string) => (!from || d >= from) && (!to || d <= to);
  const sales = (orders.data ?? []).filter((o) => o.is_sale && inR(o.order_date));
  const byPeriod = useMemo(() => { const m = new Map<string, { n: number; cod: number; gross: number; comm: number; net: number; heat: number }>(); for (const o of sales) { const k = bucket(o.order_date, g); const r = m.get(k) ?? { n: 0, cod: 0, gross: 0, comm: 0, net: 0, heat: 0 }; r.n++; r.cod += +o.total_cod; r.gross += +o.gross_profit; r.comm += +o.commission_earned; r.net += +o.net_profit; r.heat += +o.heat_press_amount; m.set(k, r); } return [...m.entries()].sort().reverse(); }, [sales, g]);
  const expCat = useMemo(() => { const m = new Map<string, number>(); for (const e of (exp.data ?? []).filter((e) => !e.voided_at && inR(e.expense_date))) m.set(e.category, (m.get(e.category) ?? 0) + +e.amount); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [exp.data, from, to]);
  const wName = (id: string) => (bal.data ?? []).find((b) => b.wallet_id === id)?.name ?? "";
  return (
    <Page title="Reports" subtitle="Sales, stock, cash, dues, commission, expenses and valuation, all from saved records." actions={<div className="flex items-center gap-2"><Input type="date" className="h-9 w-36" value={from} onChange={(e) => setFrom(e.target.value)} /><span className="text-xs text-muted-foreground">to</span><Input type="date" className="h-9 w-36" value={to} onChange={(e) => setTo(e.target.value)} /></div>}>
      <Tabs defaultValue="sales"><TabsList className="flex-wrap h-auto">{([["sales", "Sales & profit"], ["cash", "Cash"], ["stock", "Stock"], ["dues", "Dues"], ["commission", "Commission"], ["expenses", "Expenses"], ["share", "Shareholders"]] as [string, string][]).map(([v, l]) => <TabsTrigger key={v} value={v}>{l}</TabsTrigger>)}</TabsList>
        <TabsContent value="sales" className="space-y-3">
          <div className="flex gap-2">{["day", "month", "year"].map((x) => <Button key={x} size="sm" variant={g === x ? "default" : "outline"} onClick={() => setG(x)}>By {x}</Button>)}<Button size="sm" variant="ghost" onClick={() => download("sales-report.csv", toCSV(["Period", "Orders", "Total COD", "Gross profit", "Commission", "Net profit", "Heat press"], byPeriod.map(([k, r]) => [k, r.n, r.cod, r.gross, r.comm, r.net, r.heat])), "text/csv")}><Download className="size-4" /> CSV</Button></div>
          <DataTable rows={byPeriod.map(([k, r]) => ({ id: k, k, ...r }))} cols={[{ h: "Period", cell: (r) => r.k }, { h: "Orders", right: true, cell: (r) => r.n }, { h: "Total COD", right: true, cell: (r) => money(r.cod) }, { h: "Gross profit", right: true, cell: (r) => money(r.gross) }, { h: "Commission", right: true, cell: (r) => money(r.comm) }, { h: "Net profit", right: true, cell: (r) => money(r.net) }, { h: "Heat press", right: true, cell: (r) => money(r.heat) }]} />
          <Section title="Order-level profit"><DataTable rows={sales} cols={[{ h: "Order", cell: (r) => r.order_no }, { h: "Date", cell: (r) => r.order_date }, { h: "Customer", cell: (r) => r.customer_name }, { h: "COD", right: true, cell: (r) => money(r.total_cod) }, { h: "Product cost", right: true, cell: (r) => money(r.goods_cost) }, { h: "Accessories", right: true, cell: (r) => money(r.accessory_cost) }, { h: "DTF", right: true, cell: (r) => money(r.dtf_cost) }, { h: "Courier", right: true, cell: (r) => money(r.courier_cost) }, { h: "Design / printing (old)", right: true, hide: !sales.some((o) => Number(o.design_cost) + Number(o.printing_cost) > 0), cell: (r) => money(Number(r.design_cost) + Number(r.printing_cost)) }, { h: "Heat press", right: true, cell: (r) => money(r.heat_press_amount) }, { h: "Other", right: true, cell: (r) => money(r.other_costs) }, { h: "Gross", right: true, cell: (r) => money(r.gross_profit) }, { h: "Commission", right: true, cell: (r) => money(r.commission_earned) }, { h: "Net", right: true, cell: (r) => money(r.net_profit) }]} /></Section>
        </TabsContent>
        <TabsContent value="cash" className="space-y-3"><DataTable rows={(bal.data ?? []).map((b) => ({ ...b, id: b.wallet_id }))} cols={[{ h: "Wallet", cell: (r) => r.name }, { h: "Opening", right: true, cell: (r) => money(r.opening_balance) }, { h: "Received", right: true, cell: (r) => money(r.money_in) }, { h: "Paid", right: true, cell: (r) => money(r.money_out) }, { h: "Transfers in", right: true, cell: (r) => money(r.transfers_in) }, { h: "Transfers out", right: true, cell: (r) => money(r.transfers_out) }, { h: "Corrections / reversals", right: true, cell: (r) => money(r.corrections) }, { h: "Closing", right: true, cell: (r) => money(r.balance) }]} />
          <Section title="Wallet transactions"><DataTable rows={(tx.data ?? []).filter((t) => inR(t.txn_date)).reverse().slice(0, 500)} cols={[{ h: "Date", cell: (r) => r.txn_date }, { h: "Txn", cell: (r) => r.txn_no }, { h: "Wallet", cell: (r) => wName(r.wallet_id) }, { h: "Type", cell: (r) => r.kind.replaceAll("_", " ") }, { h: "In", right: true, cell: (r) => r.direction === "in" ? money(r.amount) : "" }, { h: "Out", right: true, cell: (r) => r.direction === "out" ? money(r.amount) : "" }, { h: "Note", cell: (r) => r.note ?? "" }]} /></Section></TabsContent>
        <TabsContent value="stock" className="space-y-3"><DataTable rows={stock.data ?? []} cols={[{ h: "Module", cell: (r) => r.module }, { h: "Item", cell: (r) => r.name }, { h: "Available", right: true, cell: (r) => <>{num(r.qty_on_hand)} {r.is_low && r.is_active && <Pill tone="warning">Low</Pill>}</> }, { h: "Value", right: true, cell: (r) => money(r.stock_value) }, { h: "Old added", right: true, cell: (r) => num(r.qty_old_added) }, { h: "New added", right: true, cell: (r) => num(r.qty_new_added) }, { h: "Used in orders", right: true, cell: (r) => num(r.qty_used) }]} />
          <Section title="Old / New additions"><DataTable rows={(entries.data ?? []).filter((e) => inR(e.entry_date))} cols={[{ h: "Date", cell: (r) => r.entry_date }, { h: "Item", cell: (r) => (stock.data ?? []).find((s) => s.id === r.item_id)?.name }, { h: "Type", cell: (r) => r.voided_at ? "Void" : r.entry_type }, { h: "Qty", right: true, cell: (r) => num(r.qty) }, { h: "Value", right: true, cell: (r) => money(r.total_cost) }]} /></Section></TabsContent>
        <TabsContent value="dues" className="space-y-3"><Section title="Receivables by customer"><DataTable rows={(rec.data ?? []).filter((r) => Number(r.remaining) > 0)} cols={[{ h: "Customer", cell: (r) => r.customer_name }, { h: "Ref", cell: (r) => r.reference }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) }, { h: "Status", cell: (r) => r.status }]} /></Section>
          <Section title="Payables by supplier / person"><DataTable rows={(pay.data ?? []).filter((r) => !r.voided_at && Number(r.remaining) > 0)} cols={[{ h: "Person / supplier", cell: (r) => r.party_name }, { h: "Type", cell: (r) => r.kind }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) }, { h: "Status", cell: (r) => r.status }]} /></Section></TabsContent>
        <TabsContent value="commission"><DataTable rows={com.data ?? []} cols={[{ h: "Person", cell: (r) => `${r.name} (${r.code})` }, { h: "Earned", right: true, cell: (r) => money(r.earned) }, { h: "Paid", right: true, cell: (r) => money(r.paid) }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) }]} /></TabsContent>
        <TabsContent value="expenses"><DataTable rows={expCat.map(([k, v]) => ({ id: k, k, v }))} cols={[{ h: "Category", cell: (r) => r.k }, { h: "Total", right: true, cell: (r) => money(r.v) }]} /></TabsContent>
        <TabsContent value="share" className="space-y-3"><DataTable rows={sh.data ?? []} cols={[{ h: "Shareholder", cell: (r) => r.name }, { h: "Capital", right: true, cell: (r) => money(r.capital) }, { h: "Ownership %", right: true, cell: (r) => r.ownership_pct == null ? "—" : `${num(r.ownership_pct)}%` }]} />
          <Section title="Valuation history"><DataTable rows={snaps.data ?? []} cols={[{ h: "Date", cell: (r) => r.snap_date }, { h: "Net value", right: true, cell: (r) => money(r.data.net_business_value) }]} /></Section></TabsContent>
      </Tabs>
    </Page>
  );
}

// ---------------- Settings ----------------
export function SettingsPageV3() {
  const isAdmin = useIsAdmin(); const run = useRun(); const wallets = useRows<Row>("wallets", { order: "sort", asc: true }); const cats = useRows<Row>("expense_categories", { order: "sort", asc: true }); const set = useRows<Row>("business_settings", {});
  const saveW = useSaveRow("wallets"); const saveC = useSaveRow("expense_categories"); const saveS = useSaveRow("business_settings"); const [nw, setNw] = useState(""); const [nc, setNc] = useState(""); const s = set.data?.[0];
  return (
    <Page title="Settings" subtitle="Wallets, cost types, stock setup and general settings.">
      {!isAdmin && <p className="text-sm text-muted-foreground">Only administrators can change settings.</p>}
      <Tabs defaultValue="wallets"><TabsList><TabsTrigger value="wallets">Wallets</TabsTrigger><TabsTrigger value="cats">Expense categories</TabsTrigger><TabsTrigger value="general">General</TabsTrigger>{isAdmin && <TabsTrigger value="team">Team</TabsTrigger>}</TabsList>
        <TabsContent value="wallets" className="space-y-3">
          <DataTable rows={wallets.data ?? []} cols={[{ h: "Wallet", cell: (r) => r.name }, { h: "Type", cell: (r) => r.kind }, { h: "Opening balance", right: true, cell: (r) => money(r.opening_balance) }, { h: "Active", cell: (r) => <Pill tone={r.is_active ? "success" : "neutral"}>{r.is_active ? "Active" : "Inactive"}</Pill> },
            { h: "", cell: (r) => isAdmin ? <div className="flex gap-1"><ConfirmButton label="Delete" variant="destructive" onConfirm={async () => { await run("delete_wallet", { _id: r.id }, "Wallet deleted"); }}><p className="text-sm text-muted-foreground">Only possible when the wallet has no transactions. Otherwise deactivate it.</p></ConfirmButton><Button size="sm" variant="ghost" onClick={async () => { const v = prompt(`Opening balance for ${r.name}`, String(r.opening_balance)); if (v !== null && v !== "" && !isNaN(Number(v))) await saveW(r.id, { opening_balance: Number(v) }); }}>Opening balance</Button><Button size="sm" variant="ghost" onClick={() => void saveW(r.id, { is_active: !r.is_active })}>{r.is_active ? "Deactivate" : "Activate"}</Button></div> : null }]} />
          {isAdmin && <div className="flex gap-2"><Input className="max-w-xs" placeholder="New wallet name (bank, bKash 2…)" value={nw} onChange={(e) => setNw(e.target.value)} /><Button disabled={!nw.trim()} onClick={async () => { if (await saveW(undefined, { name: nw.trim(), sort: (wallets.data?.length ?? 0) + 1 })) setNw(""); }}>Add wallet</Button></div>}
          <p className="text-xs text-muted-foreground">Opening balances are starting balances, not sales income. Later changes should use Cash & Accounts, Manual correction so they are logged with a reason.</p>
        </TabsContent>
        <TabsContent value="cats" className="space-y-3"><DataTable rows={cats.data ?? []} cols={[{ h: "Category", cell: (r) => r.name }, { h: "Active", cell: (r) => <Pill tone={r.is_active ? "success" : "neutral"}>{r.is_active ? "Active" : "Inactive"}</Pill> }, { h: "", cell: (r) => isAdmin ? <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => void saveC(r.id, { is_active: !r.is_active })}>{r.is_active ? "Deactivate" : "Activate"}</Button><ConfirmButton label="Delete" variant="destructive" onConfirm={async () => { await run("delete_expense_category", { _id: r.id }, "Category deleted"); }}><p className="text-sm text-muted-foreground">Only possible when no expense uses this category.</p></ConfirmButton></div> : null }]} />
          {isAdmin && <div className="flex gap-2"><Input className="max-w-xs" placeholder="New category" value={nc} onChange={(e) => setNc(e.target.value)} /><Button disabled={!nc.trim()} onClick={async () => { if (await saveC(undefined, { name: nc.trim(), sort: (cats.data?.length ?? 0) + 1 })) setNc(""); }}>Add</Button></div>}</TabsContent>
        <TabsContent value="general" className="space-y-3">{s && <div className="grid max-w-md gap-3"><F label="Business name"><TextIn defaultValue={s.business_name} value={s.business_name} set={() => undefined} disabled /></F>
          <F label="Default low-stock level" hint="Used by items without their own level"><Input type="number" disabled={!isAdmin} defaultValue={s.low_stock_default} onBlur={(e) => void saveS("1" as never, { low_stock_default: Number(e.target.value) })} /></F>
          <p className="text-xs text-muted-foreground">Commission rates are set per person under Commission. Stock items are set up under Products, Accessories and DTF.</p></div>}</TabsContent>
        {isAdmin && <TabsContent value="team"><TeamMembers /></TabsContent>}
      </Tabs>
    </Page>
  );
}
