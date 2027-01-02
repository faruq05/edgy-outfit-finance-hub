// Dashboard in the V2 style: numbered groups, one icon card per figure, graphs, and every card or block can be shown or hidden.
import { useState } from "react";
import { Banknote, Boxes, CheckCircle2, Clock, Contact, Flame, HandCoins, Landmark, Package, Percent, Printer, Receipt, Settings, Shirt, ShoppingBag, TrendingUp, Truck, Undo2, Users, Wallet, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Button, NativeSelect, Stat } from "./kit";
import { money, num, useRpcQuery, today } from "@/lib/v3";
import { yearChoices } from "@/lib/v3-calc";
import { CashByAccount, Deadlines, LowStock, MonthlyAnalytics, QuickActions } from "./DashboardExtras";

type D = any;
interface Tile { id: string; label: string; hint: string | ((d: D) => string); icon: LucideIcon; to: string; hash?: string; value: (d: D) => string; tone?: (d: D) => "good" | "bad" | undefined }
const inv = (d: D, m: string) => d.inventory?.[m] ?? { value: 0, qty: 0 };
const sign = (v: unknown) => (Number(v) < 0 ? "bad" as const : Number(v) > 0 ? "good" as const : undefined);

const GROUPS: { title: string; tiles: Tile[] }[] = [
  { title: "01. Business Overview", tiles: [
    { id: "products", label: "Products", hint: "Active and inactive items", icon: Shirt, to: "/products", value: (d) => `${num(d.business.active_products)} active · ${num(d.business.inactive_products)} inactive` },
    { id: "customers", label: "Total Customers", hint: "Customer list", icon: Contact, to: "/customers", value: (d) => num(d.business.customers) },
    { id: "orders", label: "Total Orders", hint: "Without cancelled and returned", icon: ShoppingBag, to: "/orders", value: (d) => num(d.business.total_orders) },
    { id: "sales", label: "Sales This Year", hint: "Confirmed and delivered orders", icon: TrendingUp, to: "/reports", value: (d) => money(d.business.sales_this_year) },
    { id: "delivered", label: "Delivered Orders", hint: "Goods with the customer", icon: CheckCircle2, to: "/orders", value: (d) => num(d.business.delivered_orders) },
    { id: "pending", label: "Pending Orders", hint: "Draft and confirmed", icon: Clock, to: "/orders", value: (d) => num(d.business.pending_orders) },
    { id: "returned", label: "Returned Orders", hint: "Not sales; losses are in profit", icon: Undo2, to: "/orders", value: (d) => num(d.business.returned_orders) },
  ] },
  { title: "02. Financial Overview", tiles: [
    { id: "cash", label: "Total Cash", hint: "Sum of all wallets", icon: Wallet, to: "/accounts", value: (d) => money(d.financial.settled_cash) },
    { id: "receivable", label: "Accounts Receivable", hint: "Money people owe you", icon: HandCoins, to: "/dues", value: (d) => money(d.financial.receivables) },
    { id: "payables", label: "Accounts Payable", hint: "Money you owe", icon: Banknote, to: "/dues", value: (d) => money(d.financial.payables) },
    { id: "cod", label: "COD Held by Couriers", hint: "Not cash until settled", icon: Truck, to: "/orders", value: (d) => money(d.financial.cod_held) },
    { id: "expenses", label: "Expenses This Year", hint: "Business expenses", icon: Receipt, to: "/expenses", value: (d) => money(d.financial.expenses_this_year) },
    { id: "gross_profit", label: "Gross Profit", hint: "Selected year, with losses on returns", icon: TrendingUp, to: "/reports", value: (d) => money(d.financial.gross_profit_this_year), tone: (d) => sign(d.financial.gross_profit_this_year) },
    { id: "net_profit", label: "Net Profit", hint: "Selected year, after commission", icon: TrendingUp, to: "/reports", value: (d) => money(d.financial.net_profit_this_year), tone: (d) => sign(d.financial.net_profit_this_year) },
    { id: "alltime_net", label: "All-Time Net Profit", hint: "Since the first order", icon: TrendingUp, to: "/reports", value: (d) => money(d.financial.net_profit_all_time), tone: (d) => sign(d.financial.net_profit_all_time) },
    { id: "heat_press", label: "Heat Press", hint: (d) => `${num(d.heat_press.orders)} ${Number(d.heat_press.orders) === 1 ? "order" : "orders"} · not an expense`, icon: Flame, to: "/reports", hash: "heat", value: (d) => money(d.heat_press.total) },
  ] },
  { title: "03. Assets & Liabilities", tiles: [
    { id: "total_assets", label: "Total Assets", hint: "Cash + stock (incl. undelivered) + assets + receivables", icon: Landmark, to: "/shareholders", value: (d) => money(d.assets_liabilities.total_assets) },
    { id: "assets", label: "Fixed Assets", hint: "Active assets only", icon: Landmark, to: "/assets", value: (d) => money(d.assets_liabilities.fixed_assets) },
    { id: "total_liabilities", label: "Total Liabilities", hint: "Payables, loans, commission, refunds and order costs due", icon: Receipt, to: "/dues", value: (d) => money(d.assets_liabilities.total_liabilities) },
    { id: "valuation", label: "Business Valuation", hint: "Total assets − total liabilities", icon: Users, to: "/shareholders", value: (d) => money(d.assets_liabilities.business_valuation) },
  ] },
  { title: "04. Inventory Overview", tiles: [
    { id: "inventory", label: "Product Inventory Value", hint: "Stock × average cost", icon: Boxes, to: "/products", value: (d) => money(inv(d, "product").value) },
    { id: "dtf", label: "DTF Inventory Value", hint: "Stock × average cost", icon: Printer, to: "/dtf", value: (d) => money(inv(d, "dtf").value) },
    { id: "accessories", label: "Accessories Inventory Value", hint: "Stock × average cost", icon: Package, to: "/accessories", value: (d) => money(inv(d, "accessory").value) },
  ] },
  { title: "05. Commission Overview", tiles: [
    { id: "commission_earned", label: "Commission Earned", hint: "On confirmed and delivered orders", icon: Percent, to: "/commission", value: (d) => money(d.commission.earned) },
    { id: "commission_paid", label: "Commission Paid", hint: "Paid from wallets", icon: Percent, to: "/commission", value: (d) => money(d.commission.paid) },
    { id: "commission_due", label: "Commission Outstanding", hint: "Earned minus paid", icon: Percent, to: "/commission", value: (d) => money(d.commission.outstanding) },
  ] },
];
const BLOCKS = [
  { id: "chart_sales", label: "Graph: sales and net profit by month" }, { id: "chart_cash", label: "Graph: cash by account" },
  { id: "low_stock", label: "Low stock list" }, { id: "deadlines", label: "Upcoming deadlines" }, { id: "quick", label: "Quick actions" },
];
const ALL = [...GROUPS.map((g) => ({ title: g.title, rows: g.tiles.map((t) => ({ id: t.id, label: t.label })) })), { title: "Graphs and lists", rows: BLOCKS }];

const KEY = "edgy-v3-dashboard-cards-v2";
/** Which cards show on this device. Hiding a card never changes a record. */
function useVisible() {
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } });
  const save = (next: Record<string, boolean>) => { setPrefs(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* this visit only */ } };
  return { isOn: (id: string) => prefs[id] !== false, setOn: (ids: string[], on: boolean) => save({ ...prefs, ...Object.fromEntries(ids.map((i) => [i, on])) }) };
}

function Customise({ isOn, setOn }: ReturnType<typeof useVisible>) {
  const every = ALL.flatMap((g) => g.rows.map((r) => r.id));
  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="outline" size="icon" aria-label="Customise dashboard" title="Customise dashboard"><Settings className="size-4" /></Button></DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Customise dashboard</DialogTitle><DialogDescription>Choose what to show or hide. Hiding a card does not change any record.</DialogDescription></DialogHeader>
        <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setOn(every, true)}>Show all</Button><Button size="sm" variant="outline" onClick={() => setOn(every, false)}>Hide all</Button></div>
        {ALL.map((g) => <div key={g.title} className="space-y-2">
          <h3 className="text-sm font-semibold">{g.title}</h3>
          <ul className="space-y-2">{g.rows.map((r) => <li key={r.id} className="flex items-center justify-between gap-3"><span className="text-sm text-muted-foreground">{r.label}</span><Switch checked={isOn(r.id)} onCheckedChange={(v) => setOn([r.id], v)} aria-label={`Show ${r.label}`} /></li>)}</ul>
        </div>)}
      </DialogContent>
    </Dialog>
  );
}

export function DashboardPage() {
  const now = new Date(); const [year, setYear] = useState(Number(today().slice(0, 4)));
  const q = useRpcQuery<D>("dashboard_summary", { _year: year }); const vis = useVisible(); const { isOn } = vis;
  const hour = now.getHours(); const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const cash = isOn("chart_cash"); const sales = isOn("chart_sales"); const lists = [isOn("low_stock"), isOn("deadlines")].filter(Boolean).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">{greet}</h1><p className="mt-1 text-sm text-muted-foreground">Your business position, upcoming deadlines and quick actions.</p></div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-muted-foreground" htmlFor="reporting-year">Reporting year</label>
          <NativeSelect id="reporting-year" value={year} onChange={(e) => setYear(Number(e.target.value))}>{yearChoices(now.getFullYear()).map((y) => <option key={y}>{y}</option>)}</NativeSelect>
          <Customise {...vis} />
        </div>
      </div>
      {q.isError && <p role="alert" className="text-sm text-destructive">The figures could not be loaded: {q.error.message}</p>}
      {GROUPS.map((g) => {
        const tiles = g.tiles.filter((t) => isOn(t.id)); if (!tiles.length) return null;
        return <section key={g.title} className="space-y-3"><h2 className="text-lg font-semibold">{g.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{tiles.map((t) => <Stat key={t.id} label={t.label} hint={typeof t.hint === "string" ? t.hint : q.data ? t.hint(q.data) : "…"} icon={t.icon} to={t.to} hash={t.hash} value={q.data ? t.value(q.data) : "…"} tone={q.data ? t.tone?.(q.data) : undefined} />)}</div></section>;
      })}
      {(sales || cash) && <section className="space-y-3"><h2 className="text-lg font-semibold">06. Business Analytics</h2>
        <div className={sales && cash ? "grid gap-4 xl:grid-cols-[1.6fr_1fr]" : "grid gap-4"}>{sales && <MonthlyAnalytics year={year} />}{cash && <CashByAccount />}</div></section>}
      {lists > 0 && <div className={lists > 1 ? "grid gap-6 lg:grid-cols-2" : ""}>{isOn("low_stock") && <LowStock />}{isOn("deadlines") && <Deadlines />}</div>}
      {isOn("quick") && <QuickActions />}
    </div>
  );
}
