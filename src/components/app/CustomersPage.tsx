import { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useFinance } from "@/lib/data";
import { customerDirectory } from "@/lib/customers";
import { download, toCSV } from "@/lib/export";
import { fmt } from "@/lib/finance";
import { Stat } from "./CrudPage";

export function CustomersPage() {
  const query = useFinance();
  const [q, setQ] = useState("");
  const all = useMemo(() => (query.data ? customerDirectory(query.data) : []), [query.data]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((c) => `${c.name} ${c.phone} ${c.address}`.toLowerCase().includes(needle)) : all;
  }, [all, q]);
  if (query.isPending) return <p className="text-muted-foreground">Loading customers…</p>;
  if (query.error) return <p className="text-destructive">Could not load customers: {query.error.message}</p>;
  const repeat = all.filter((c) => c.delivered > 1).length;
  const exportCsv = () =>
    download(
      `customers-${new Date().toISOString().slice(0, 10)}.csv`,
      toCSV(
        ["Customer", "Phone", "Address", "Orders", "Delivered", "Returned/cancelled", "Billed (BDT)", "Profit (BDT)", "Last order"],
        rows.map((c) => [c.name, c.phone, c.address, c.orders, c.delivered, c.returnedCancelled, Math.round(c.billed), Math.round(c.profit), c.lastOrder]),
      ),
    );
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
          <p className="text-sm text-muted-foreground">Built from your orders. Orders with the same phone number (or the same name when there is no phone) count as one customer.</p>
        </div>
        <Button variant="secondary" onClick={exportCsv}>
          <Download className="size-4" /> CSV
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Customers" value={String(all.length)} />
        <Stat label="Repeat customers" value={String(repeat)} />
        <Stat label="Total billed" value={fmt(all.reduce((a, c) => a + c.billed, 0))} tone="accent" />
      </div>
      <div className="relative max-w-md">
        <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
        <Input className="pl-8" placeholder="Search name, phone or address…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              {["Customer", "Phone", "Orders", "Delivered", "Returned/cancelled", "Billed", "Profit", "Last order"].map((h) => (
                <th key={h} className="whitespace-nowrap p-3 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.key} className="border-b border-border/60 last:border-0 hover:bg-accent/40">
                <td className="p-3">
                  <div className="font-medium">{c.name || "—"}</div>
                  {c.address && <div className="max-w-64 truncate text-xs text-muted-foreground">{c.address}</div>}
                </td>
                <td className="whitespace-nowrap p-3">{c.phone || "—"}</td>
                <td className="p-3">{c.orders}</td>
                <td className="p-3">{c.delivered}</td>
                <td className="p-3">{c.returnedCancelled}</td>
                <td className="whitespace-nowrap p-3">{fmt(c.billed)}</td>
                <td className="whitespace-nowrap p-3">{fmt(c.profit)}</td>
                <td className="whitespace-nowrap p-3">{c.lastOrder}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={8} className="p-10 text-center text-muted-foreground">No customers found. They appear here once orders have a customer name or phone.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
