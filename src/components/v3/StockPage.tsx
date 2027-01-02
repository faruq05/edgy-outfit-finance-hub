import { useState } from "react";
import { PackagePlus, SlidersHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Page, Stats, Stat, DataTable, Modal, F, Grid, TextIn, Pill, Button, Input, ConfirmButton, OldNew, PaymentFields } from "./kit";
import { money, num, today, useIsAdmin, useRows, useRun, useSaveRow, type Row } from "@/lib/v3";
import { costToSave, entryDeleteBlock, entryTotal, fillCost, type CostEntry } from "@/lib/v3-calc";

export type StockModule = "product" | "accessory" | "dtf";
const LABEL: Record<StockModule, { one: string; many: string; hint: string }> = {
  product: { one: "product", many: "Products", hint: "Existing stock (Old) and new purchases (New). Orders reduce this stock when they are confirmed as a sale." },
  accessory: { one: "accessory", many: "Accessories", hint: "Accessory and packaging stock with Old/New entry. Choose an accessory on an order to reduce its stock." },
  dtf: { one: "DTF", many: "DTF", hint: "DTF stock by size. Add several sizes in one entry, Old or New. Choose the size on an order to reduce its stock and add its cost." },
};

export function StockPage({ module }: { module: StockModule }) {
  const L = LABEL[module];
  const isAdmin = useIsAdmin();
  const items = useRows<Row>("stock_item_summary", { eq: { module }, order: "name", asc: true });
  const [entry, setEntry] = useState<{ item?: string; type?: "old" | "new" } | null>(null);
  const [edit, setEdit] = useState<Row | null>(null);
  const [adjust, setAdjust] = useState<Row | null>(null);
  const [history, setHistory] = useState<string | null>(null);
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
      <Input placeholder={`Search ${L.many.toLowerCase()} by ${module === "dtf" ? "size" : "name"} or SKU…`} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
      <DataTable rows={list} loading={items.isLoading} empty={`No ${L.many.toLowerCase()} yet. Use Add stock (Old / New) and type a new ${module === "dtf" ? "size" : "name"} to create one.`} cols={[
        { h: "SKU", cell: (r) => r.sku ?? "—" },
        { h: module === "dtf" ? "Size" : "Name", cell: (r) => <span className="font-medium">{r.name}</span> },
        { h: "Category", cell: (r) => r.category ?? "—" },
        { h: "Available", right: true, cell: (r) => <>{num(r.qty_on_hand)} {r.unit}</> },
        { h: "Avg Cost", right: true, cell: (r) => money(r.avg_cost) },
        { h: "Inventory Value", right: true, cell: (r) => money(r.stock_value) },
        { h: "Status", cell: (r) => !r.is_active ? <Pill tone="neutral">Inactive</Pill> : r.is_low ? <Pill tone="danger">Low Stock</Pill> : <Pill tone="info">In Stock</Pill> },
        { h: "", cell: (r) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" onClick={() => setEntry({ item: r.id })}>Add stock</Button>
          <Button size="sm" variant="ghost" onClick={() => setHistory(r.id)}>Entries</Button>
          <Button size="icon" variant="ghost" aria-label="Edit item" onClick={() => setEdit(r)}><Pencil className="size-4" /></Button>
          {isAdmin && <Button size="icon" variant="ghost" aria-label="Adjust stock" title="Stock count correction" onClick={() => setAdjust(r)}><SlidersHorizontal className="size-4" /></Button>}
          {isAdmin && <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("delete_stock_item", { _id: r.id, _reason: w }, "Item deleted"); }}><p className="text-sm text-muted-foreground">Voids every Old and New entry of this item: their stock, wallet payments and payables are reversed. Refused while orders use it.</p></ConfirmButton>}
        </div> },
      ]} />

      {entry && <EntryDialog module={module} items={items.data ?? []} initial={entry} onClose={() => setEntry(null)} />}
      {edit && <ItemDialog module={module} row={edit} onClose={() => setEdit(null)} />}
      {adjust && <AdjustDialog row={adjust} onClose={() => setAdjust(null)} />}
      {history && (items.data ?? []).filter((i) => i.id === history).map((i) => <EntriesDialog key={i.id} item={i} isAdmin={isAdmin} onClose={() => setHistory(null)} />)}
    </Page>
  );
}

function ItemDialog({ module, row, onClose }: { module: StockModule; row: Row; onClose: () => void }) {
  const save = useSaveRow("stock_items");
  const [name, setName] = useState(row.name ?? ""); const [sku, setSku] = useState(row.sku ?? ""); const [cat, setCat] = useState(row.category ?? "");
  const [unit, setUnit] = useState(row.unit ?? "pcs"); const [low, setLow] = useState(row.low_stock_level == null ? "" : String(row.low_stock_level)); const [active, setActive] = useState(row.is_active ?? true);
  return (
    <Modal open onClose={onClose} title={`Edit ${row.name}`} footer={<>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!name.trim()} onClick={async () => { if (await save(row.id, { name: name.trim(), sku: sku.trim() || null, category: cat.trim() || null, unit: unit.trim() || "pcs", low_stock_level: low === "" ? null : Number(low), is_active: active })) onClose(); }}>Save</Button>
    </>}>
      <Grid>
        <F label={module === "dtf" ? "Size" : "Name"}><TextIn value={name} set={setName} autoFocus /></F>
        <F label="SKU (optional)"><TextIn value={sku} set={setSku} /></F>
        <F label="Category"><TextIn value={cat} set={setCat} /></F>
        <F label="Unit"><TextIn value={unit} set={setUnit} /></F>
        <F label="Low stock level" hint="Blank uses the default from Settings"><TextIn type="number" value={low} set={setLow} /></F>
      </Grid>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (inactive items cannot be chosen on orders)</label>
    </Modal>
  );
}

type EntryLine = CostEntry & { item: string; query: string; sku: string; cat: string; low: string };
const blankLine = (item = ""): EntryLine => ({ item, query: "", sku: "", cat: "", low: "", qty: "", unit: "", total: "", basis: "unit" });

/** One form for OLD and NEW: the same fields either way. DTF takes several sizes in one entry. Everything saves together or not at all. */
function EntryDialog({ module, items, initial, onClose }: { module: StockModule; items: Row[]; initial: { item?: string; type?: "old" | "new" }; onClose: () => void }) {
  const run = useRun(); const dtf = module === "dtf"; const nameLabel = dtf ? "Size" : "Item name";
  const [type, setType] = useState<"old" | "new">(initial.type ?? "new");
  const [lines, setLines] = useState<EntryLine[]>([blankLine(initial.item)]);
  const [date, setDate] = useState(today()); const [note, setNote] = useState("");
  const [supplier, setSupplier] = useState(""); const [party, setParty] = useState(""); const [wallet, setWallet] = useState(""); const [paid, setPaid] = useState("0");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [tried, setTried] = useState(false);
  const old = type === "old";
  const upd = (i: number, v: Partial<EntryLine>) => setLines((p) => p.map((l, j) => (j === i ? { ...l, ...fillCost({ ...l, ...v }) } : l)));
  const total = Math.round(lines.reduce((s, l) => s + entryTotal(l), 0) * 100) / 100;
  const paidN = old ? 0 : Number(paid || 0);
  const unpaid = Math.round((total - paidN) * 100) / 100;

  const missing: string[] = [];
  lines.forEach((l, i) => {
    const at = lines.length > 1 ? `Line ${i + 1}: ` : ""; const name = l.query.trim();
    if (!l.item && !name) missing.push(`${at}${nameLabel} is mandatory.`);
    if (!l.item && name && !dtf && !l.cat.trim()) missing.push(`${at}Category is mandatory for a new item.`);
    if (!l.item && name && (items.some((x) => x.name.toLowerCase().trim() === name.toLowerCase() || (l.sku.trim() && x.sku?.toLowerCase().trim() === l.sku.trim().toLowerCase()))
      || lines.some((x, j) => j < i && !x.item && x.query.trim().toLowerCase() === name.toLowerCase()))) missing.push(`${at}“${name}” or its SKU already exists. Choose it from the list.`);
    if (!(Number(l.qty) > 0)) missing.push(`${at}Quantity must be more than zero.`);
    if ((l.basis === "unit" ? l.unit : l.total) === "" || Number(l.unit) < 0 || Number(l.total) < 0) missing.push(`${at}Enter the cost per unit or the total cost.`);
  });
  if (!date) missing.push("Date is mandatory.");
  if (!old && paid === "") missing.push("Amount paid now is mandatory. Type 0 if nothing is paid yet.");
  if (!old && paidN < 0) missing.push("Amount paid now cannot be negative.");
  if (!old && paidN > total) missing.push("Amount paid now cannot be more than the total cost.");
  if (!old && paidN > 0 && !wallet) missing.push("Choose the wallet the money is paid from.");
  if (!old && unpaid > 0 && !supplier && !party.trim()) missing.push("Name the supplier or person who is owed the unpaid part.");

  const save = async () => {
    setBusy(true); setErr("");
    try {
      const r = await run("post_stock_batch", { _module: module, _type: type, _date: date, _note: note || null,
        _lines: lines.map((l) => ({ ...(l.item ? { item_id: l.item } : { name: l.query.trim(), sku: l.sku.trim() || null, category: l.cat.trim() || (dtf ? "DTF" : null), low_stock_level: l.low === "" ? null : Number(l.low) }), qty: Number(l.qty), ...costToSave(l) })),
        _supplier: old ? null : supplier || null, _supplier_name: old ? null : party.trim() || null, _wallet: old ? null : wallet || null, _paid: old ? null : paidN }, old ? "Old stock added" : "New stock added");
      if (r.ok) onClose(); else setErr("Nothing was saved. Your entries are still here; fix the message above and try again.");
    } finally { setBusy(false); }
  };
  return (
    <Modal wide open onClose={busy ? () => undefined : onClose} title={`Add ${LABEL[module].one} stock`} description="OLD = stock you already had: no cash moves. NEW = a purchase: the wallet you choose falls. The form is the same for both." footer={<>
      <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
      <Button disabled={busy} onClick={() => { setTried(true); setErr(""); if (!missing.length) void save(); }}>{busy ? "Saving…" : "Save entry"}</Button></>}>
      <OldNew value={type} set={setType} oldText="OLD (existing stock)" newText="NEW (purchase)" disabled={busy} />
      {lines.map((l, i) => <EntryLineFields key={i} l={l} dtf={dtf} nameLabel={nameLabel} items={items} upd={(v) => upd(i, v)} onRemove={lines.length > 1 ? () => setLines((p) => p.filter((_, j) => j !== i)) : undefined} />)}
      {dtf && <Button size="sm" variant="outline" onClick={() => setLines((p) => [...p, blankLine()])}><Plus className="size-4" /> Add size</Button>}
      <p className="text-sm">Total cost: <b>{money(total)}</b>{!old && <> · Paid now: <b>{money(paidN)}</b> · Remaining payable: <b>{money(Math.max(unpaid, 0))}</b></>}</p>
      <PaymentFields old={old} supplier={supplier} setSupplier={setSupplier} party={party} setParty={setParty} wallet={wallet} setWallet={setWallet} paid={paid} setPaid={setPaid} total={total} />
      <Grid><F label="Date *"><TextIn type="date" value={date} set={setDate} /></F><F label="Note"><TextIn value={note} set={setNote} /></F></Grid>
      {((tried && missing.length > 0) || err) && <p role="alert" className="text-sm text-destructive">{missing.length ? missing.join(" ") : err}</p>}
    </Modal>
  );
}

function EntryLineFields({ l, dtf, nameLabel, items, upd, onRemove }: { l: EntryLine; dtf: boolean; nameLabel: string; items: Row[]; upd: (v: Partial<EntryLine>) => void; onRemove?: (() => void) | undefined }) {
  const chosen = items.find((x) => x.id === l.item); const q = l.query.trim().toLowerCase();
  const matches = !chosen && q.length >= (dtf ? 1 : 2) ? items.filter((x) => x.is_active && `${x.name} ${x.sku ?? ""}`.toLowerCase().includes(q)).slice(0, 6) : [];
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex items-end gap-2">
        <F className="flex-1" label={chosen ? (dtf ? "Size" : "Item") : dtf ? "Size *" : `${nameLabel} or SKU *`} hint={chosen ? "" : dtf ? "Type the size, for example 4 inch. Choose it below if it is listed; a new size is created here." : "Type 2 or 3 letters to search. A name that is not listed creates a new item."}>
          {chosen ? <div className="flex h-9 items-center justify-between rounded-md border border-border px-3 text-sm"><span><b>{chosen.name}</b>{chosen.sku ? ` · ${chosen.sku}` : ""} · {num(chosen.qty_on_hand)} in stock, average cost {money(chosen.avg_cost)}</span><Button size="sm" variant="ghost" onClick={() => upd({ item: "", query: "" })}>Change</Button></div>
            : <TextIn value={l.query} set={(v) => upd({ query: v })} placeholder={dtf ? "e.g. 4 inch" : "e.g. Basic T-shirt or TS001"} />}
        </F>
        {onRemove && <Button size="icon" variant="ghost" aria-label="Remove line" onClick={onRemove}><Trash2 className="size-4" /></Button>}
      </div>
      {matches.length > 0 && <ul className="max-h-48 divide-y overflow-y-auto rounded-md border">{matches.map((x) => <li key={x.id}><button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => upd({ item: x.id, query: "" })}><span>{x.name}{x.sku ? ` · ${x.sku}` : ""}</span><span className="text-muted-foreground">{num(x.qty_on_hand)} in stock</span></button></li>)}</ul>}
      {!chosen && q && <Grid cols={dtf ? 2 : 3}>
        {!dtf && <F label="SKU (optional)"><TextIn value={l.sku} set={(v) => upd({ sku: v })} /></F>}
        {!dtf && <F label="Category *"><TextIn value={l.cat} set={(v) => upd({ cat: v })} /></F>}
        <F label="Low stock level" hint="Blank uses the default from Settings"><TextIn type="number" value={l.low} set={(v) => upd({ low: v })} /></F>
      </Grid>}
      <Grid cols={3}>
        <F label="Quantity *"><TextIn type="number" value={l.qty} set={(v) => upd({ qty: v })} /></F>
        <F label="Cost per unit" hint={l.basis === "total" && l.unit ? "Calculated from the total" : ""}><TextIn type="number" value={l.unit} set={(v) => upd({ unit: v, basis: "unit" })} /></F>
        <F label="or Total cost" hint={l.basis === "unit" && l.total ? "Calculated from the unit cost" : ""}><TextIn type="number" value={l.total} set={(v) => upd({ total: v, basis: "total" })} /></F>
      </Grid>
    </div>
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

/** Every Old and New entry of one item. Deleting one reverses its stock, its payment and what is still owed for it. */
function EntriesDialog({ item, isAdmin, onClose }: { item: Row; isAdmin: boolean; onClose: () => void }) {
  const run = useRun();
  const entries = useRows<Row>("stock_entries", { eq: { item_id: item.id }, order: "created_at" });
  const dues = useRows<Row>("payables_summary", { eq: { ref_type: "stock_entry" } });
  const due = (id: string) => (dues.data ?? []).find((p) => p.ref_id === id && !p.voided_at);
  return (
    <Modal wide open onClose={onClose} title={`Stock entries: ${item.name}`} description="Each Old or New entry of this item. To correct one, delete it and add it again.">
      <p className="text-sm">On hand now: <b>{num(item.qty_on_hand)}</b> · Value: <b>{money(item.stock_value)}</b></p>
      <DataTable rows={(entries.data ?? []).filter((e) => !e.voided_at)} loading={entries.isLoading || dues.isLoading} empty="No entries for this item." cols={[
        { h: "Txn", cell: (r) => r.txn_no }, { h: "Date", cell: (r) => r.entry_date },
        { h: "Type", cell: (r) => <Pill tone={r.entry_type === "old" ? "neutral" : "info"}>{r.entry_type === "old" ? "OLD" : "NEW"}</Pill> },
        { h: "Qty", right: true, cell: (r) => num(r.qty) }, { h: "Unit cost", right: true, cell: (r) => money(r.unit_cost) }, { h: "Total", right: true, cell: (r) => money(r.total_cost) },
        { h: "Paid at entry", right: true, cell: (r) => r.entry_type === "old" ? "—" : money(r.paid_amount) },
        { h: "Still owed", right: true, cell: (r) => { const p = due(r.id); return p ? money(p.remaining) : "—"; } },
        { h: "", hide: !isAdmin, cell: (r) => { const block = entryDeleteBlock(r as never, item as never, Number(due(r.id)?.repaid ?? 0));
          return block ? <span className="block max-w-56 text-xs text-muted-foreground">Cannot be deleted now. {block}</span>
            : <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_stock_entry", { _id: r.id, _reason: w }, "Stock entry deleted"); }}>
              <p className="text-sm text-muted-foreground">{num(r.qty)} {item.unit} leave the stock.{Number(r.paid_amount) > 0 ? ` ${money(r.paid_amount)} goes back to the wallet that paid.` : " No wallet moves."}{due(r.id) ? ` The ${money(due(r.id)?.remaining)} still owed is removed.` : ""} Orders already saved do not change.</p></ConfirmButton>; } },
      ]} />
    </Modal>
  );
}
