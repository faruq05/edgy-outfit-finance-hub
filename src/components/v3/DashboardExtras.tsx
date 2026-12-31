// Dashboard extras for V3: monthly analytics charts, cash by account, upcoming deadlines and quick actions.
// Every number comes from saved records (order_summary, wallet_balances, payables_summary, receivables_all, reminders).
import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarDays, Plus, Receipt, Wallet, PackagePlus, ShoppingBag, HandCoins } from "lucide-react";
import { money, num, useRows, type Row, today } from "@/lib/v3";

const tip = { contentStyle: { background: "var(--card)", border: "1px solid var(--border)", color: "var(--foreground)" } };

export function MonthlyAnalytics({ year }: { year: number }) {
  const orders = useRows<Row>("order_summary", {});
  const data = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => {
      const k = `${year}-${String(i + 1).padStart(2, "0")}`;
      return { key: k, month: new Date(Date.UTC(year, i, 1)).toLocaleDateString("en", { month: "short", timeZone: "UTC" }), sales: 0, net: 0 };
    });
    for (const o of orders.data ?? []) {
      if (!(o.in_profit ?? o.is_sale) || !String(o.order_date).startsWith(String(year))) continue;
      const m = months[Number(String(o.order_date).slice(5, 7)) - 1];
      if (m) { if (o.is_sale) m.sales += Number(o.net_sales ?? o.total_cod) || 0; m.net += Number(o.net_profit) || 0; }
    }
    return months.map((m) => ({ ...m, sales: Math.round(m.sales * 100) / 100, net: Math.round(m.net * 100) / 100 }));
  }, [orders.data, year]);
  return (
      <div className="min-w-0 rounded-xl border border-border bg-card p-4">
        <h2 className="mb-4 font-semibold">Sales and net profit by month</h2>
        <div className="h-72" aria-label="Monthly sales and net profit chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="month" stroke="var(--muted-foreground)" />
              <YAxis stroke="var(--muted-foreground)" />
              <Tooltip {...tip} formatter={(v) => money(Number(v))} />
              <Line type="monotone" dataKey="sales" name="Sales" stroke="var(--primary)" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="net" name="Net profit" stroke="var(--chart-2)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
  );
}

export function CashByAccount() {
  const wallets = useRows<Row>("wallet_balances", {});
  const rows = (wallets.data ?? []).filter((w) => w.is_active || Number(w.balance) !== 0).map((w) => ({ name: w.name, balance: Number(w.balance) || 0 }));
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4">
      <h2 className="mb-4 font-semibold">Cash by account</h2>
      <div className="h-72" aria-label="Cash by account chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical">
            <CartesianGrid stroke="var(--border)" horizontal={false} />
            <XAxis type="number" stroke="var(--muted-foreground)" />
            <YAxis type="category" dataKey="name" width={90} stroke="var(--muted-foreground)" />
            <Tooltip {...tip} formatter={(v) => money(Number(v))} />
            <Bar dataKey="balance" name="Balance" fill="var(--primary)" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function LowStock() {
  const stock = useRows<Row>("stock_item_summary", { order: "name", asc: true });
  const list = (stock.data ?? []).filter((i) => i.is_low && i.is_active && !i.archived_at).sort((a, b) => Number(a.qty_on_hand) - Number(b.qty_on_hand)).slice(0, 8);
  const to = { product: "/products", accessory: "/accessories", dtf: "/dtf" } as Record<string, string>;
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Low stock</h2>
      <div className="divide-y divide-border rounded-xl border border-border bg-card px-4">
        {list.map((i) => <Link key={i.id} to={to[i.module] as never} className="flex items-center justify-between gap-3 py-3 text-sm"><span className="truncate font-medium">{i.name}</span><span className="text-destructive">{num(i.qty_on_hand)} left</span></Link>)}
        {!list.length && <p className="py-8 text-center text-sm text-muted-foreground">Nothing is low on stock.</p>}
      </div>
    </section>
  );
}

export function Deadlines() {
  const reminders = useRows<Row>("reminders", {});
  const payables = useRows<Row>("payables_summary", {});
  const receivables = useRows<Row>("receivables_all", {});
  const items = useMemo(() => {
    const t = today();
    const r = (reminders.data ?? []).filter((x) => !x.done).map((x) => ({ id: `r${x.id}`, date: x.remind_date as string, title: x.title as string, detail: x.category as string, to: "/calendar" as const }));
    const p = (payables.data ?? []).filter((x) => !x.voided_at && Number(x.remaining) > 0 && x.due_date).map((x) => ({ id: `p${x.id}`, date: x.due_date as string, title: x.party_name as string, detail: `${x.kind} · ${money(x.remaining)}`, to: "/dues" as const }));
    const c = (receivables.data ?? []).filter((x) => Number(x.remaining) > 0 && x.due_date).map((x) => ({ id: `c${x.ref_id ?? x.reference}`, date: x.due_date as string, title: x.customer_name ?? "Customer", detail: `Receivable · ${money(x.remaining)}`, to: "/dues" as const }));
    return [...r, ...p, ...c].sort((a, b) => a.date.localeCompare(b.date)).map((x) => ({ ...x, overdue: x.date < t })).slice(0, 8);
  }, [reminders.data, payables.data, receivables.data]);
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Upcoming deadlines</h2>
        <Link to="/calendar" className="text-sm text-primary">Open calendar</Link>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-card px-4">
        {items.map((item) => (
          <Link key={item.id} to={item.to} className="flex items-center gap-3 py-3">
            <CalendarDays className={`size-4 ${item.overdue ? "text-destructive" : "text-primary"}`} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{item.title}</p>
              <p className="text-xs text-muted-foreground">{item.detail}</p>
            </div>
            <span className={`text-xs ${item.overdue ? "text-destructive" : "text-muted-foreground"}`}>{item.overdue ? "Overdue · " : ""}{item.date}</span>
          </Link>
        ))}
        {!items.length && <p className="py-8 text-center text-sm text-muted-foreground">No open reminders or dues.</p>}
      </div>
    </section>
  );
}

const QUICK = [
  { label: "New sales order", hint: "Sales", to: "/orders", icon: ShoppingBag },
  { label: "Add stock", hint: "Products, accessories, DTF", to: "/products", icon: PackagePlus },
  { label: "Record expense", hint: "Expenses", to: "/expenses", icon: Receipt },
  { label: "Record payment", hint: "Dues: receivables and payables", to: "/dues", icon: HandCoins },
  { label: "Move cash", hint: "Accounts and transfers", to: "/accounts", icon: Wallet },
] as const;

export function QuickActions() {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">07. Quick Actions</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {QUICK.map((q) => (
          <Link key={q.label} to={q.to} className="group flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-all hover:-translate-y-0.5 hover:border-primary/50">
            <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground"><q.icon className="size-4" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{q.label}</span><span className="block text-xs text-muted-foreground">{q.hint}</span></span>
            <Plus className="size-4 text-muted-foreground group-hover:text-primary" />
          </Link>
        ))}
      </div>
    </section>
  );
}
