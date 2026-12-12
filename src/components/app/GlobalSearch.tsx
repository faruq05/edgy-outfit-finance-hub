import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useFinance } from "@/lib/data";

export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const { data, error } = useFinance();
  const needle = query.trim().toLowerCase();
  const orders = needle ? (data?.orders ?? []).filter((r) => !r.archived_at).filter((r) => [r.order_no, r.customer_name, r.phone].some((v) => v?.toLowerCase().includes(needle))).slice(0, 5) : [];
  const products = needle ? (data?.products ?? []).filter((r) => [r.name, r.sku].some((v) => v?.toLowerCase().includes(needle))).slice(0, 5) : [];
  return (
    <div className="relative max-w-md">
      <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
      <Input aria-label="Global search" placeholder="Search orders, customers, products…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
      {needle && (
        <div className="absolute top-11 z-50 w-full rounded-lg border border-border bg-popover p-2 text-sm shadow-sm">
          {error ? <p className="p-2 text-destructive">Search unavailable.</p> : !data ? <p className="p-2">Searching…</p> : (
            <>
              {orders.map((r) => <Link key={r.id} to="/orders" search={{ q: r.order_no } as never} onClick={() => setQuery("")} className="block rounded-md p-2 hover:bg-accent">{r.order_no} · {r.customer_name ?? "—"}</Link>)}
              {products.map((r) => <Link key={r.id} to="/products" search={{ q: r.name } as never} onClick={() => setQuery("")} className="block rounded-md p-2 hover:bg-accent">{r.name} · {r.sku ?? "—"}</Link>)}
              {!orders.length && !products.length && <p className="p-2 text-muted-foreground">No matching records.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
