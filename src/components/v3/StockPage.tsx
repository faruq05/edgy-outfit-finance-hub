import { useMemo, useState } from "react";
import { PackagePlus, SlidersHorizontal, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Page, Section, Stats, Stat, DataTable, Modal, F, Grid, TextIn, WalletSelect, SupplierSelect, Pill, NativeSelect, Button, Input, ConfirmButton } from "./kit";
import { money, num, today, useIsAdmin, useRows, useRun, useSaveRow, type Row } from "@/lib/v3";

export type StockModule = "product" | "accessory" | "dtf";
const LABEL: Record<StockModule, { one: string; many: string; hint: string }> = {
  product: { one: "product", many: "Products", hint: "Existing stock (Old) and new purchases (New). Orders reduce this stock when they are confirmed as a sale." },
  accessory: { one: "accessory", many: "Accessories", hint: "Accessory and packaging stock with Old/New entry. Choose an accessory on an order to reduce its stock." },
  dtf: { one: "DTF item", many: "DTF", hint: "DTF materials and stock. Stock reduces only when a real DTF item is selected on an order; a typed design or printing cost never reduces stock." },
};

export function StockPage({ module }: { module: StockModule }) {
  const L = LABEL[module];
  const isAdmin = useIsAdmin();
  const items = useRows<Row>("stock_item_summary", { eq: { module }, order: "name", asc: true });
  const [entry, setEntry] = useState<{ item?: string; type?: "old" | "new" } | null>(null);
  const [edit, setEdit] = useState<Row | null>(null);
  const [adjust, setAdjust] = useState<Row | null>(null);
  const [q, setQ] = useState("");
  const list = (items.data ?? []).filter((i) => !i.archived_at && `${i.name} ${i.sku ?? ""} ${i.category ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const qty = (items.data ?? []).reduce((s, i) => s + Number(i.qty_on_hand), 0);
  const val = (items.data ?? []).reduce((s, i) => s + Number(i.stock_value), 0);
  const run = useRun();

  return (
    <Page title={L.many} subtitle={L.hint} actions={
      <Button onClick={() => setEntry({})}><PackagePlus className="size-4" /> Add stock (Old / New)</Button>}>
      <Stats>
        <Stat label="Items" value={(items.data ?? []).length} />
        <Stat label="Available quantity" value={num(qty)} />
        <Stat label="Inventory value" value={money(val)} hint="Quantity and value are tracked separately" />
        <Stat label="Low stock" value={(items.data ?? []).filter((i) => i.is_low && i.is_active).length} tone={(items.data ?? []).some((i) => i.is_low && i.is_active) ? "bad" : undefined} />
      </Stats>
      <Input placeholder={`Search ${L.many.toLowerCase()} by name or SKU…`} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
      <DataTable rows={list} loading={items.isLoading} empty={`No ${L.many.toLowerCase()} yet. Use Add stock (Old / New) and type a new name to create one.`} cols={[
        { h: "SKU", cell: (r) => r.sku ?? "—" },
        { h: "Name", cell: (r) => <span className="font-medium">{r.name}</span> },
        { h: "Category", cell: (r) => r.category ?? "—" },
        { h: "Available", right: true, cell: (r) => <>{num(r.qty_on_hand)} {r.unit}</> },
        { h: "Avg Cost", right: true, cell: (r) => money(r.avg_cost) },
        { h: "Inventory Value", right: true, cell: (r) => money(r.stock_value) },
        { h: "Old / New Added", right: true, cell: (r) => `${num(r.qty_old_added)} / ${num(r.qty_new_added)}` },
        { h: "Status", cell: (r) => !r.is_active ? <Pill tone="neutral">Inactive</Pill> : r.is_low ? <Pill tone="danger">Low Stock</Pill> : <Pill tone="info">In Stock</Pill> },
        { h: "", cell: (r) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" onClick={() => setEntry({ item: r.id })}>Add stock</Button>
          <Button size="icon" variant="ghost" aria-label="Edit item" onClick={() => setEdit(r)}><Pencil className="size-4" /></Button>
          {isAdmin && <Button size="icon" variant="ghost" aria-label="Adjust stock" title="Stock count correction" onClick={() => setAdjust(r)}><SlidersHorizontal className="size-4" /></Button>}
          {isAdmin && <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("delete_stock_item", { _id: r.id, _reason: w }, "Item deleted"); }}><p className="text-sm text-muted-foreground">Voids every Old and New entry of this item: their stock, wallet payments and payables are reversed. Refused while orders use it.</p></ConfirmButton>}
        </div> },
      ]} />

      {entry && <EntryDialog module={module} items={items.data ?? []} initial={entry} onClose={() => setEntry(null)} />}
      {edit && <ItemDialog module={module} row={edit} existing={items.data ?? []} onClose={() => setEdit(null)} onCreated={() => setEdit(null)} />}
      {adjust && <AdjustDialog row={adjust} onClose={() => setAdjust(null)} />}
    </Page>
  );
}

function ItemDialog({ module, row, existing, onClose, onCreated }: { module: StockModule; row: Row | null; existing: Row[]; onClose: () => void; onCreated: (id: string) => void }) {
  const save = useSaveRow("stock_items");
  const [name, setName] = useState(row?.name ?? ""); const [sku, setSku] = useState(row?.sku ?? ""); const [cat, setCat] = useState(row?.category ?? "");
  const [unit, setUnit] = useState(row?.unit ?? "pcs"); const [price, setPrice] = useState(String(row?.selling_price ?? "")); const [low, setLow] = useState(row?.low_stock_level == null ? "" : String(row.low_stock_level));
  const [active, setActive] = useState(row?.is_active ?? true);
  const dup = !row && name.trim().length > 1 ? existing.find((i) => i.name.toLowerCase().trim() === name.toLowerCase().trim() || (sku.trim() && i.sku?.toLowerCase().trim() === sku.toLowerCase().trim())) : undefined;
  const similar = !row && !dup && name.trim().length > 2 ? existing.filter((i) => i.name.toLowerCase().includes(name.toLowerCase().trim())).slice(0, 3) : [];
  return (
    <Modal open onClose={onClose} title={row ? `Edit ${row.name}` : `New ${LABEL[module].one}`} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!name.trim() || !!dup} onClick={async () => {
        const v = { module, name: name.trim(), sku: sku.trim() || null, category: cat.trim() || null, unit: unit.trim() || "pcs", selling_price: Number(price || 0), low_stock_level: low === "" ? null : Number(low), is_active: active };
        const ok = await save(row?.id, row ? { ...v, module: undefined } : v);
        if (ok) { if (row) onClose(); else { const { data } = await (await import("@/integrations/supabase/client")).supabase.from("stock_items").select("id").eq("module", module).eq("name", v.name).single(); onCreated(data?.id ?? ""); } }
      }}>{row ? "Save" : "Create and add stock"}</Button>
    </>}>
      <Grid>
        <F label="Name"><TextIn value={name} set={setName} autoFocus /></F>
        <F label="SKU (optional)"><TextIn value={sku} set={setSku} /></F>
        <F label="Category *"><TextIn value={cat} set={setCat} /></F>
        <F label="Unit"><TextIn value={unit} set={setUnit} /></F>
        {module !== "dtf" && <F label="Selling price (BDT)"><TextIn type="number" value={price} set={setPrice} /></F>}
        <F label="Low-stock level" hint="Blank uses the default from Settings"><TextIn type="number" value={low} set={setLow} /></F>
      </Grid>
      {row && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active</label>}
      {dup && <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm">“{dup.name}” already exists. Add quantity to the existing item instead of creating a duplicate. <Button size="sm" variant="outline" onClick={() => onCreated(dup.id)}>Add stock to it</Button></p>}
      {similar.length > 0 && <p className="rounded-md border border-border p-2 text-sm text-muted-foreground">Similar items: {similar.map((s) => s.name).join(", ")}. Check you are not creating a duplicate.</p>}
    </Modal>
  );
}

/** One form for OLD and NEW. Search an existing item by name or SKU, or type a new name to create it here. */
function EntryDialog({ module, items, initial, onClose }: { module: StockModule; items: Row[]; initial: { item?: string; type?: "old" | "new" }; onClose: () => void }) {
  const run = useRun();
  const [query, setQuery] = useState(""); const [item, setItem] = useState(initial.item ?? ""); const [type, setType] = useState<"old" | "new">(initial.type ?? "new");
  const chosen = items.find((i) => i.id === item);
  const [sku, setSku] = useState(""); const [cat, setCat] = useState(""); const [low, setLow] = useState("");
  const [qty, setQty] = useState(""); const [cost, setCost] = useState(""); const [date, setDate] = useState(today()); const [note, setNote] = useState("");
  const [supplier, setSupplier] = useState(""); const [party, setParty] = useState(""); const [wallet, setWallet] = useState(""); const [paid, setPaid] = useState("0");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const name = (chosen?.name ?? query).trim();
  const matches = !chosen && query.trim().length >= 3 ? items.filter((i) => i.is_active && `${i.name} ${i.sku ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 6) : [];
  const dupNew = !chosen && name.length > 0 && items.some((i) => i.name.toLowerCase() === name.toLowerCase() || (sku.trim() && i.sku?.toLowerCase() === sku.trim().toLowerCase()));
  const total = Math.round(Number(qty || 0) * Number(cost || 0) * 100) / 100;
  const paidN = type === "new" && paid !== "" ? Number(paid) : 0;
  const unpaid = Math.round((total - paidN) * 100) / 100;
  // Mandatory rules (kept short on purpose): name, category for new items, quantity, cost; payment rules for NEW only.
  const missing: string[] = [];
  if (!chosen && !name) missing.push("Item name is mandatory.");
  if (!chosen && !cat.trim()) missing.push("Category is mandatory for a new item.");
  if (!(Number(qty) > 0)) missing.push("Quantity is mandatory and must be more than zero.");
  if (cost === "" || Number(cost) < 0) missing.push("Cost per unit is mandatory.");
  if (!date) missing.push("Date is mandatory.");
  if (dupNew) missing.push("An item with this name or SKU already exists. Choose it from the list.");
  if (type === "new" && paidN < 0) missing.push("Amount paid now cannot be negative.");
  if (type === "new" && paidN > total) missing.push("Amount paid now cannot be more than the total cost.");
  if (type === "new" && paidN > 0 && !wallet) missing.push("Paid from wallet is mandatory when an amount is paid now.");
  if (type === "new" && unpaid > 0 && !supplier && !party.trim()) missing.push("Supplier / person owed is mandatory when an amount remains unpaid.");
  const problem = missing.join(" ");
  const save = async () => {
    setBusy(true); setErr("");
    try {
      let id = chosen?.id as string | undefined;
      if (!id) {
        const { data, error } = await supabase.from("stock_items").insert({ module, name, sku: sku.trim() || null, category: cat.trim() || null, unit: "pcs", selling_price: 0, low_stock_level: low === "" ? null : Number(low) }).select("id").single();
        if (error || !data) { setErr(error?.code === "23505" ? "This name or SKU already exists." : error?.message ?? "Could not create the item."); return; }
        id = data.id as string;
      }
      const r = await run("post_stock_entry", { _item: id, _type: type, _qty: Number(qty), _unit_cost: Number(cost || 0), _date: date, _note: note || null,
        _supplier: supplier || null, _supplier_name: party.trim() || null, _wallet: wallet || null, _paid: type === "new" ? paidN : null }, type === "old" ? "Old stock added" : "New stock added");
      if (r.ok) onClose();
      else setErr("The stock was not saved. Your entries are still here; fix the message and try again. If the item was just created, it stays in the list.");
    } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={busy ? () => undefined : onClose} title={`Add ${LABEL[module].one} stock`} description="OLD = stock you already had (no cash, no expense, no payable). NEW = a purchase you made (cash and payable are recorded)." footer={<>
      <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
      <Button disabled={busy} onClick={() => { if (problem) { setErr(problem); return; } void save(); }}>{busy ? "Saving…" : "Save entry"}</Button></>}>
      <div className="flex gap-2">
        {(["old", "new"] as const).map((t) => <Button key={t} variant={type === t ? "default" : "outline"} onClick={() => setType(t)} disabled={busy}>{t === "old" ? "OLD (existing stock)" : "NEW (purchase)"}</Button>)}
      </div>
      <F label={chosen ? "Item" : "Item name or SKU *"} hint={chosen ? "" : "Type at least 3 letters to search. Type a name that is not listed to create the item here."}>
        {chosen ? <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"><span><b>{chosen.name}</b>{chosen.sku ? ` · ${chosen.sku}` : ""} · {num(chosen.qty_on_hand)} in stock</span><Button size="sm" variant="ghost" onClick={() => { setItem(""); setQuery(""); }} disabled={busy}>Change</Button></div>
          : <TextIn value={query} set={setQuery} placeholder="e.g. Basic T-shirt or TS001" />}
      </F>
      {matches.length > 0 && <ul className="max-h-48 overflow-y-auto rounded-md border divide-y">{matches.map((i) => <li key={i.id}><button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => { setItem(i.id); setQuery(""); }}><span>{i.name}{i.sku ? ` · ${i.sku}` : ""}</span><span className="text-muted-foreground">{num(i.qty_on_hand)} in stock</span></button></li>)}</ul>}
      {!chosen && name && <Grid>
        <F label="SKU (optional)"><TextIn value={sku} set={setSku} /></F>
        <F label="Category"><TextIn value={cat} set={setCat} /></F>
        <F label="Low stock threshold" hint="Optional. At or below this many pieces the item shows Low Stock"><TextIn type="number" value={low} set={setLow} placeholder="5" /></F>
      </Grid>}
      <Grid cols={3}>
        <F label="Quantity *"><TextIn type="number" value={qty} set={setQty} /></F>
        <F label={type === "old" ? "Cost per unit (what you paid before) *" : "Cost per unit *"}><TextIn type="number" value={cost} set={setCost} /></F>
        <F label="Date *"><TextIn type="date" value={date} set={setDate} /></F>
      </Grid>
      <p className="text-sm">Total cost: <b>{money(total)}</b>{type === "new" && <> · Remaining payable: <b>{money(Math.max(unpaid, 0))}</b></>}</p>
      <div className={type === "old" ? "pointer-events-none opacity-60" : undefined} aria-disabled={type === "old"}>
      <Grid>
        <F label="Supplier / person owed" hint={type === "old" ? "Optional. Not used for OLD stock" : "Mandatory if an amount remains unpaid"}><SupplierSelect value={supplier} set={setSupplier} /></F>
        {!supplier && <F label="…or person owed (for the unpaid part)"><TextIn value={party} set={setParty} disabled={type === "old"} /></F>}
        <F label="Paid from wallet" hint={type === "old" ? "Optional. OLD stock never moves cash" : "Mandatory if an amount is paid now"}><WalletSelect value={wallet} set={setWallet} allowNone="No payment now" /></F>
        <F label="Amount paid now" hint={type === "old" ? "Optional. OLD stock never moves cash" : "Default 0. Mandatory field"}><TextIn type="number" value={type === "old" ? "" : paid} set={setPaid} disabled={type === "old"} /></F>
      </Grid>
      </div>
      <F label="Note"><TextIn value={note} set={setNote} /></F>
      {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
      {err && <p className="text-sm text-destructive">{err}</p>}
    </Modal>
  );
}

function AdjustDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const run = useRun(); const [d, setD] = useState(""); const [why, setWhy] = useState(""); const [cost, setCost] = useState("");
  return (
    <Modal open onClose={onClose} title={`Stock count correction: ${row.name}`} description="Administrator only. Positive adds stock, negative removes it at average cost. A reason is required and is kept in the Activity log." footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!Number(d) || why.trim().length < 3} onClick={async () => { const r = await run("adjust_stock", { _item: row.id, _qty_delta: Number(d), _reason: why, _unit_cost: cost ? Number(cost) : null }, "Stock adjusted"); if (r.ok) onClose(); }}>Apply</Button></>}>
      <p className="text-sm">On hand now: <b>{num(row.qty_on_hand)}</b></p>
      <Grid><F label="Change in quantity (+/−)"><TextIn type="number" value={d} set={setD} /></F>
      {Number(d) > 0 && <F label="Cost per unit (optional)"><TextIn type="number" value={cost} set={setCost} /></F>}</Grid>
      <F label="Reason"><TextIn value={why} set={setWhy} /></F>
    </Modal>
  );
}
