import { useFinance } from "@/lib/data";
import { fmt, monthlyTable, summary } from "@/lib/finance";
import { Stat } from "./CrudPage";
import { Button } from "@/components/ui/button";
import { download, toCSV } from "@/lib/export";

export function FinanceOverview({ reports = false }: { reports?: boolean }) {
  const query = useFinance();
  if (query.isPending) return <p>Loading financial accounts…</p>;
  if (query.error) return <p className="text-destructive">Could not load financial accounts: {query.error.message}</p>;
  const totals = summary(query.data);
  const months = monthlyTable(query.data, new Date(`${query.data.settings?.start_month ?? "2027-01-01"}T00:00:00Z`));
  const headers = ["Month", "Sales (BDT)", "Order profit (BDT)", "Expenses (BDT)", "Net profit (BDT)"];
  const rows = months.map((m) => [m.month.toISOString().slice(0, 7), m.sales, m.orderProfit, m.expenses, m.netProfit]);
  return <section className="space-y-6">
    <div className="flex flex-wrap justify-between gap-3">
      <h1 className="text-2xl font-semibold">{reports ? "Financial reports" : "Dashboard"}</h1>
      <Button variant="secondary" onClick={() => download("edgy-outfit-monthly-report.csv", toCSV(headers, rows))}>Export CSV</Button>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Stat label="Business value" value={fmt(totals.businessValue)} tone="accent" />
      <Stat label="Total cash" value={fmt(totals.totalCash)} />
      <Stat label="Accounts receivable" value={fmt(totals.receivable)} />
      <Stat label="Accounts payable" value={fmt(totals.payable)} />
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      <Stat label="Delivered orders" value={String(totals.counts.delivered)} />
      <Stat label="Pending orders" value={String(totals.counts.pending)} />
      <Stat label="All-time net profit" value={fmt(totals.allTimeNet)} />
    </div>
    <h2 className="text-lg font-semibold">Month by month</h2>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr>{headers.map((h) => <th key={h} className="border-b border-border p-3 font-medium text-muted-foreground">{h}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row[0]}>{row.map((v, i) => <td key={i} className="border-b border-border p-3">{i === 0 ? v : fmt(Number(v))}</td>)}</tr>)}</tbody>
    </table></div>
  </section>;
}
