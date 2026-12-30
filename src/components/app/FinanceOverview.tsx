import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Banknote,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  HandCoins,
  PackagePlus,
  Plus,
  Receipt,
  Save,
  ShoppingBag,
  TrendingUp,
  Upload,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/auth";
import { useFinance, useTable } from "@/lib/data";
import { LOW_STOCK_LIMIT, lowStockProducts, productLedger } from "@/lib/breakeven";
import { fmt, monthlyTable, summary, type FinanceData } from "@/lib/finance";
import {
  buildReportSnapshot,
  parseReportSnapshot,
  reportTitle,
  type ReportFrequency,
} from "@/lib/reports";
import type { Json, Tables } from "@/integrations/supabase/types";
import { download, exportPDF, toCSV } from "@/lib/export";
import { NativeSelect, Stat } from "./CrudPage";

export function FinanceOverview({
  reports = false,
  showHeader = true,
  showCards = true,
}: {
  reports?: boolean;
  showHeader?: boolean;
  /** The KPI cards live in the dashboard categories; hide this component's own cards there. */
  showCards?: boolean;
}) {
  const query = useFinance();
  const reminders = useTable("reminders");
  const snapshots = useTable("report_snapshots");
  if (query.isPending || reminders.isPending || snapshots.isPending)
    return <p className="text-muted-foreground">Loading financial accounts…</p>;
  if (query.error)
    return (
      <p className="text-destructive">Could not load financial accounts: {query.error.message}</p>
    );
  if (reminders.error)
    return <p className="text-destructive">Could not load reminders: {reminders.error.message}</p>;
  if (snapshots.error)
    return (
      <p className="text-destructive">Could not load report history: {snapshots.error.message}</p>
    );
  return (
    <OverviewContent
      data={query.data}
      reports={reports}
      reminders={reminders.data}
      snapshots={snapshots.data}
      showHeader={showHeader}
      showCards={showCards}
    />
  );
}

function OverviewContent({
  data,
  reports,
  reminders,
  snapshots,
  showHeader,
  showCards,
}: {
  data: FinanceData;
  reports: boolean;
  reminders: Tables<"reminders">[];
  snapshots: Tables<"report_snapshots">[];
  showHeader: boolean;
  showCards: boolean;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: session } = useSession();
  const totals = summary(data);
  // Cash and payables come from the central ledger, so they match the dashboard.
  const ledger = useQuery({
    queryKey: ["overview", "ledger-totals"],
    queryFn: async () => {
      type LedgerBal = { code: string; net_debit: number };
      type LedgerRes = { data: LedgerBal[] | null; error: { message: string } | null };
      type Rpc = (n: string, a: object) => PromiseLike<LedgerRes>;
      const rpc = (supabase as unknown as { rpc: Rpc }).rpc;
      const r = await rpc("ledger_balances_between", { _from: "1900-01-01", _to: "2999-12-31" });
      if (r.error) throw new Error(r.error.message);
      const rows = r.data ?? [];
      const sum = (codes: string[]) => {
        const picked = rows.filter((x) => codes.includes(x.code));
        return picked.reduce((s, x) => s + Number(x.net_debit ?? 0), 0);
      };
      return {
        cash: sum(["1000", "1010", "1020", "1030", "1040"]),
        payable: -sum(["2000", "2010", "2050", "2100"]),
      };
    },
  });
  const ledgerCash = ledger.data?.cash ?? totals.totalCash;
  const ledgerPayable = ledger.data?.payable ?? totals.payable;
  const months = useMemo(
    () => monthlyTable(data, new Date(`${data.settings?.start_month ?? "2027-01-01"}T00:00:00Z`)),
    [data],
  );
  const [frequency, setFrequency] = useState<ReportFrequency>("monthly");
  const [period, setPeriod] = useState(data.settings?.start_month ?? "2027-01-01");
  const [historyId, setHistoryId] = useState("");
  const [saving, setSaving] = useState(false);
  const currentReport = useMemo(
    () => buildReportSnapshot(data, period, frequency),
    [data, period, frequency],
  );
  const historicalRow = snapshots.find((row) => row.id === historyId);
  const historicalReport = historicalRow ? parseReportSnapshot(historicalRow.data) : null;
  const activeReport = historicalReport ?? currentReport;
  const reportMonths =
    frequency === "yearly" && !historicalReport
      ? monthlyTable(data, new Date(`${period.slice(0, 4)}-01-01T00:00:00Z`))
      : months.filter((month) => month.month.toISOString().slice(0, 7) === period.slice(0, 7));

  const lowStock = useMemo(() => lowStockProducts(productLedger(data), Number((data.settings as { default_low_stock?: number } | null)?.default_low_stock ?? LOW_STOCK_LIMIT)), [data]);

  const deadlines = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const reminderRows = reminders
      .filter((row) => !row.done)
      .map((row) => ({
        id: row.id,
        date: row.remind_date,
        title: row.title,
        detail: row.category,
        to: "/calendar" as const,
      }));
    const dueRows = data.dues
      .filter((row) => row.due_date && row.amount > row.settled)
      .map((row) => ({
        id: row.id,
        date: row.due_date as string,
        title: row.person,
        detail: `${row.due_type} · ${fmt(row.amount - row.settled)}`,
        to: "/dues" as const,
      }));
    return [...reminderRows, ...dueRows]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((row) => ({ ...row, overdue: row.date < today }))
      .slice(0, 6);
  }, [data.dues, reminders]);

  async function saveSnapshot() {
    setSaving(true);
    const { error } = await supabase.from("report_snapshots").upsert(
      {
        period_start: currentReport.period_start,
        frequency: currentReport.frequency,
        data: currentReport as unknown as NonNullable<Json>,
      },
      { onConflict: "period_start,frequency" },
    );
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["table", "report_snapshots"] });
    toast.success(`${reportTitle(currentReport)} saved to history.`);
  }

  function exportCsv() {
    const rows: (string | number)[][] = [
      ["Sales", activeReport.sales],
      ["Order profit", activeReport.order_profit],
      ["Expenses", activeReport.expenses],
      ["Net profit", activeReport.net_profit],
      ["Delivered orders", activeReport.orders_delivered],
      ...Object.entries(activeReport.categories).map(([category, amount]) => [
        `Expense: ${category}`,
        amount,
      ]),
      ...(activeReport.accounts ?? []).map((account) => [
        `Wallet: ${account.name}`,
        account.balance,
      ]),
    ];
    download(
      `edgy-outfit-${activeReport.period_start}-${activeReport.frequency}.csv`,
      toCSV(["Metric", "BDT / count"], rows),
    );
  }

  function exportPdf() {
    void exportPDF(reportTitle(activeReport), [
      {
        heading: "Period totals",
        headers: ["Sales", "Order profit", "Expenses", "Net profit", "Delivered orders"],
        rows: [
          [
            activeReport.sales,
            activeReport.order_profit,
            activeReport.expenses,
            activeReport.net_profit,
            activeReport.orders_delivered,
          ],
        ],
      },
      {
        heading: "Expense categories",
        headers: ["Category", "BDT"],
        rows: Object.entries(activeReport.categories).map(([name, amount]) => [name, amount]),
      },
      ...(activeReport.accounts
        ? [
            {
              heading: "Account balances",
              headers: ["Wallet", "Sales in", "Expenses out", "Balance"],
              rows: activeReport.accounts.map((account) => [
                account.name,
                account.sales_in,
                account.expenses_out,
                account.balance,
              ]),
            },
          ]
        : []),
    ]).catch((error: Error) => toast.error(`PDF export failed: ${error.message}`));
  }

  return (
    <section className="space-y-8">
      <div
        className={
          "flex flex-wrap items-center justify-between gap-3" + (showHeader ? "" : " hidden")
        }
      >
        <div>
          <h1 className="text-2xl font-semibold">
            {reports ? "Financial reports" : greeting(session?.user?.name)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {reports
              ? "Monthly and yearly performance, account summaries, exports, and saved history."
              : "Your business position, upcoming deadlines, and quick actions."}
          </p>
        </div>
        {reports && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={exportCsv}>
              <Download className="size-4" />
              CSV
            </Button>
            <Button variant="secondary" onClick={exportPdf}>
              <FileText className="size-4" />
              PDF
            </Button>
            {!historicalReport && (
              <Button disabled={saving} onClick={() => void saveSnapshot()}>
                <Save className="size-4" />
                {saving ? "Saving…" : "Save report"}
              </Button>
            )}
          </div>
        )}
      </div>

      {reports && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
          <label className="grid gap-1 text-sm">
            <span className="text-muted-foreground">Report type</span>
            <NativeSelect
              value={frequency}
              disabled={Boolean(historyId)}
              onChange={(e) => {
                const value = e.target.value as ReportFrequency;
                setFrequency(value);
                setPeriod(
                  value === "yearly" ? `${period.slice(0, 4)}-01-01` : `${period.slice(0, 7)}-01`,
                );
              }}
            >
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </NativeSelect>
          </label>
          {frequency === "monthly" ? (
            <label className="grid gap-1 text-sm">
              <span className="text-muted-foreground">Month</span>
              <Input
                type="month"
                value={period.slice(0, 7)}
                disabled={Boolean(historyId)}
                onChange={(e) => e.target.value && setPeriod(`${e.target.value}-01`)}
              />
            </label>
          ) : (
            <label className="grid gap-1 text-sm">
              <span className="text-muted-foreground">Year</span>
              <Input
                className="w-32"
                type="number"
                value={period.slice(0, 4)}
                disabled={Boolean(historyId)}
                onChange={(e) => setPeriod(`${e.target.value}-01-01`)}
              />
            </label>
          )}
          {historyId && (
            <Button variant="ghost" onClick={() => setHistoryId("")}>
              Back to current report
            </Button>
          )}
          <span className="ml-auto text-sm text-muted-foreground">
            {reportTitle(activeReport)}
            {historicalReport ? " · saved snapshot" : ""}
          </span>
        </div>
      )}

      {(reports || showCards) && (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {reports ? (
          <>
            <Stat label="Sales" value={fmt(activeReport.sales)} tone="accent" />
            <Stat label="Order profit" value={fmt(activeReport.order_profit)} />
            <Stat label="Expenses" value={fmt(activeReport.expenses)} />
            <Stat
              label="Net profit"
              value={fmt(activeReport.net_profit)}
              tone={activeReport.net_profit < 0 ? "danger" : "success"}
            />
          </>
        ) : (
          <>
            {/* Business valuation is shown once, by the Business valuation tile on the dashboard (ledger). */}
            <Stat
              label="Total cash"
              value={fmt(ledgerCash)}
              icon={Wallet}
              hint="See each account"
              onClick={() => void navigate({ to: "/accounts" })}
            />
            <Stat
              label="Accounts receivable"
              value={fmt(totals.receivable)}
              icon={HandCoins}
              hint="Money people owe you"
              onClick={() => void navigate({ to: "/dues" })}
            />
            <Stat
              label="Accounts payable"
              value={fmt(ledgerPayable)}
              icon={Banknote}
              hint="Money you owe"
              onClick={() => void navigate({ to: "/dues" })}
            />
          </>
        )}
      </div>
      )}
      {(reports || showCards) && (
      <div className="grid gap-4 sm:grid-cols-3">
        {reports ? (
          <>
            <Stat label="Delivered orders" value={String(activeReport.orders_delivered)} />
            <Stat
              label="Expense categories"
              value={String(Object.keys(activeReport.categories).length)}
            />
            <Stat label="Period end" value={activeReport.period_end} />
          </>
        ) : (
          <>
            <Stat
              label="Delivered orders"
              value={String(totals.counts.delivered)}
              icon={CheckCircle2}
              onClick={() => void navigate({ to: "/orders" })}
            />
            <Stat
              label="Pending orders"
              value={String(totals.counts.pending)}
              icon={Clock}
              hint={totals.counts.pending ? "Tap to follow up" : undefined}
              onClick={() => void navigate({ to: "/orders", search: { q: "Pending" } as never })}
            />
            <Stat
              label="All-time net profit"
              value={fmt(totals.allTimeNet)}
              icon={TrendingUp}
              tone={totals.allTimeNet < 0 ? "danger" : "success"}
              onClick={() => void navigate({ to: "/reports" })}
            />
          </>
        )}
      </div>
      )}

      {!reports && (
        <>
          {!showCards && (
            <h2 className="text-lg font-semibold">06. Business Analytics</h2>
          )}
          <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
            <section className="min-w-0 rounded-xl border border-border bg-card p-4">
              <h2 className="mb-4 font-semibold">Sales and net profit by month</h2>
              <div className="h-72" aria-label="Monthly sales and net profit chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={months.map((m) => ({
                      month: m.month.toLocaleDateString("en", { month: "short", timeZone: "UTC" }),
                      sales: m.sales,
                      net: m.netProfit,
                    }))}
                  >
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="month" stroke="var(--muted-foreground)" />
                    <YAxis stroke="var(--muted-foreground)" />
                    <Tooltip
                      contentStyle={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        color: "var(--foreground)",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="sales"
                      name="Sales"
                      stroke="var(--primary)"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="net"
                      name="Net profit"
                      stroke="var(--chart-2)"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="rounded-xl border border-border bg-card p-4">
              <h2 className="mb-4 font-semibold">Cash by account</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={totals.wallets.map((row) => ({
                      name: row.wallet.name,
                      balance: row.balance,
                    }))}
                    layout="vertical"
                  >
                    <CartesianGrid stroke="var(--border)" horizontal={false} />
                    <XAxis type="number" stroke="var(--muted-foreground)" />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={80}
                      stroke="var(--muted-foreground)"
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        color: "var(--foreground)",
                      }}
                    />
                    <Bar
                      dataKey="balance"
                      name="Balance"
                      fill="var(--primary)"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
          {lowStock.length > 0 && (
            <section className="rounded-xl border border-border bg-card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">Low stock</h2>
                <Link to="/products" className="text-sm text-primary">
                  Open products
                </Link>
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                Products at or below their low stock level (set per product, default in Settings), based on recorded purchases
                and delivered orders.
              </p>
              <div className="flex flex-wrap gap-2">
                {lowStock.map((l) => (
                  <Link
                    key={l.product.id}
                    to="/products"
                    search={{ q: l.product.name } as never}
                    className={`rounded-full border px-3 py-1 text-sm ${l.remainingStock <= 0 ? "border-destructive/60 text-destructive" : "border-border"}`}
                  >
                    {l.product.name} ·{" "}
                    {l.remainingStock <= 0 ? "out of stock" : `${l.remainingStock} left`}
                  </Link>
                ))}
              </div>
            </section>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Upcoming Deadlines</h2>
                <Link to="/calendar" className="text-sm text-primary">
                  Open calendar
                </Link>
              </div>
              <div className="divide-y divide-border rounded-xl border border-border bg-card px-4">
                {deadlines.map((item) => (
                  <Link
                    key={`${item.to}-${item.id}`}
                    to={item.to}
                    className="flex items-center gap-3 py-3"
                  >
                    <CalendarDays
                      className={`size-4 ${item.overdue ? "text-destructive" : "text-primary"}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.detail}</p>
                    </div>
                    <span
                      className={`text-xs ${item.overdue ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      {item.overdue ? "Overdue · " : ""}
                      {item.date}
                    </span>
                  </Link>
                ))}
                {!deadlines.length && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No open reminders or dues.
                  </p>
                )}
              </div>
            </section>
            <section>
              <h2 className="mb-3 text-lg font-semibold">{showCards ? "Quick add" : "07. Quick Actions"}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {QUICK.map((q) => (
                  <Link
                    key={q.label}
                    to={q.to}
                    search={{ new: q.table } as never}
                    className="group flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5"
                  >
                    <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <q.icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{q.label}</span>
                      <span className="block text-xs text-muted-foreground">{q.hint}</span>
                    </span>
                    <Plus className="size-4 text-muted-foreground group-hover:text-primary" />
                  </Link>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild variant="secondary" size="sm">
                  <Link to="/import">
                    <Upload className="size-4" />
                    Import workbook
                  </Link>
                </Button>
                <Button asChild variant="secondary" size="sm">
                  <Link to="/documents">
                    <FileText className="size-4" />
                    Upload documents
                  </Link>
                </Button>
                <Button asChild variant="secondary" size="sm">
                  <Link to="/reports">
                    <Download className="size-4" />
                    Export report
                  </Link>
                </Button>
              </div>
            </section>
          </div>
        </>
      )}

      {reports && (
        <>
          {!historicalReport && <ReportChart months={reportMonths} />}
          <div className="grid gap-6 lg:grid-cols-2">
            <section>
              <h2 className="mb-3 text-lg font-semibold">Expense categories</h2>
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th className="border-b border-border p-3 text-muted-foreground">Category</th>
                      <th className="border-b border-border p-3 text-right text-muted-foreground">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(activeReport.categories).map(([name, amount]) => (
                      <tr key={name}>
                        <td className="border-b border-border p-3">{name}</td>
                        <td className="border-b border-border p-3 text-right">{fmt(amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!Object.keys(activeReport.categories).length && (
                  <p className="p-8 text-center text-muted-foreground">
                    No expenses in this period.
                  </p>
                )}
              </div>
            </section>
            <section>
              <h2 className="mb-3 text-lg font-semibold">Account-wise summary</h2>
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th className="border-b border-border p-3 text-muted-foreground">Wallet</th>
                      <th className="border-b border-border p-3 text-right text-muted-foreground">
                        Sales in
                      </th>
                      <th className="border-b border-border p-3 text-right text-muted-foreground">
                        Balance
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeReport.accounts?.map((account) => (
                      <tr key={account.name}>
                        <td className="border-b border-border p-3">{account.name}</td>
                        <td className="border-b border-border p-3 text-right">
                          {fmt(account.sales_in)}
                        </td>
                        <td className="border-b border-border p-3 text-right">
                          {fmt(account.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!activeReport.accounts?.length && (
                  <p className="p-8 text-center text-muted-foreground">
                    {historicalReport
                      ? "This automatic snapshot stores period totals and categories. Save a current report to include account balances."
                      : "No wallets configured."}
                  </p>
                )}
              </div>
            </section>
          </div>
          <section>
            <h2 className="mb-3 text-lg font-semibold">Report history</h2>
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="border-b border-border p-3 text-muted-foreground">Period</th>
                    <th className="border-b border-border p-3 text-muted-foreground">Type</th>
                    <th className="border-b border-border p-3 text-muted-foreground">Saved</th>
                    <th className="border-b border-border p-3" />
                  </tr>
                </thead>
                <tbody>
                  {[...snapshots]
                    .sort((a, b) => b.period_start.localeCompare(a.period_start))
                    .map((row) => {
                      const snapshot = parseReportSnapshot(row.data);
                      return (
                        <tr key={row.id} className={historyId === row.id ? "bg-accent/40" : ""}>
                          <td className="border-b border-border p-3">{row.period_start}</td>
                          <td className="border-b border-border p-3 capitalize">
                            {snapshot?.frequency ?? "Unknown"}
                          </td>
                          <td className="border-b border-border p-3">
                            {new Date(row.created_at).toLocaleString()}
                          </td>
                          <td className="border-b border-border p-3 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={!snapshot}
                              onClick={() => setHistoryId(row.id)}
                            >
                              View
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
              {!snapshots.length && (
                <p className="p-8 text-center text-muted-foreground">
                  No saved reports yet. Save this report or wait for the automatic schedule.
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </section>
  );
}

const QUICK = [
  { to: "/orders", table: "orders", label: "New order", hint: "Record a sale", icon: ShoppingBag },
  {
    to: "/expenses",
    table: "expenses",
    label: "New expense",
    hint: "Rent, ads, bills…",
    icon: Receipt,
  },
  {
    to: "/purchases",
    table: "inventory_purchases",
    label: "New stock purchase",
    hint: "Buying products",
    icon: PackagePlus,
  },
  { to: "/dues", table: "dues", label: "New due", hint: "Money owed either way", icon: HandCoins },
] as const;

function greeting(name: string | null | undefined) {
  const hour = new Date().getHours();
  const part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

function ReportChart({ months }: { months: ReturnType<typeof monthlyTable> }) {
  const rows = months.map((m) => ({
    month: m.month.toLocaleDateString("en", { month: "short", year: "2-digit", timeZone: "UTC" }),
    sales: m.sales,
    expenses: m.expenses,
    net: m.netProfit,
  }));
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-4">
      <h2 className="mb-4 font-semibold">Monthly performance</h2>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="month" stroke="var(--muted-foreground)" />
            <YAxis stroke="var(--muted-foreground)" />
            <Tooltip
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                color: "var(--foreground)",
              }}
            />
            <Bar dataKey="sales" name="Sales" fill="var(--primary)" />
            <Bar dataKey="expenses" name="Expenses" fill="var(--chart-4)" />
            <Bar dataKey="net" name="Net profit" fill="var(--chart-2)" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
