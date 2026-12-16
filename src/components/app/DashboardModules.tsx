import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** Stock at or below this many pieces counts as low stock. */
const LOW_STOCK = 5;
const STORAGE_KEY = "edgy-dashboard-modules-v1";

const MODULES = [
  { id: "products", title: "Products" },
  { id: "inventory", title: "Inventory" },
  { id: "orders", title: "Orders" },
  { id: "sales", title: "Sales" },
  { id: "customers", title: "Customers" },
  { id: "purchases", title: "Purchases" },
  { id: "supplies", title: "Supplies & accessories" },
  { id: "assets", title: "Assets" },
  { id: "dtf", title: "DTF inventory & sales" },
  { id: "expenses", title: "Expenses" },
  { id: "cash", title: "Cash & accounts" },
  { id: "dues", title: "Dues" },
  { id: "commission", title: "Commission" },
  { id: "shareholders", title: "Shareholders & valuation" },
] as const;
type ModuleId = (typeof MODULES)[number]["id"];

/** Dashboard visibility only. Hiding a card never changes its module. */
function loadVisible(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}
function useDashboardVisibility() {
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => loadVisible());
  const isOn = (id: ModuleId) => prefs[id] !== false;
  const setOn = (id: ModuleId, on: boolean) => {
    const next = { ...prefs, [id]: on };
    setPrefs(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: selection lasts this visit only */
    }
  };
  return { isOn, setOn };
}

const n = (v: unknown) => Number(v ?? 0);
const money = (v: number) =>
  "৳ " + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (v: number) => v.toLocaleString("en-US");
const isoToday = () => new Date().toISOString().slice(0, 10);
const monthStart = () => isoToday().slice(0, 8) + "01";
const yearStart = () => isoToday().slice(0, 4) + "-01-01";

type Bal = { code: string; net_debit: number };
type Res<T> = { data: T | null; error: { message: string } | null };
const rpc = <T,>(name: string, args: object) =>
  (supabase as unknown as { rpc: (n: string, a: object) => PromiseLike<Res<T>> }).rpc(name, args);

function sumCodes(rows: Bal[], test: (code: string) => boolean) {
  return rows.filter((r) => test(r.code)).reduce((s, r) => s + n(r.net_debit), 0);
}
const pick = (rows: Bal[], codes: string[]) => sumCodes(rows, (c) => codes.includes(c));
const salesOf = (rows: Bal[]) => -pick(rows, ["4000", "4010", "4020"]) - pick(rows, ["4900"]);

async function table<T>(name: string, cols: string): Promise<T[]> {
  const r = await supabase.from(name as never).select(cols as never);
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as unknown as T[];
}

/** Every number on the dashboard cards, from the tables and the ledger. */
function useModuleData() {
  return useQuery({
    queryKey: ["dashboard", "modules"],
    queryFn: async () => {
      const today = isoToday();
      const [allBal, todayBal, monthBal, yearBal] = await Promise.all([
        rpc<Bal[]>("ledger_balances_between", { _from: "2000-01-01", _to: today }),
        rpc<Bal[]>("ledger_balances_between", { _from: today, _to: today }),
        rpc<Bal[]>("ledger_balances_between", { _from: monthStart(), _to: today }),
        rpc<Bal[]>("ledger_balances_between", { _from: yearStart(), _to: today }),
      ]);
      for (const r of [allBal, todayBal, monthBal, yearBal])
        if (r.error) throw new Error(r.error.message);

      const [
        products,
        invPurch,
        accPurch,
        assetPurch,
        orders,
        items,
        customers,
        fixed,
        supplies,
        dtf,
        dtfSales,
        commission,
        shareholders,
        expenses,
      ] = await Promise.all([
        table<{ id: string; name: string; sku: string | null }>("products", "id, name, sku"),
        table<{ product_name: string; pieces: number; amount: number }>(
          "inventory_purchases",
          "product_name, pieces, amount",
        ),
        table<{ item: string; qty: number; rate: number }>(
          "accessory_purchases",
          "item, qty, rate",
        ),
        table<{ item: string; qty: number; rate: number }>("asset_purchases", "item, qty, rate"),
        table<{
          id: string;
          status: string;
          order_date: string;
          customer_id: string | null;
          order_no: string;
        }>("sales_orders", "id, status, order_date, customer_id, order_no"),
        table<{ order_id: string; product_name: string; qty: number }>(
          "sales_order_items",
          "order_id, product_name, qty",
        ),
        table<{ id: string }>("customers", "id"),
        table<{ id: string; status: string | null; disposed_on: string | null }>(
          "fixed_assets",
          "id, status, disposed_on",
        ),
        table<{ quantity: number; value: number }>("supplies_stock", "quantity, value"),
        table<{ quantity: number; value: number }>("dtf_stock", "quantity, value"),
        table<{ quantity: number; revenue: number; sale_date: string }>(
          "dtf_sales",
          "quantity, revenue, sale_date",
        ),
        table<{ accrued: number; withdrawn: number; outstanding: number; active: boolean }>(
          "commission_balances",
          "accrued, withdrawn, outstanding, active",
        ),
        table<{ id: string; share_pct: number; active: boolean }>(
          "shareholders",
          "id, share_pct, active",
        ),
        table<{ amount: number; expense_date: string }>("expenses", "amount, expense_date"),
      ]);

      // Product stock = bought pieces minus pieces on delivered orders, by product name.
      const deliveredIds = new Set(orders.filter((o) => o.status === "Delivered").map((o) => o.id));
      const stock = new Map<string, number>();
      for (const p of invPurch)
        stock.set(p.product_name, (stock.get(p.product_name) ?? 0) + n(p.pieces));
      for (const i of items)
        if (deliveredIds.has(i.order_id))
          stock.set(i.product_name, (stock.get(i.product_name) ?? 0) - n(i.qty));
      const stockValues = [...stock.values()];
      const piecesInStock = stockValues.reduce((s, v) => s + Math.max(v, 0), 0);
      const lowStock = stockValues.filter((v) => v > 0 && v <= LOW_STOCK).length;
      const soldProducts = new Set(
        items.filter((i) => deliveredIds.has(i.order_id)).map((i) => i.product_name),
      );
      const activeProducts = products.filter(
        (p) => n(stock.get(p.name)) > 0 || soldProducts.has(p.name),
      ).length;

      const orderCount = (s: string) => orders.filter((o) => o.status === s).length;
      const recent = new Date();
      recent.setDate(recent.getDate() - 90);
      const recentIso = recent.toISOString().slice(0, 10);
      const activeCustomers = new Set(
        orders.filter((o) => o.order_date >= recentIso && o.customer_id).map((o) => o.customer_id),
      ).size;
      const todayCount = orders.filter((o) => o.order_date === today).length;

      const purchaseValue =
        invPurch.reduce((s, p) => s + n(p.amount), 0) +
        accPurch.reduce((s, p) => s + n(p.qty) * n(p.rate), 0) +
        assetPurch.reduce((s, p) => s + n(p.qty) * n(p.rate), 0);
      const purchaseRows = invPurch.length + accPurch.length + assetPurch.length;
      const purchaseQty =
        invPurch.reduce((s, p) => s + n(p.pieces), 0) + accPurch.reduce((s, p) => s + n(p.qty), 0);

      const b = allBal.data ?? [];
      const assets = sumCodes(b, (c) => c.startsWith("1"));
      const liabilities = -sumCodes(b, (c) => c.startsWith("2"));
      const cashCodes = ["1000", "1010", "1020", "1030", "1040"];
      const activeComm = commission.filter((c) => c.active);

      return {
        products: {
          total: products.length,
          skus: new Set(products.map((p) => p.sku).filter(Boolean)).size,
          active: activeProducts,
        },
        inventory: { pieces: piecesInStock, value: pick(b, ["1200"]), low: lowStock },
        orders: {
          total: orders.length,
          delivered: orderCount("Delivered"),
          pending:
            orderCount("Pending") +
            orderCount("Confirmed") +
            orderCount("Processing") +
            orderCount("Shipped"),
          cancelled: orderCount("Cancelled"),
          returned: orderCount("Returned"),
          today: todayCount,
        },
        sales: {
          today: salesOf(todayBal.data ?? []),
          month: salesOf(monthBal.data ?? []),
          year: salesOf(yearBal.data ?? []),
        },
        customers: { total: customers.length, active: activeCustomers, dues: pick(b, ["1100"]) },
        purchases: { rows: purchaseRows, qty: purchaseQty, value: purchaseValue },
        supplies: {
          qty: supplies.reduce((s, x) => s + n(x.quantity), 0),
          value: supplies.reduce((s, x) => s + n(x.value), 0),
        },
        assets: {
          total: fixed.length,
          active: fixed.filter((f) => !f.disposed_on).length,
          nbv: pick(b, ["1300", "1310"]),
        },
        dtf: {
          qty: dtf.reduce((s, x) => s + n(x.quantity), 0),
          value: dtf.reduce((s, x) => s + n(x.value), 0),
          salesCount: dtfSales.length,
          salesRevenue: dtfSales.reduce((s, x) => s + n(x.revenue), 0),
        },
        expenses: {
          today: pick(todayBal.data ?? [], ["5100"]),
          month: pick(monthBal.data ?? [], ["5100"]),
          year: pick(yearBal.data ?? [], ["5100"]),
          rows: expenses.length,
        },
        cash: {
          available: pick(
            b,
            cashCodes.filter((c) => c !== "1050"),
          ),
          bank: pick(b, ["1010"]),
          bkash: pick(b, ["1020"]),
          nagad: pick(b, ["1030"]),
          rocket: pick(b, ["1040"]),
          courier: pick(b, ["1050"]),
        },
        dues: {
          receivable: pick(b, ["1100"]),
          supplier: -pick(b, ["2000"]),
          loans: -pick(b, ["2100"]),
        },
        commission: {
          earned: activeComm.reduce((s, c) => s + n(c.accrued), 0),
          withdrawn: activeComm.reduce((s, c) => s + n(c.withdrawn), 0),
          outstanding: activeComm.reduce((s, c) => s + n(c.outstanding), 0),
          people: activeComm.length,
        },
        shareholders: {
          total: shareholders.filter((s) => s.active).length,
          issued: shareholders.filter((s) => s.active).reduce((s, x) => s + n(x.share_pct), 0),
          valuation: assets - liabilities,
        },
      };
    },
  });
}

type D = NonNullable<ReturnType<typeof useModuleData>["data"]>;

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "money" | "qty" | "status" | undefined;
}) {
  const color =
    tone === "money"
      ? "text-primary"
      : tone === "status"
        ? "text-muted-foreground"
        : "text-foreground";
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={"font-medium tabular-nums " + color}>{value}</span>
    </div>
  );
}

const cardBody = (
  d: D,
): Record<
  ModuleId,
  { stats: { label: string; value: string; tone?: "money" | "qty" | "status" | undefined }[] }
> => ({
  products: {
    stats: [
      { label: "Total products", value: count(d.products.total), tone: "qty" },
      { label: "Total SKUs", value: count(d.products.skus), tone: "qty" },
      { label: "Active products", value: count(d.products.active), tone: "qty" },
    ],
  },
  inventory: {
    stats: [
      { label: "Stock quantity (pcs)", value: count(d.inventory.pieces), tone: "qty" },
      { label: "Inventory value", value: money(d.inventory.value), tone: "money" },
      { label: "Low-stock products", value: count(d.inventory.low), tone: "status" },
    ],
  },
  orders: {
    stats: [
      { label: "Total orders", value: count(d.orders.total), tone: "qty" },
      { label: "Delivered", value: count(d.orders.delivered), tone: "qty" },
      { label: "Pending", value: count(d.orders.pending), tone: "status" },
      { label: "Cancelled", value: count(d.orders.cancelled), tone: "status" },
      { label: "Returned", value: count(d.orders.returned), tone: "status" },
    ],
  },
  sales: {
    stats: [
      { label: "Today", value: money(d.sales.today), tone: "money" },
      { label: "This month", value: money(d.sales.month), tone: "money" },
      { label: "This year", value: money(d.sales.year), tone: "money" },
    ],
  },
  customers: {
    stats: [
      { label: "Total customers", value: count(d.customers.total), tone: "qty" },
      { label: "Active (last 90 days)", value: count(d.customers.active), tone: "qty" },
      { label: "Outstanding dues", value: money(d.customers.dues), tone: "money" },
    ],
  },
  purchases: {
    stats: [
      { label: "Purchase records", value: count(d.purchases.rows), tone: "qty" },
      { label: "Quantity (pcs)", value: count(d.purchases.qty), tone: "qty" },
      { label: "Purchase value", value: money(d.purchases.value), tone: "money" },
    ],
  },
  supplies: {
    stats: [
      { label: "Available quantity", value: count(d.supplies.qty), tone: "qty" },
      { label: "Supplies value", value: money(d.supplies.value), tone: "money" },
    ],
  },
  assets: {
    stats: [
      { label: "Assets", value: count(d.assets.total), tone: "qty" },
      { label: "In use", value: count(d.assets.active), tone: "qty" },
      { label: "Net book value", value: money(d.assets.nbv), tone: "money" },
    ],
  },
  dtf: {
    stats: [
      { label: "Available quantity", value: count(d.dtf.qty), tone: "qty" },
      { label: "Inventory value", value: money(d.dtf.value), tone: "money" },
      { label: "Direct sales (count)", value: count(d.dtf.salesCount), tone: "qty" },
      { label: "Direct sales revenue", value: money(d.dtf.salesRevenue), tone: "money" },
    ],
  },
  expenses: {
    stats: [
      { label: "Today", value: money(d.expenses.today), tone: "money" },
      { label: "This month", value: money(d.expenses.month), tone: "money" },
      { label: "This year", value: money(d.expenses.year), tone: "money" },
    ],
  },
  cash: {
    stats: [
      { label: "Available cash (excl. courier)", value: money(d.cash.available), tone: "money" },
      { label: "Bank", value: money(d.cash.bank), tone: "money" },
      {
        label: "bKash / Nagad / Rocket",
        value: money(d.cash.bkash + d.cash.nagad + d.cash.rocket),
        tone: "money",
      },
      { label: "Courier COD held", value: money(d.cash.courier), tone: "status" },
    ],
  },
  dues: {
    stats: [
      { label: "Customer receivables", value: money(d.dues.receivable), tone: "money" },
      { label: "Supplier payables", value: money(d.dues.supplier), tone: "money" },
      { label: "Outstanding loans", value: money(d.dues.loans), tone: "money" },
    ],
  },
  commission: {
    stats: [
      { label: "Total earned", value: money(d.commission.earned), tone: "money" },
      { label: "Withdrawn", value: money(d.commission.withdrawn), tone: "money" },
      { label: "Outstanding", value: money(d.commission.outstanding), tone: "money" },
      { label: "Active people", value: count(d.commission.people), tone: "qty" },
    ],
  },
  shareholders: {
    stats: [
      { label: "Active shareholders", value: count(d.shareholders.total), tone: "qty" },
      { label: "Issued shares (%)", value: d.shareholders.issued.toFixed(2) + "%", tone: "qty" },
      { label: "Business valuation", value: money(d.shareholders.valuation), tone: "money" },
    ],
  },
});

function ModuleSettings({
  isOn,
  setOn,
}: {
  isOn: (id: ModuleId) => boolean;
  setOn: (id: ModuleId, on: boolean) => void;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label="Dashboard settings">
          <Settings className="h-4 w-4 mr-1" /> Customise
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dashboard cards</DialogTitle>
          <DialogDescription>
            Choose which module cards appear. Hiding a card does not change its module.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {MODULES.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3">
              <span className="text-sm">{m.title}</span>
              <Switch
                checked={isOn(m.id)}
                onCheckedChange={(v) => setOn(m.id, v)}
                aria-label={`Show ${m.title}`}
              />
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Top section: greeting, then module overview cards the user can switch on or off. */
export function DashboardModules() {
  const q = useModuleData();
  const { isOn, setOn } = useDashboardVisibility();
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const bodies = useMemo(() => (q.data ? cardBody(q.data) : null), [q.data]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">{greet}</h2>
          <p className="text-sm text-muted-foreground">
            Your business position, upcoming deadlines, and quick actions.
          </p>
        </div>
        <ModuleSettings isOn={isOn} setOn={setOn} />
      </div>
      {q.isError ? <p className="text-sm text-destructive">{(q.error as Error).message}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {MODULES.filter((m) => isOn(m.id)).map((m) => (
          <article key={m.id} className="rounded-lg border bg-card p-4 text-card-foreground">
            <h3 className="mb-2 text-sm font-semibold">{m.title}</h3>
            {bodies ? (
              bodies[m.id].stats.map((s) => (
                <Stat key={s.label} label={s.label} value={s.value} tone={s.tone} />
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Loading…</p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
