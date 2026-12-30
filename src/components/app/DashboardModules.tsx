import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Stat } from "./CrudPage";
import {
  Banknote,
  Boxes,
  CheckCircle2,
  Clock,
  Contact,
  HandCoins,
  Landmark,
  Package,
  PackagePlus,
  Percent,
  Printer,
  Receipt,
  Settings,
  Shirt,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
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
  { id: "customers", title: "Total Customers" },
  { id: "orders", title: "Total Orders" },
  { id: "sales", title: "Sales This Year" },
  { id: "delivered", title: "Delivered Orders" },
  { id: "pending", title: "Pending Orders" },
  { id: "cash", title: "Total Cash" },
  { id: "dues", title: "Accounts Receivable" },
  { id: "payables", title: "Accounts Payable" },
  { id: "expenses", title: "Expenses This Year" },
  { id: "gross_profit", title: "Gross Profit" },
  { id: "net_profit", title: "Net Profit" },
  { id: "alltime_net", title: "All-Time Net Profit" },
  { id: "heat_press", title: "Heat Press" },
  { id: "total_assets", title: "Total Assets" },
  { id: "assets", title: "Fixed Assets (NBV)" },
  { id: "total_liabilities", title: "Total Liabilities" },
  { id: "shareholders", title: "Business Valuation" },
  { id: "inventory", title: "Product Inventory Value" },
  { id: "dtf", title: "DTF Inventory" },
  { id: "supplies", title: "Accessories Inventory Value" },
  { id: "commission_accrued", title: "Commission Accrued" },
  { id: "commission", title: "Commission Outstanding" },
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
const money = (v: number) => {
  const x = Math.abs(v) < 0.005 ? 0 : v;
  return "৳ " + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const count = (v: number) => v.toLocaleString("en-US");
const isoToday = () => new Date().toISOString().slice(0, 10);
const monthStart = () => isoToday().slice(0, 8) + "01";
/** Reporting year: the year the cards show. Defaults to 2027, the year the dummy data is dated. */
const DEFAULT_YEAR = 2027;
const YEARS = [2026, 2027, 2028, 2029, 2030];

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
function useModuleData(year: number) {
  return useQuery({
    queryKey: ["dashboard", "modules", year],
    queryFn: async () => {
      const today = isoToday();
      // All-time covers every posted entry, dated before or after today.
      const [allBal, todayBal, monthBal, yearBal] = await Promise.all([
        rpc<Bal[]>("ledger_balances_between", { _from: "1900-01-01", _to: "2999-12-31" }),
        rpc<Bal[]>("ledger_balances_between", { _from: today, _to: today }),
        rpc<Bal[]>("ledger_balances_between", { _from: monthStart(), _to: today }),
        rpc<Bal[]>("ledger_balances_between", { _from: `${year}-01-01`, _to: `${year}-12-31` }),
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
        legacyOrders,
        heatOrders,
      ] = await Promise.all([
        table<{ id: string; name: string; sku: string | null; is_active?: boolean | null; low_stock_level?: number | null }>("products", "*"),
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
        // Orders entered before the upgrade (the Excel import writes here). They count on the cards too.
        table<{
          order_no: string;
          status: string;
          order_date: string;
          customer_name: string | null;
          product_name: string;
          qty: number;
        }>("orders", "order_no, status, order_date, customer_name, product_name, qty"),
        // Newer columns: if the database update has not been run yet, the cards still load.
        table<{ status: string; heat_press_cost: number | null; heat_press_qty: number | null }>(
          "sales_orders",
          "status, heat_press_cost, heat_press_qty",
        ).catch(() => []),
      ]);

      // Orders before the upgrade that are not yet in sales_orders (same order_no = same order).
      const salesOrderNos = new Set(orders.map((o) => o.order_no));
      const legacyOnly = legacyOrders.filter((o) => !salesOrderNos.has(o.order_no));

      // Every order on the cards: new sales orders plus orders before the upgrade.
      const allOrders = [
        ...orders.map((o) => ({
          status: o.status,
          order_date: o.order_date,
          customer: o.customer_id,
        })),
        ...legacyOnly.map((o) => ({
          status: o.status,
          order_date: o.order_date,
          customer: o.customer_name?.trim().toLowerCase() || null,
        })),
      ];
      const legacyCustomers = new Set(
        legacyOnly.map((o) => o.customer_name?.trim().toLowerCase()).filter(Boolean),
      ).size;

      // Product stock = bought pieces minus pieces on delivered orders, by product name.
      const deliveredIds = new Set(orders.filter((o) => o.status === "Delivered").map((o) => o.id));
      const stock = new Map<string, number>();
      for (const p of invPurch)
        stock.set(p.product_name, (stock.get(p.product_name) ?? 0) + n(p.pieces));
      for (const i of items)
        if (deliveredIds.has(i.order_id))
          stock.set(i.product_name, (stock.get(i.product_name) ?? 0) - n(i.qty));
      for (const o of legacyOnly)
        if (o.status === "Delivered")
          stock.set(o.product_name, (stock.get(o.product_name) ?? 0) - n(o.qty));
      const stockValues = [...stock.values()];
      const piecesInStock = stockValues.reduce((s, v) => s + Math.max(v, 0), 0);
      const defaultLow = n(
        (await table<{ default_low_stock?: number | null }>("business_settings", "*").catch(() => []))[0]
          ?.default_low_stock ?? LOW_STOCK,
      );
      const lowStock = products.filter((p) => {
        const left = n(stock.get(p.name));
        return p.is_active !== false && left > 0 && left <= n(p.low_stock_level ?? defaultLow);
      }).length;
      const activeProducts = products.filter((p) => p.is_active !== false).length;

      const orderCount = (s: string) => allOrders.filter((o) => o.status === s).length;
      const recent = new Date();
      recent.setDate(recent.getDate() - 90);
      const recentIso = recent.toISOString().slice(0, 10);
      const activeCustomers = new Set(
        allOrders.filter((o) => o.order_date >= recentIso && o.customer).map((o) => o.customer),
      ).size;
      const todayCount = allOrders.filter((o) => o.order_date === today).length;

      const purchaseValue =
        invPurch.reduce((s, p) => s + n(p.amount), 0) +
        accPurch.reduce((s, p) => s + n(p.qty) * n(p.rate), 0) +
        assetPurch.reduce((s, p) => s + n(p.qty) * n(p.rate), 0);
      const purchaseRows = invPurch.length + accPurch.length + assetPurch.length;
      const purchaseQty =
        invPurch.reduce((s, p) => s + n(p.pieces), 0) + accPurch.reduce((s, p) => s + n(p.qty), 0);

      const b = allBal.data ?? [];
      const cashCodes = ["1000", "1010", "1020", "1030", "1040"];
      const delivered = heatOrders.filter((o) => o.status === "Delivered");
      const cashBal = pick(b, ["1000", "1010", "1020", "1030", "1040"]);
      const inventoryBal = pick(b, ["1200"]) + pick(b, ["1220"]) + pick(b, ["1210"]);
      const nbv = pick(b, ["1300", "1310"]);
      const receivableBal = pick(b, ["1100"]);
      // Total payables: everything owed to suppliers, lenders, commission people and customers (advances).
      const payablesBal = -sumCodes(b, (c) => c.startsWith("2"));
      const totalAssets = inventoryBal + nbv + receivableBal + cashBal;
      const allTimeNet = -sumCodes(b, (c) => c.startsWith("4") || c.startsWith("5"));
      const yb = yearBal.data ?? [];
      const revenue = -sumCodes(yb, (c) => c.startsWith("4"));
      const costs = sumCodes(yb, (c) => c.startsWith("5"));
      const grossProfit =
        -pick(yb, ["4000", "4020"]) - pick(yb, ["4900"]) - pick(yb, ["5000", "5010"]);

      return {
        products: {
          total: products.length,
          skus: new Set(products.map((p) => p.sku).filter(Boolean)).size,
          active: activeProducts,
        },
        inventory: { pieces: piecesInStock, value: pick(b, ["1200"]), low: lowStock },
        orders: {
          total: allOrders.length,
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
        customers: {
          total: customers.length + legacyCustomers,
          active: activeCustomers,
          dues: pick(b, ["1100"]),
        },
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
          earned: commission.reduce((s, c) => s + n(c.accrued), 0),
          withdrawn: commission.reduce((s, c) => s + n(c.withdrawn), 0),
          outstanding: commission.reduce((s, c) => s + n(c.outstanding), 0),
          people: commission.filter((c) => c.active).length,
        },
        totals: { assets: totalAssets, liabilities: payablesBal, payables: payablesBal },
        heat: {
          cost: delivered.reduce((s, o) => s + n(o.heat_press_cost), 0),
          qty: delivered.reduce((s, o) => s + n(o.heat_press_qty), 0),
        },
        profit: { gross: grossProfit, net: revenue - costs, allTime: allTimeNet },
        shareholders: {
          total: shareholders.filter((s) => s.active).length,
          issued: shareholders.filter((s) => s.active).reduce((s, x) => s + n(x.share_pct), 0),
          valuation: totalAssets - payablesBal,
        },
      };
    },
  });
}

type D = NonNullable<ReturnType<typeof useModuleData>["data"]>;

/** The dashboard categories, in order. Each card appears once, under one category. */
const GROUPS = [
  { id: "business", title: "01. Business Overview" },
  { id: "financial", title: "02. Financial Overview" },
  { id: "assets", title: "03. Assets & Liabilities" },
  { id: "inventory", title: "04. Inventory Overview" },
  { id: "commission", title: "05. Commission Overview" },
] as const;
type GroupId = (typeof GROUPS)[number]["id"];

/** One tile per module: label, icon, one number, and a link to its tab. */
const TILES: {
  id: ModuleId;
  group: GroupId;
  label: string;
  hint: string;
  icon: LucideIcon;
  to: string;
  value: (d: D) => string;
}[] = [
  {
    id: "products",
    group: "business",
    label: "Products",
    hint: "Active = not hidden in Products",
    icon: Shirt,
    to: "/products",
    value: (d) =>
      `${count(d.products.active)} active · ${count(d.products.total - d.products.active)} inactive`,
  },
  {
    id: "customers",
    group: "business",
    label: "Total Customers",
    hint: "Customer list",
    icon: Contact,
    to: "/customers",
    value: (d) => count(d.customers.total) + " customers",
  },
  {
    id: "orders",
    group: "business",
    label: "Total Orders",
    hint: "All orders",
    icon: ShoppingBag,
    to: "/orders",
    value: (d) => count(d.orders.total) + " orders",
  },
  {
    id: "sales",
    group: "business",
    label: "Sales This Year",
    hint: "Net sales, reporting year",
    icon: TrendingUp,
    to: "/reports",
    value: (d) => money(d.sales.year),
  },
  {
    id: "delivered",
    group: "business",
    label: "Delivered Orders",
    hint: "Sale posted",
    icon: CheckCircle2,
    to: "/orders",
    value: (d) => count(d.orders.delivered),
  },
  {
    id: "pending",
    group: "business",
    label: "Pending Orders",
    hint: "Pending, confirmed, processing, shipped",
    icon: Clock,
    to: "/orders",
    value: (d) => count(d.orders.pending),
  },
  {
    id: "cash",
    group: "financial",
    label: "Total Cash",
    hint: "Settled wallets; excludes courier COD",
    icon: Wallet,
    to: "/accounts",
    value: (d) => money(d.cash.available),
  },
  {
    id: "dues",
    group: "financial",
    label: "Accounts Receivable",
    hint: "Money people owe you",
    icon: HandCoins,
    to: "/dues",
    value: (d) => money(d.dues.receivable),
  },
  {
    id: "payables",
    group: "financial",
    label: "Accounts Payable",
    hint: "Money you owe",
    icon: Banknote,
    to: "/dues",
    value: (d) => money(d.totals.payables),
  },
  {
    id: "expenses",
    group: "financial",
    label: "Expenses This Year",
    hint: "Operating expenses, reporting year",
    icon: Receipt,
    to: "/expenses",
    value: (d) => money(d.expenses.year),
  },
  {
    id: "gross_profit",
    group: "financial",
    label: "Gross Profit",
    hint: "Sales minus product cost, reporting year",
    icon: TrendingUp,
    to: "/reports",
    value: (d) => money(d.profit.gross),
  },
  {
    id: "net_profit",
    group: "financial",
    label: "Net Profit",
    hint: "After commission and all costs, reporting year",
    icon: TrendingUp,
    to: "/reports",
    value: (d) => money(d.profit.net),
  },
  {
    id: "alltime_net",
    group: "financial",
    label: "All-Time Net Profit",
    hint: "Since the books began",
    icon: TrendingUp,
    to: "/reports",
    value: (d) => money(d.profit.allTime),
  },
  {
    id: "heat_press",
    group: "financial",
    label: "Heat Press (Delivered orders)",
    hint: "Total cost · total quantity",
    icon: Printer,
    to: "/orders",
    value: (d) => `${money(d.heat.cost)} · ${count(d.heat.qty)} pcs`,
  },
  {
    id: "total_assets",
    group: "assets",
    label: "Total Assets",
    hint: "Stock + assets + receivables + cash",
    icon: Landmark,
    to: "/reports",
    value: (d) => money(d.totals.assets),
  },
  {
    id: "assets",
    group: "assets",
    label: "Fixed Assets (NBV)",
    hint: "Net book value",
    icon: Landmark,
    to: "/assets",
    value: (d) => money(d.assets.nbv),
  },
  {
    id: "total_liabilities",
    group: "assets",
    label: "Total Liabilities",
    hint: "Payables, loans, commission, customer advances",
    icon: Receipt,
    to: "/dues",
    value: (d) => money(d.totals.liabilities),
  },
  {
    id: "shareholders",
    group: "assets",
    label: "Business Valuation",
    hint: "Total assets − total liabilities",
    icon: Users,
    to: "/shareholders",
    value: (d) => money(d.shareholders.valuation),
  },
  {
    id: "inventory",
    group: "inventory",
    label: "Product Inventory Value",
    hint: "Stock × average cost",
    icon: Boxes,
    to: "/products",
    value: (d) => money(d.inventory.value),
  },
  {
    id: "dtf",
    group: "inventory",
    label: "DTF Inventory",
    hint: "DTF stock value",
    icon: Printer,
    to: "/dtf",
    value: (d) => money(d.dtf.value),
  },
  {
    id: "supplies",
    group: "inventory",
    label: "Accessories Inventory Value",
    hint: "Packaging and supplies stock",
    icon: Package,
    to: "/supplies",
    value: (d) => money(d.supplies.value),
  },
  {
    id: "commission_accrued",
    group: "commission",
    label: "Commission Accrued",
    hint: "Earned on Delivered orders",
    icon: Percent,
    to: "/commission",
    value: (d) => money(d.commission.earned),
  },
  {
    id: "commission",
    group: "commission",
    label: "Commission Outstanding",
    hint: "Accrued minus paid",
    icon: Percent,
    to: "/commission",
    value: (d) => money(d.commission.outstanding),
  },
];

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
        <Button
          variant="outline"
          size="icon"
          aria-label="Customise dashboard cards"
          title="Customise dashboard cards"
        >
          <Settings className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dashboard cards</DialogTitle>
          <DialogDescription>
            Choose which cards appear. Hiding a card does not change its module.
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

/** Top section: one greeting, a settings cog, then the module tiles. */
export function DashboardModules() {
  const [year, setYear] = useState(DEFAULT_YEAR);
  const q = useModuleData(year);
  const navigate = useNavigate();
  const { isOn, setOn } = useDashboardVisibility();
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{greet}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your business position, upcoming deadlines, and quick actions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-muted-foreground" htmlFor="reporting-year">
            Reporting year
          </label>
          <select
            id="reporting-year"
            className="rounded-md border bg-background px-2 py-1 text-sm"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <ModuleSettings isOn={isOn} setOn={setOn} />
        </div>
      </div>
      {q.isError ? <p className="text-sm text-destructive">{(q.error as Error).message}</p> : null}
      {GROUPS.map((g) => {
        const tiles = TILES.filter((t) => t.group === g.id && isOn(t.id));
        if (!tiles.length) return null;
        return (
          <div key={g.id} className="space-y-2">
            <h2 className="text-lg font-semibold">{g.title}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {tiles.map((t) => (
                <Stat
                  key={t.id}
                  label={t.label}
                  value={q.data ? t.value(q.data) : "…"}
                  icon={t.icon}
                  hint={t.hint}
                  onClick={() => void navigate({ to: t.to })}
                />
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
