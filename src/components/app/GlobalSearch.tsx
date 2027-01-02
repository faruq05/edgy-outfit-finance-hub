import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useRows } from "@/lib/v3";

export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const orders = useRows<any>("orders", { order: "created_at" });
  const items = useRows<any>("stock_items", { order: "name", asc: true });
  const customers = useRows<any>("customers", { order: "name", asc: true });
  const hit = (...v: (string | null | undefined)[]) => v.some((x) => x?.toLowerCase().includes(needle));
  const o = needle ? (orders.data ?? []).filter((r: any) => !r.archived_at && !r.voided_at && hit(r.order_no, r.customer_name, r.phone)).slice(0, 5) : [];
  const p = needle ? (items.data ?? []).filter((r: any) => !r.voided_at && hit(r.name, r.sku)).slice(0, 5) : [];
  const c = needle ? (customers.data ?? []).filter((r: any) => !r.voided_at && hit(r.name, r.phone)).slice(0, 4) : [];
  const route = (m: string) => (m === "accessory" ? "/accessories" : m === "dtf" ? "/dtf" : "/products");
  return (
    <div className="relative max-w-md">
      <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
      <Input aria-label="Global search" placeholder="Search orders, customers, products…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
      {needle && (
        <div className="absolute top-11 z-50 w-full rounded-lg border border-border bg-popover p-2 text-sm shadow-sm">
          {o.map((r: any) => <Link key={r.id} to="/orders" onClick={() => setQuery("")} className="block rounded-md p-2 hover:bg-accent">{r.order_no} · {r.customer_name ?? "—"}</Link>)}
          {c.map((r: any) => <Link key={r.id} to="/customers" onClick={() => setQuery("")} className="block rounded-md p-2 hover:bg-accent">{r.name} · {r.phone ?? "—"}</Link>)}
          {p.map((r: any) => <Link key={r.id} to={route(r.module) as never} onClick={() => setQuery("")} className="block rounded-md p-2 hover:bg-accent">{r.name} · {r.sku ?? "—"}</Link>)}
          {!o.length && !p.length && !c.length && <p className="p-2 text-muted-foreground">No matching records.</p>}
        </div>
      )}
    </div>
  );
}
