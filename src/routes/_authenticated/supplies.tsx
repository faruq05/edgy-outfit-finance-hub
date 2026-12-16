import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockAdjustDialog } from "@/components/app/StockAdjust";
import { useSupplyStock } from "@/lib/stock";
import { fmt } from "@/lib/finance";

export const Route = createFileRoute("/_authenticated/supplies")({
  head: () => ({
    meta: [
      { title: "Accessories — Edgy Outfit" },
      { name: "description", content: "Accessories and supplies stock for Edgy Outfit." },
      { property: "og:title", content: "Accessories — Edgy Outfit" },
      { property: "og:description", content: "Accessories and supplies stock for Edgy Outfit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  const stock = useSupplyStock();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | undefined>(undefined);
  const rows = [...(stock.data ?? [])].sort((a, b) => a.item.localeCompare(b.item));
  const items = rows.map((r) => ({
    name: r.item,
    stock: r.quantity,
    avgCost: r.quantity > 0 ? Math.round((r.value / r.quantity) * 100) / 100 : 0,
  }));
  const total = rows.reduce((s, r) => s + r.value, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold">Accessories</h1>
          <p className="text-sm text-muted-foreground">
            Packaging and supplies: poly bags, tape, stickers, tags. Purchases add stock at weighted
            average cost (record them in{" "}
            <Link to="/purchases" className="underline">
              Purchases
            </Link>
            ). Orders that use packaging reduce this stock when Delivered.
          </p>
        </div>
        <Button
          onClick={() => {
            setStart(undefined);
            setOpen(true);
          }}
        >
          <Plus className="size-4" /> Add item / adjust stock
        </Button>
      </div>
      <div className="rounded-lg border bg-card p-4">
        <div className="mb-2 text-sm text-muted-foreground">
          Total accessories inventory value:{" "}
          <strong className="text-foreground">{fmt(total)}</strong>
        </div>
        {stock.isPending ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : stock.error ? (
          <p className="text-sm text-destructive">{(stock.error as Error).message}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No accessories yet. Add an item with its opening stock, or record a purchase.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-1">Item</th>
                  <th className="text-right">Current stock</th>
                  <th className="text-right">Average cost</th>
                  <th className="text-right">Inventory value</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.item} className="border-t">
                    <td className="py-1.5">{r.item}</td>
                    <td className={"text-right " + (r.quantity <= 0 ? "text-destructive" : "")}>
                      {r.quantity}
                    </td>
                    <td className="text-right">
                      {r.quantity > 0 ? fmt(r.value / r.quantity) : "—"}
                    </td>
                    <td className="text-right">{fmt(r.value)}</td>
                    <td className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setStart(r.item);
                          setOpen(true);
                        }}
                      >
                        <SlidersHorizontal className="size-4" /> Adjust
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {open ? (
        <StockAdjustDialog
          open={open}
          onOpenChange={setOpen}
          kind="accessory"
          items={items}
          startItem={start}
        />
      ) : null}
    </div>
  );
}
