import { useRef, useState } from "react";
import { read, utils, write } from "xlsx";
import { Upload, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Page, Section, Stats, Stat, DataTable, Pill, Button, ConfirmButton } from "./kit";
import { download } from "@/lib/export";
import { money, useIsAdmin, useRows, useRun, type Row, today } from "@/lib/v3";

// ---------------- Excel import (opening balances) ----------------
const SHEETS: Record<string, { key: string; module?: string; cols: [string, string][] }> = {
  Wallets: { key: "wallets", cols: [["name", "Wallet name"], ["kind", "Type"], ["opening_balance", "Opening balance"]] },
  Products: { key: "items", module: "product", cols: [["sku", "SKU"], ["name", "Name"], ["category", "Category"], ["unit", "Unit"], ["selling_price", "Selling price"], ["qty", "Quantity"], ["unit_cost", "Cost per unit"], ["date", "Date"]] },
  Accessories: { key: "items", module: "accessory", cols: [["sku", "SKU"], ["name", "Name"], ["category", "Category"], ["unit", "Unit"], ["selling_price", "Selling price"], ["qty", "Quantity"], ["unit_cost", "Cost per unit"], ["date", "Date"]] },
  DTF: { key: "items", module: "dtf", cols: [["sku", "SKU"], ["name", "Name"], ["category", "Category"], ["unit", "Unit"], ["qty", "Quantity"], ["unit_cost", "Cost per unit"], ["date", "Date"]] },
  Assets: { key: "assets", cols: [["name", "Asset"], ["category", "Category"], ["value", "Value"], ["date", "Date"], ["note", "Note"]] },
  Receivables: { key: "receivables", cols: [["customer_name", "Customer"], ["phone", "Phone"], ["amount", "Amount"], ["due_date", "Due date"], ["note", "Note"]] },
  Payables: { key: "payables", cols: [["party", "Supplier / person"], ["reason", "Reason"], ["amount", "Amount"], ["date", "Date"], ["due_date", "Due date"]] },
  Shareholders: { key: "shareholders", cols: [["name", "Shareholder"], ["amount", "Opening investment"], ["date", "Date"], ["ownership_pct", "Ownership %"]] },
  "Stock purchases": { key: "stock_purchases", cols: [["ref", "Ref"], ["module", "Module"], ["item_name", "Item name"], ["qty", "Quantity"], ["unit_cost", "Cost per unit"], ["date", "Date"], ["supplier", "Supplier"], ["paid_amount", "Amount paid now"], ["paid_wallet", "Paid from wallet"], ["note", "Note"]] },
  Expenses: { key: "expenses", cols: [["ref", "Ref"], ["date", "Date"], ["category", "Category"], ["amount", "Amount"], ["paid", "Paid?"], ["wallet", "Wallet"], ["payee", "Payee"], ["note", "Note"]] },
  Orders: { key: "orders", cols: [["ref", "Ref"], ["order_date", "Order date"], ["customer_name", "Customer"], ["phone", "Phone"], ["status", "Status"], ["collection", "Collection"], ["commission_person", "Commission person"], ["courier_cost", "Courier cost"], ["design_cost", "Design cost"], ["printing_cost", "Printing cost"], ["heat_press_amount", "Heat press"], ["paid_amount", "Amount received"], ["paid_wallet", "Received in wallet"], ["paid_date", "Received date"], ["note", "Note"]] },
  "Order lines": { key: "order_items", cols: [["order_ref", "Order ref"], ["module", "Module"], ["item_name", "Item name"], ["qty", "Quantity"], ["unit_price", "Price per piece"]] },
  "Commission payments": { key: "commission_payments", cols: [["ref", "Ref"], ["date", "Date"], ["person", "Commission person"], ["amount", "Amount"], ["wallet", "Wallet"], ["note", "Note"]] },
};
// Excel dates arrive as (almost) local midnight; reading them as UTC moved them one day back in Dhaka.
const sheetDate = (v: Date) => { const d = new Date(v.getTime() + 12 * 36e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const cell = (v: unknown) => (v instanceof Date ? sheetDate(v) : v === undefined || v === null ? "" : typeof v === "number" ? v : String(v).trim());

export function ImportPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const ref = useRef<HTMLInputElement>(null); const logs = useRows<Row>("import_logs", { order: "created_at" });
  const [file, setFile] = useState(""); const [payload, setPayload] = useState<Record<string, unknown[]> | null>(null); const [preview, setPreview] = useState<{ accepted: number; rejected: number; accepted_by_sheet?: Record<string, number>; issues: { sheet: string; row: number; error: string }[] } | null>(null); const [busy, setBusy] = useState(false);
  const template = () => { const wb = utils.book_new(); for (const [name, s] of Object.entries(SHEETS)) utils.book_append_sheet(wb, utils.aoa_to_sheet([s.cols.map((c) => c[1])]), name); download("edgy-outfit-v3-opening-balances.xlsx", write(wb, { type: "array", bookType: "xlsx" }), "application/octet-stream"); };
  const onFile = async (f: File) => {
    const wb = read(await f.arrayBuffer(), { cellDates: true }); const out: Record<string, unknown[]> = {};
    for (const sn of wb.SheetNames) { const def = Object.entries(SHEETS).find(([n]) => norm(n) === norm(sn)); if (!def) continue; const [, s] = def;
      const rows = utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sn]!, { defval: "" });
      const mapped = rows.map((r) => { const o: any = {}; for (const [k, label] of s.cols) { const hit = Object.keys(r).find((h) => norm(h) === norm(label) || norm(h) === norm(k)); o[k] = hit ? cell(r[hit]) : ""; } if (s.module) o.module = s.module; return o; }).filter((o) => Object.values(o).some((v) => v !== "" && v !== s.module));
      out[s.key] = [...(out[s.key] ?? []), ...mapped]; }
    const samples = Object.values(out).flat().filter((x: any) => String(x?.ref ?? "").toUpperCase().startsWith("SAMPLE-")).length;
    if (samples) { setFile(f.name); setPayload(null); setPreview({ accepted: 0, rejected: samples, issues: [{ sheet: "", row: 0, error: "Sample rows are still in the file (ref starts with SAMPLE-). Delete them and upload again." }] }); return; }
    setFile(f.name); setPayload(out); setPreview(null);
    const { data, error } = await supabase.rpc("import_opening" as never, { _payload: out, _file_name: f.name, _commit: false } as never);
    if (error) { setPreview({ accepted: 0, rejected: 0, issues: [{ sheet: "", row: 0, error: error.message }] }); return; } setPreview(data as never);
  };
  return (
    <Page title="Excel Import" subtitle="One workbook for the whole ERP. Opening sheets set starting balances only. History sheets post real past purchases, expenses, orders, commission payments with their own dates. Preview first; nothing is saved until you confirm. A row already imported is refused." actions={<a href="/templates/edgy-outfit-v3-import-template.xlsx" download className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm hover:bg-muted"><Download className="size-4" /> Download template</a>}>
      {!isAdmin && <p className="text-sm text-muted-foreground">Only administrators can import.</p>}
      <input ref={ref} type="file" accept=".xlsx,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
      <Button disabled={!isAdmin} onClick={() => ref.current?.click()}><Upload className="size-4" /> Choose Excel file</Button>
      {preview && <Section title={`Preview: ${file}`} hint="Nothing is saved until you confirm. Rows with problems are skipped.">
        <Stats><Stat label="Rows accepted" value={preview.accepted} tone="good" /><Stat label="Rows rejected" value={preview.rejected} tone={preview.rejected ? "bad" : undefined} /></Stats>
        {preview.accepted_by_sheet && Object.keys(preview.accepted_by_sheet).length > 0 && <DataTable rows={Object.entries(preview.accepted_by_sheet).map(([k, v]) => ({ id: k, k, v }))} cols={[{ h: "Sheet", cell: (r) => r.k }, { h: "Rows that will be saved", right: true, cell: (r) => r.v }]} />}
        {preview.issues.length > 0 && <DataTable rows={preview.issues.map((x, i) => ({ id: String(i), ...x }))} cols={[{ h: "Sheet", cell: (r) => r.sheet }, { h: "Row", right: true, cell: (r) => r.row }, { h: "Problem", cell: (r) => r.error }]} />}
        <Button disabled={busy || preview.accepted === 0} onClick={async () => { setBusy(true); const r = await run("import_opening", { _payload: payload!, _file_name: file, _commit: true }, "Import saved"); setBusy(false); if (r.ok) { setPayload(null); setPreview(null); } }}>{busy ? "Importing…" : `Import ${preview.accepted} rows`}</Button></Section>}
      <Section title="Import log" hint="Each imported record is deleted from its own module with Delete, which reverses its effects. Removing a log line here does not change any record."><DataTable rows={logs.data ?? []} cols={[{ h: "When", cell: (r) => r.created_at.slice(0, 16).replace("T", " ") }, { h: "File", cell: (r) => r.file_name }, { h: "Accepted", right: true, cell: (r) => r.inserted }, { h: "Rejected", right: true, cell: (r) => r.skipped }, { h: "Issues", cell: (r) => (r.issues ?? []).slice(0, 3).map((i: any) => `${i.sheet} #${i.row}: ${i.error}`).join("; ") }, { h: "", cell: (r) => isAdmin ? <ConfirmButton label="Delete" variant="destructive" onConfirm={async () => { await supabase.from("import_logs").delete().eq("id", r.id); await logs.refetch(); }}><p className="text-sm text-muted-foreground">Removes this log line only. The imported records stay, and are deleted from their own modules.</p></ConfirmButton> : null }]} /></Section>
    </Page>
  );
}

// ---------------- Archive ----------------
const ARCH: { table: string; label: string; name: (r: Row) => string; date: (r: Row) => string }[] = [
  { table: "orders", label: "Orders", name: (r) => `${r.order_no} · ${r.customer_name}`, date: (r) => r.order_date },
  { table: "expenses", label: "Expenses", name: (r) => `${r.txn_no} · ${r.category} ${money(r.amount)}`, date: (r) => r.expense_date },
  { table: "customers", label: "Customers", name: (r) => r.name, date: (r) => r.created_at.slice(0, 10) },
];
export function ArchivePageV3() {
  const isAdmin = useIsAdmin(); const run = useRun();
  const o = useRows<Row>("orders", {}); const e = useRows<Row>("expenses", {}); const c = useRows<Row>("customers", {}); const data: Record<string, Row[] | undefined> = { orders: o.data, expenses: e.data, customers: c.data };
  const old = (d: string) => d < today(new Date(Date.now() - 30 * 864e5));
  return (
    <Page title="Archive" subtitle="Archived records are hidden from working lists but stay in every total and report. Records can be archived after 30 days.">
      {ARCH.map((a) => { const rows = data[a.table] ?? []; const arch = rows.filter((r) => r.archived_at); const can = rows.filter((r) => !r.archived_at && old(a.date(r)) && (a.table !== "orders" || ["Cancelled", "Returned", "Delivered"].includes(r.status)));
        return <Section key={a.table} title={a.label} hint={`${arch.length} archived`}>
          <DataTable rows={arch} empty="Nothing archived." cols={[{ h: "Record", cell: (r) => a.name(r) }, { h: "Date", cell: (r) => a.date(r) }, { h: "", cell: (r) => isAdmin ? <Button size="sm" variant="outline" onClick={() => void run("archive_record", { _table: a.table, _id: r.id, _archive: false }, "Restored")}>Restore</Button> : null }]} />
          {isAdmin && can.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-primary">{can.length} older records can be archived</summary>
            <DataTable rows={can.slice(0, 100)} cols={[{ h: "Record", cell: (r) => a.name(r) }, { h: "Date", cell: (r) => a.date(r) }, { h: "", cell: (r) => <Button size="sm" variant="outline" onClick={async () => { await run("archive_record", { _table: a.table, _id: r.id, _archive: true }, "Archived"); }}>Archive</Button> }]} /></details>}
        </Section>; })}
    </Page>
  );
}
