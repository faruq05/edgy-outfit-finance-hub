import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { saveErrorMessage } from "@/lib/data";

export interface StockItem {
  /** Product id (products only). */
  id?: string;
  name: string;
  stock: number;
  avgCost: number;
}

type Mode = "opening" | "increase" | "decrease";
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Manual opening stock and stock adjustments. These change stock and inventory value only:
 * they never create a purchase, never touch cash and never create a payable.
 */
export function StockAdjustDialog({
  open,
  onOpenChange,
  kind,
  items,
  startItem,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "product" | "accessory";
  items: StockItem[];
  startItem?: string | undefined;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>(
    kind === "accessory" && !startItem ? "opening" : "increase",
  );
  const [item, setItem] = useState(startItem ?? "");
  const [newName, setNewName] = useState("");
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const isNew = mode === "opening" && kind === "accessory";
  const name = (isNew ? newName : item).trim();
  const current = items.find((i) => i.name === name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = Number(qty);
    if (!name) return void toast.error(isNew ? "Enter the item name." : "Choose an item.");
    if (!(q > 0)) return void toast.error("Quantity must be more than zero.");
    if (mode === "decrease" && q > (current?.stock ?? 0))
      return void toast.error(`Only ${current?.stock ?? 0} in stock; you cannot remove ${q}.`);
    const unit =
      mode === "decrease" ? (current?.avgCost ?? 0) : Number(cost || current?.avgCost || 0);
    if (mode !== "decrease" && !(unit >= 0))
      return void toast.error("Cost per piece must be zero or more.");
    setBusy(true);
    const sign = mode === "decrease" ? -1 : 1;
    const label = { opening: "Opening stock", increase: "Stock added", decrease: "Stock removed" }[
      mode
    ];
    const row =
      kind === "product"
        ? {
            purchase_date: date,
            product_name: name,
            product_id: current?.id ?? null,
            pieces: sign * q,
            amount: Math.round(sign * q * unit * 100) / 100,
            paid_from: null,
            kind: mode,
            note: note.trim() || label,
          }
        : {
            purchase_date: date,
            item: name,
            qty: sign * q,
            rate: unit,
            paid_from: null,
            kind: mode,
            note: note.trim() || label,
          };
    const { error } = await supabase
      .from(kind === "product" ? "inventory_purchases" : "accessory_purchases")
      .insert(row as never);
    setBusy(false);
    if (error) {
      toast.error(
        error.code === "23505"
          ? "Opening stock for this item was already entered. Use Add stock or Remove stock instead."
          : saveErrorMessage(error),
      );
      return;
    }
    toast.success(`${label} saved. No cash or payable was created.`);
    setQty("");
    setCost("");
    setNote("");
    await qc.invalidateQueries({ queryKey: ["table"] });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {kind === "product" ? "Adjust product stock" : "Accessories stock"}
          </DialogTitle>
          <DialogDescription>
            Changes stock and inventory value only. It does not create a purchase and does not use
            cash. To record money spent, use Purchases.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 text-sm">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="What to do">
            {(kind === "accessory"
              ? (["opening", "increase", "decrease"] as Mode[])
              : (["increase", "decrease"] as Mode[])
            ).map((m) => (
              <Button
                key={m}
                type="button"
                size="sm"
                variant={mode === m ? "default" : "secondary"}
                onClick={() => setMode(m)}
              >
                {
                  {
                    opening: "New item / opening stock",
                    increase: "Add stock",
                    decrease: "Remove stock",
                  }[m]
                }
              </Button>
            ))}
          </div>
          <label className="grid gap-1">
            <span className="text-muted-foreground">
              {isNew ? "New item name" : kind === "product" ? "Product" : "Item"}
            </span>
            {isNew ? (
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Poly bag, Tape"
              />
            ) : (
              <select
                className="h-9 rounded-md border border-input bg-secondary px-2 text-sm"
                value={item}
                onChange={(e) => setItem(e.target.value)}
              >
                <option value="">Choose…</option>
                {items.map((i) => (
                  <option key={i.name} value={i.name}>
                    {i.name} (stock {i.stock})
                  </option>
                ))}
              </select>
            )}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="text-muted-foreground">Quantity</span>
              <Input
                type="number"
                min={0}
                step="any"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </label>
            {mode !== "decrease" ? (
              <label className="grid gap-1">
                <span className="text-muted-foreground">Cost per piece (BDT)</span>
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={cost}
                  placeholder={current ? String(current.avgCost) : ""}
                  onChange={(e) => setCost(e.target.value)}
                />
              </label>
            ) : (
              <p className="self-end text-muted-foreground">
                Removed at the average cost of {current?.avgCost ?? 0}.
              </p>
            )}
            <label className="grid gap-1">
              <span className="text-muted-foreground">Date</span>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="grid gap-1">
              <span className="text-muted-foreground">Reason (optional)</span>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
