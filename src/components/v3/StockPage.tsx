import { useMemo, useState } from "react";
import { Plus, PackagePlus, SlidersHorizontal, Pencil } from "lucide-react";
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
  const entries = useRows<Row>("stock_entries", { order: "created_at" });
  const [entry, setEntry] = useState<{ item?: string; type?: "old" | "new" } | null>(null);
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [adjust, setAdjust] = useState<Row | null>(null);
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data]);
  const list = (items.data ?? []).filter((i) => !i.archived_at && `${i.name} ${i.sku ?? ""} ${i.category ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const myEntries = (entries.data ?? []).filter((e) => byId.has(e.item_id));
  const qty = (items.data ?? []).reduce((s, i) => s + Number(i.qty_on_hand), 0);
  const val = (items.data ?? []).reduce((s, i) => s + Number(i.stock_value), 0);
  const run = useRun();

  return (
    <Page title={L.many} subtitle={L.hint} actions={<>
      <Button variant="outline" onClick={() => setEdit("new")}><Plus className="size-4" /> New {L.one}</Button>
      <Button onClick={() => setEntry({})}><PackagePlus className="size-4" /> Add stock (Old / New)</Button>
    </>}>
      <Stats>
        <Stat label="Items" value={(items.data ?? []).length} />
        <Stat label="Available quantity" value={num(qty)} />
        <Stat label="Inventory value" value={money(val)} hint="Quantity and value are tracked separately" />
        <Stat label="Low stock" value={(items.data ?? []).filter((i) => i.is_low && i.is_active).length} tone={(items.data ?? []).some((i) => i.is_low && i.is_active) ? "bad" : undefined} />
      </Stats>
      <Input placeholder={`Search ${L.many.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
      <DataTable rows={list} loading={items.isLoading} empty={`No ${L.many.toLowerCase()} yet. Create one, then add stock.`} cols={[
        { h: "SKU", cell: (r) => r.sku ?? "—" },
        { h: "Name", cell: (r) => <span className="font-medium">{r.name}</span> },
        { h: "Category", cell: (r) => r.category ?? "—" },
        { h: "Available", right: true, cell: (r) => <>{num(r.qty_on_hand)} {r.unit} {r.is_low && r.is_active && <Pill tone="warning">Low</Pill>}</> },
        { h: "Avg cost", right: true, cell: (r) => money(r.avg_cost) },
        { h: "Inventory value", right: true, cell: (r) => money(r.stock_value) },
        { h: "Old / New added", right: true, cell: (r) => `${num(r.qty_old_added)} / ${num(r.qty_new_added)}` },
        { h: "Price", right: true, hide: module === "dtf", cell: (r) => money(r.selling_price) },
        { h: "Status", cell: (r) => <Pill tone={r.is_active ? "success" : "neutral"}>{r.is_active ? "Active" : "Inactive"}</Pill> },
        { h: "", cell: (r) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" onClick={() => setEntry({ item: r.id })}>Add stock</Button>
          <Button size="icon" variant="ghost" aria-label="Edit item" onClick={() => setEdit(r)}><Pencil className="size-4" /></Button>
          {isAdmin && <Button size="icon" variant="ghost" aria-label="Adjust stock" title="Stock count correction" onClick={() => setAdjust(r)}><SlidersHorizontal className="size-4" /></Button>}
          {isAdmin && <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("delete_stock_item", { _id: r.id, _reason: w }, "Item deleted"); }}><p className="text-sm text-muted-foreground">Voids every Old and New entry of this item: their stock, wallet payments and payables are reversed. Refused while orders use the item. The name can be used again later.</p></ConfirmButton>}
        </div> },
      ]} />

      <Section title="Stock entries" hint="Every Old and New entry. Old entries never touch cash; New entries reduce the wallet by the amount paid and the rest becomes a payable.">
        <DataTable rows={myEntries} cols={[
          { h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> },
          { h: "Date", cell: (r) => r.entry_date },
          { h: "Item", cell: (r) => byId.get(r.item_id)?.name ?? "—" },
          { h: "Type", cell: (r) => <Pill tone={r.voided_at ? "danger" : r.entry_type === "old" ? "info" : "success"}>{r.voided_at ? "Void" : r.entry_type === "old" ? "OLD (existing)" : "NEW (purchase)"}</Pill> },
          { h: "Qty", right: true, cell: (r) => num(r.qty) },
          { h: "Total", right: true, cell: (r) => money(r.total_cost) },
          { h: "Paid", right: true, cell: (r) => r.entry_type === "old" ? "—" : money(r.paid_amount) },
          { h: "Unpaid", right: true, cell: (r) => r.entry_type === "old" ? "—" : money(r.unpaid_amount) },
          { h: "", cell: (r) => isAdmin && !r.voided_at ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (why) => { await run("void_stock_entry", { _id: r.id, _reason: why }, "Entry voided and its effects reversed"); }}>
            <p className="text-sm text-muted-foreground">Reverses the stock, wallet payment and payable of this entry. To correct it, void it and add it again.</p></ConfirmButton> : null },
        ]} />
      </Section>

      {entry && <EntryDialog module={module} items={items.data ?? []} initial={entry} onClose={() => setEntry(null)} />}
      {edit && <ItemDialog module={module} row={edit === "new" ? null : edit} existing={items.data ?? []} onClose={() => setEdit(null)} onCreated={(id) => { setEdit(null); setEntry({ item: id }); }} />}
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
        <F label="Category"><TextIn value={cat} set={setCat} /></F>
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

function EntryDialog({ module, items, initial, onClose }: { module: StockModule; items: Row[]; initial: { item?: string; type?: "old" | "new" }; onClose: () => void }) {
  const run = useRun();
  const [item, setItem] = useState(initial.item ?? ""); const [type, setType] = useState<"old" | "new">(initial.type ?? "new");
  const [qty, setQty] = useState(""); const [cost, setCost] = useState(""); const [date, setDate] = useState(today()); const [note, setNote] = useState("");
  const [supplier, setSupplier] = useState(""); const [party, setParty] = useState(""); const [wallet, setWallet] = useState(""); const [paid, setPaid] = useState("");
  const total = Math.round(Number(qty || 0) * Number(cost || 0) * 100) / 100;
  const paidN = paid === "" ? total : Number(paid);
  return (
    <Modal open onClose={onClose} title={`Add ${LABEL[module].one} stock`} description="OLD = existing stock being brought into the system (no cash moves). NEW = a real purchase." footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!item || !(Number(qty) > 0)} onClick={async () => {
        const r = await run("post_stock_entry", { _item: item, _type: type, _qty: Number(qty), _unit_cost: Number(cost || 0), _date: date, _note: note || null,
          _supplier: supplier || null, _supplier_name: party || null, _wallet: wallet || null, _paid: type === "new" ? paidN : null }, "Stock entry saved");
        if (r.ok) onClose();
      }}>Save entry</Button></>}>
      <div className="flex gap-2">
        {(["old", "new"] as const).map((t) => <Button key={t} variant={type === t ? "default" : "outline"} onClick={() => setType(t)}>{t === "old" ? "OLD (Existing)" : "NEW (Purchase)"}</Button>)}
      </div>
      <F label="Item"><NativeSelect className="w-full" value={item} onChange={(e) => setItem(e.target.value)}>
        <option value="">Choose item…</option>{items.filter((i) => i.is_active).map((i) => <option key={i.id} value={i.id}>{i.sku ? `${i.sku} · ` : ""}{i.name} ({num(i.qty_on_hand)} in stock)</option>)}
      </NativeSelect></F>
      <Grid cols={3}>
        <F label="Quantity"><TextIn type="number" value={qty} set={setQty} /></F>
        <F label={type === "old" ? "Current cost per unit" : "Purchase cost per unit"}><TextIn type="number" value={cost} set={setCost} /></F>
        <F label="Date"><TextIn type="date" value={date} set={setDate} /></F>
      </Grid>
      <p className="text-sm">Total value: <b>{money(total)}</b></p>
      {type === "new" && <>
        <Grid>
          <F label="Supplier"><SupplierSelect value={supplier} set={setSupplier} /></F>
          {!supplier && <F label="…or person owed (for unpaid part)"><TextIn value={party} set={setParty} /></F>}
          <F label="Paid from wallet"><WalletSelect value={wallet} set={setWallet} allowNone="No payment now" /></F>
          <F label="Amount paid now" hint={`Unpaid part (${money(Math.max(total - paidN, 0))}) becomes a supplier payable`}><TextIn type="number" value={paid} set={setPaid} placeholder={String(total)} /></F>
        </Grid>
      </>}
      <F label="Note"><TextIn value={note} set={setNote} /></F>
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
