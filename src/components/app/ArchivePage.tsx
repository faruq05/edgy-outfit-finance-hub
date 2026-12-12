import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArchiveRestore, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable-client";
import { supabase } from "@/integrations/supabase/client";
import { customerDirectory } from "@/lib/customers";
import { useFinance, useMyRoles, type TableName } from "@/lib/data";
import { fmt } from "@/lib/finance";
import { setArchived, type ArchiveTable } from "./ArchiveActions";

const tabs = ["Orders", "Purchases", "Customers"] as const;
type Tab = (typeof tabs)[number];

interface Line {
  id: string;
  table: ArchiveTable;
  /** Every record id this line stands for (a customer stands for all their archived orders). */
  ids: string[];
  cells: string[];
}

const when = (v: string | null | undefined) => (v ? v.slice(0, 10) : "—");

export function ArchivePage() {
  const query = useFinance();
  const roles = useMyRoles();
  const { data: session } = lovable.auth.useSession();
  const admin = Boolean(roles.data?.some((r) => r.user_id === session?.user.id && r.role === "admin"));
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("Orders");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const view = useMemo(() => {
    const d = query.data;
    if (!d) return null;
    const archivedOrders = d.orders.filter((o) => o.archived_at);
    const ordersTab: { headers: string[]; lines: Line[] } = {
      headers: ["Date", "Order no.", "Customer", "Product", "Qty", "Status", "Archived"],
      lines: archivedOrders
        .sort((a, b) => b.order_date.localeCompare(a.order_date))
        .map((o) => ({ id: o.id, table: "orders", ids: [o.id], cells: [o.order_date, o.order_no, o.customer_name ?? "—", o.product_name, String(o.qty), o.status, when(o.archived_at)] })),
    };
    const purchases: Line[] = [
      ...d.inventory.filter((r) => r.archived_at).map((r): Line => ({ id: `i:${r.id}`, table: "inventory_purchases", ids: [r.id], cells: [r.purchase_date, "Inventory", r.product_name, String(r.pieces), fmt(r.amount), when(r.archived_at)] })),
      ...d.accessories.filter((r) => r.archived_at).map((r): Line => ({ id: `a:${r.id}`, table: "accessory_purchases", ids: [r.id], cells: [r.purchase_date, "Accessory", r.item, String(r.qty), fmt(r.qty * r.rate), when(r.archived_at)] })),
      ...d.assets.filter((r) => r.archived_at).map((r): Line => ({ id: `s:${r.id}`, table: "asset_purchases", ids: [r.id], cells: [r.purchase_date, "Asset", r.item, String(r.qty), fmt(r.qty * r.rate), when(r.archived_at)] })),
    ].sort((a, b) => (b.cells[0] ?? "").localeCompare(a.cells[0] ?? ""));
    const purchasesTab = { headers: ["Date", "Kind", "Item", "Qty", "Amount", "Archived"], lines: purchases };

    // A customer is archived when every one of their orders is archived.
    const activeKeys = new Set(customerDirectory({ ...d, orders: d.orders.filter((o) => !o.archived_at) }).map((c) => c.key));
    const customersTab = {
      headers: ["Customer", "Phone", "Orders", "Billed", "Last order"],
      lines: customerDirectory({ ...d, orders: archivedOrders })
        .filter((c) => !activeKeys.has(c.key))
        .map((c): Line => ({ id: c.key, table: "orders", ids: c.orderIds, cells: [c.name || "—", c.phone || "—", String(c.orders), fmt(c.billed), c.lastOrder] })),
    };
    return { Orders: ordersTab, Purchases: purchasesTab, Customers: customersTab };
  }, [query.data]);

  if (query.isPending) return <p className="text-muted-foreground">Loading archive…</p>;
  if (query.error || !view) return <p className="text-destructive">Could not load the archive: {query.error?.message}</p>;
  const current = view[tab];
  const picked = current.lines.filter((l) => selected.has(l.id));

  async function run(action: "restore" | "delete") {
    if (!picked.length) return;
    const count = picked.reduce((n, l) => n + l.ids.length, 0);
    const message = action === "restore"
      ? `Restore ${count} record(s) to the working lists?`
      : `Permanently delete ${count} archived record(s)? This cannot be undone and it WILL change your totals (cash, profit, stock and break-even), because those figures are built from these records.`;
    if (!confirm(message)) return;
    setBusy(true);
    try {
      for (const table of new Set(picked.map((l) => l.table))) {
        const ids = picked.filter((l) => l.table === table).flatMap((l) => l.ids);
        if (action === "restore") await setArchived(table, ids, null);
        else {
          const { error } = await supabase.from(table as TableName).delete().in("id" as never, ids as never);
          if (error) throw new Error(error.message);
        }
      }
      setSelected(new Set());
      await qc.invalidateQueries({ queryKey: ["table"] });
      toast.success(action === "restore" ? "Restored" : "Deleted");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Archive</h1>
        <p className="text-sm text-muted-foreground">
          Orders and purchases are archived from their own pages once they are more than a month old. Archived records stay in every total, and a customer is archived when all of their orders are. Delete is a separate, manual choice.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Archive sections">
        {tabs.map((t) => (
          <Button key={t} type="button" size="sm" role="tab" aria-selected={tab === t} variant={tab === t ? "default" : "ghost"} onClick={() => { setTab(t); setSelected(new Set()); }}>
            {t} ({view[t].lines.length})
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={!picked.length || busy} onClick={() => void run("restore")}>
          <ArchiveRestore className="size-4" /> Restore{picked.length ? ` (${picked.length})` : ""}
        </Button>
        {admin ? (
          <Button size="sm" variant="destructive" disabled={!picked.length || busy} onClick={() => void run("delete")}>
            <Trash2 className="size-4" /> Delete permanently
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">Only administrators can delete archived records.</span>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="w-8 p-3">
                <input type="checkbox" aria-label="Select all" className="accent-primary" checked={current.lines.length > 0 && picked.length === current.lines.length} onChange={() => setSelected(picked.length === current.lines.length ? new Set() : new Set(current.lines.map((l) => l.id)))} />
              </th>
              {current.headers.map((h) => <th key={h} className="whitespace-nowrap p-3 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {current.lines.map((l) => (
              <tr key={l.id} className="border-b border-border/60 last:border-0 hover:bg-accent/40">
                <td className="p-3">
                  <input type="checkbox" aria-label="Select row" className="accent-primary" checked={selected.has(l.id)} onChange={() => setSelected((old) => { const next = new Set(old); if (next.has(l.id)) next.delete(l.id); else next.add(l.id); return next; })} />
                </td>
                {l.cells.map((c, i) => <td key={i} className="whitespace-nowrap p-3">{c}</td>)}
              </tr>
            ))}
            {current.lines.length === 0 && <tr><td colSpan={current.headers.length + 1} className="p-10 text-center text-muted-foreground">Nothing archived here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
