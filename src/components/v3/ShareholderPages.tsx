// Shareholders, investments and business valuation. Every calculation is done by the database (deploy/v3/16);
// these screens only show what it returns.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Paperclip, Plus } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDocumentView } from "@/components/app/DocumentView";
import { useTable } from "@/lib/data";
import { validateDocument } from "@/lib/documents";
import { uploadDocumentFn } from "@/lib/documents.functions";
import { Page, Section, Stats, Stat, DataTable, Modal, F, Grid, TextIn, WalletSelect, Pill, NativeSelect, Button, ConfirmButton } from "./kit";
import { money, today, useIsAdmin, useRows, useRpcQuery, useRun, useSaveRow, type Row } from "@/lib/v3";
import { pct, investmentType, investorType } from "@/lib/v3-equity";

const day = (v: unknown) => (v ? String(v).slice(0, 10) : "—");
const when = (v: unknown) => (v ? new Date(String(v)).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }) : "—");
const optional = (v: unknown, f: (x: unknown) => string) => (v == null ? "—" : f(v));
const TONE = { Pending: "warning", Confirmed: "success", Reversed: "danger", Cancelled: "neutral" } as const;

export function ShareholdersPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const saveSh = useSaveRow("shareholders");
  const sh = useRows<Row>("shareholder_summary", { order: "name", asc: true }); const inv = useRows<Row>("investments", { order: "created_at" });
  const snaps = useRows<Row>("valuation_snapshots", { order: "created_at" }); const wallets = useRows<Row>("wallets"); const settings = useRows<Row>("business_settings");
  const val = useRpcQuery<any>("business_valuation"); const v = val.data; const net = Number(v?.net_business_value ?? 0);
  const [dlg, setDlg] = useState<"inv" | "new" | null>(null); const [person, setPerson] = useState<Row | null>(null); const [detail, setDetail] = useState<string | null>(null);
  const locked = !!settings.data?.[0]?.opening_locked_at;
  const rows = sh.data ?? []; const sum = (k: string) => rows.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const wallet = (id: string | null) => (wallets.data ?? []).find((w) => w.id === id)?.name ?? "—";
  const share = (r: Row) => (r.ownership_pct == null ? "—" : money((net * Number(r.ownership_pct)) / 100));
  const opened = detail ? (inv.data ?? []).find((i) => i.id === detail) : undefined;

  return (
    <Page title="Shareholders" subtitle="Ownership, investments and business valuation. Opening investments are historical capital, not new cash."
      actions={isAdmin ? <>
        {!locked && !settings.isLoading && <><Button variant="outline" onClick={() => setDlg("new")}>Add shareholder</Button>
          <ConfirmButton label="Approve opening ownership" onConfirm={async () => { await run("approve_opening_ownership", {}, "Opening ownership approved"); }}>
            <p className="text-sm text-muted-foreground">The percentages must total 100. After approval they are the permanent starting point and only a New Investment changes ownership.</p>
          </ConfirmButton></>}
        <Button onClick={() => setDlg("inv")}><Plus className="size-4" /> New investment</Button>
      </> : undefined}>
      <Stats><Stat label="Total capital invested" value={money(sum("capital"))} hint="Opening and equity. Loans are not capital" /><Stat label="Net Business Value (estimate)" value={money(net)} hint="Total assets − total liabilities" /><Stat label="Total assets" value={money(v?.total_assets)} /><Stat label="Total liabilities" value={money(v?.total_liabilities)} /></Stats>
      <Tabs defaultValue="list"><TabsList><TabsTrigger value="list">Shareholders</TabsTrigger><TabsTrigger value="inv">Investments</TabsTrigger><TabsTrigger value="val">Valuation</TabsTrigger></TabsList>
        <TabsContent value="list" className="space-y-3">
          <DataTable rows={rows} loading={sh.isLoading} cols={[
            { h: "Name", cell: (r) => <span className="font-medium">{r.name}</span> },
            { h: "Current ownership %", right: true, cell: (r) => optional(r.ownership_pct, pct) },
            { h: "Opening investment", right: true, cell: (r) => money(r.opening_capital) },
            { h: "Later equity investment", right: true, cell: (r) => money(r.equity_capital) },
            { h: "Total capital", right: true, cell: (r) => money(r.capital) },
            { h: "Current share value", right: true, cell: share },
            { h: "Ownership changed", cell: (r) => day(r.changed_on) },
            { h: "", cell: (r) => <div className="flex justify-end gap-1"><Button size="sm" variant="outline" aria-label={`Ownership history of ${r.name}`} onClick={() => setPerson(r)}>History</Button>
              {isAdmin && !locked && <Button size="sm" variant="ghost" onClick={async () => { const p = prompt(`Opening ownership % for ${r.name}`, String(r.recorded_pct ?? "")); if (p !== null && p !== "") await saveSh(r.id, { ownership_pct: Number(p) }); }}>Set %</Button>}</div> },
          ]} />
          <div className="rounded-lg border border-border bg-card/60 p-3 text-sm space-y-2">
            <p><b>Current ownership %</b> changes only when an equity investment is confirmed or reversed. A shareholder loan never changes it.</p>
            <p className="text-muted-foreground"><b>Current share value</b> is the Net Business Value today × the ownership %. It is not the money the person put in.</p>
          </div>
        </TabsContent>
        <TabsContent value="inv">
          <DataTable rows={inv.data ?? []} loading={inv.isLoading} cols={[
            { h: "Transaction", cell: (r) => <button type="button" className="font-mono text-xs text-primary underline-offset-2 hover:underline" onClick={() => setDetail(r.id)}>{r.txn_no}</button> },
            { h: "Date", cell: (r) => r.inv_date }, { h: "Investor", cell: (r) => r.investor_name }, { h: "Investor type", cell: (r) => investorType(r) },
            { h: "Investment type", cell: (r) => <Pill tone={r.entry_type === "loan" ? "warning" : r.entry_type === "opening" ? "info" : "success"}>{investmentType(r)}</Pill> },
            { h: "Amount", right: true, cell: (r) => money(r.amount) }, { h: "Payment method", cell: (r) => (r.entry_type === "opening" ? "Historical (no cash)" : wallet(r.wallet_id)) },
            { h: "Pre-money", right: true, cell: (r) => optional(r.pre_value, money) }, { h: "Post-money", right: true, cell: (r) => optional(r.post_value, money) },
            { h: "Ownership before", right: true, cell: (r) => optional(r.pct_before, pct) }, { h: "Added", right: true, cell: (r) => optional(r.pct_added, pct) }, { h: "After", right: true, cell: (r) => optional(r.pct_after, pct) },
            { h: "Status", cell: (r) => <Pill tone={TONE[r.status as keyof typeof TONE]}>{r.status}</Pill> },
            { h: "", cell: (r) => <div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" aria-label={`Details of ${r.txn_no}`} onClick={() => setDetail(r.id)}>Details</Button>
              {isAdmin && r.status === "Pending" && <><Button size="sm" onClick={() => setDetail(r.id)}>Review</Button>
                <ConfirmButton label="Cancel" reason onConfirm={async (w) => { await run("cancel_investment", { _id: r.id, _reason: w }, "Pending investment cancelled"); }} /></>}
              {isAdmin && r.status === "Confirmed" && r.entry_type === "opening" && <Button size="sm" variant="outline" onClick={async () => { const a = prompt("Corrected opening amount (BDT)", String(r.amount)); if (!a) return; const why = prompt("Reason for this correction (required)"); if (!why || why.trim().length < 3) return; await run("correct_opening_investment", { _id: r.id, _amount: Number(a), _reason: why }, "Opening investment corrected"); }}>Correct</Button>}
              {isAdmin && r.status === "Confirmed" && r.entry_type !== "opening" && <ConfirmButton label="Reverse" reason onConfirm={async (w) => { await run("reverse_investment", { _id: r.id, _reason: w }, "Investment reversed"); }}>
                <p className="text-sm text-muted-foreground">The money goes back out of the wallet{r.entry_type === "loan" ? " and the loan is removed from what you owe" : " and ownership returns to what it was before"}. The record stays in the history.</p></ConfirmButton>}
            </div> },
          ]} />
        </TabsContent>
        <TabsContent value="val" className="space-y-3">
          <Stats><Stat label="Total assets" value={money(v?.total_assets)} /><Stat label="Total liabilities" value={money(v?.total_liabilities)} /><Stat label="Current Net Business Value" value={money(net)} /><Stat label="Latest saved valuation" value={day(snaps.data?.[0]?.snap_date)} /></Stats>
          <p className="text-sm text-muted-foreground">{String(v?.note ?? "Estimate based on recorded assets and liabilities, not a guaranteed market price.")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border p-3 text-sm space-y-1"><div className="font-medium">Assets</div>{([["Settled wallet cash", "settled_cash"], ["Product inventory", "product_inventory"], ["Accessories inventory", "accessory_inventory"], ["DTF inventory", "dtf_inventory"], ["Goods in undelivered orders", "reserved_goods"], ["Fixed assets", "fixed_assets"], ["Receivables", "receivables"], ["COD held by couriers", "cod_held"], ["Total assets", "total_assets"]] as const).map(([l, k]) => <div key={k} className="flex justify-between"><span className="text-muted-foreground">{l}</span><span>{money(v?.[k])}</span></div>)}</div>
            <div className="rounded-lg border border-border p-3 text-sm space-y-1"><div className="font-medium">Liabilities</div>{([["Supplier and other payables", "supplier_and_other_payables"], ["Loans to repay", "loans_to_repay"], ["Unpaid commission", "unpaid_commission"], ["Refunds owed to customers", "refunds_due"], ["Paid for, not yet delivered", "customer_advances"], ["Order costs not paid yet", "order_costs_due"], ["Total liabilities", "total_liabilities"]] as const).map(([l, k]) => <div key={k} className="flex justify-between"><span className="text-muted-foreground">{l}</span><span>{money(v?.[k])}</span></div>)}<div className="flex justify-between border-t border-border pt-1 font-semibold"><span>Net Business Value</span><span>{money(net)}</span></div></div>
          </div>
          <Section title="Valuation history" actions={isAdmin ? <Button size="sm" variant="outline" onClick={() => void run("take_valuation_snapshot", { _note: "Manual snapshot", _source: "manual" }, "Snapshot saved")}>Save snapshot now</Button> : undefined}>
            <DataTable rows={snaps.data ?? []} empty="No snapshots yet. One is saved automatically on the 1st of each month and around every investment." cols={[{ h: "Date", cell: (r) => r.snap_date }, { h: "Source", cell: (r) => r.source }, { h: "Note", cell: (r) => r.note ?? "" }, { h: "Total assets", right: true, cell: (r) => money(r.data.total_assets) }, { h: "Liabilities", right: true, cell: (r) => money(r.data.total_liabilities) }, { h: "Net value", right: true, cell: (r) => money(r.data.net_business_value) }]} /></Section>
        </TabsContent></Tabs>
      {dlg === "inv" && <InvestDialog shareholders={rows} onClose={() => setDlg(null)} />}
      {dlg === "new" && <NewShareholder onClose={() => setDlg(null)} />}
      {person && <HistoryDialog person={person} investments={inv.data ?? []} onClose={() => setPerson(null)} />}
      {opened && <DetailDialog row={opened} wallet={wallet(opened.wallet_id)} onClose={() => setDetail(null)} />}
    </Page>
  );
}

type Preview = { total_assets: number; total_liabilities: number; net: number; needs_manual: boolean; pre: number | null; post: number | null; blocked: string | null; owners: { id: string | null; name: string; investor: boolean; before: number; added: number; after: number }[] };

/** The figures the administrator checks before confirming. Nothing is saved by looking at them. */
function PreviewPanel({ p, type, amount }: { p: Preview; type: string; amount: number }) {
  const line = (l: string, value: string) => <div className="flex justify-between gap-3"><span className="text-muted-foreground">{l}</span><span className="tabular-nums">{value}</span></div>;
  return (
    <div className="space-y-2 rounded-lg border border-border p-3 text-sm" aria-label="Preview">
      <div className="font-medium">Preview</div>
      {line("Total assets", money(p.total_assets))}{line("Total liabilities", money(p.total_liabilities))}
      {type === "loan" ? <>{line("Net Business Value (a loan does not change it)", money(p.net))}{line("Shareholder loan (added to cash and to what you owe)", money(amount))}</>
        : <>{line(p.needs_manual ? "Pre-money value (approved manual valuation)" : "Pre-money value", optional(p.pre, money))}{line("Investment amount", money(amount))}{line("Post-money value", optional(p.post, money))}</>}
      {!p.blocked && <DataTable rows={p.owners.map((o) => ({ ...o, id: o.id ?? "new" }))} cols={[
        { h: "Shareholder", cell: (o) => <span className={o.investor ? "font-semibold" : ""}>{o.name}</span> },
        { h: "Before", right: true, cell: (o) => pct(o.before) }, { h: "Added", right: true, cell: (o) => (o.investor ? pct(o.added) : "—") }, { h: "After", right: true, cell: (o) => pct(o.after) },
      ]} />}
      {p.blocked && <p role="alert" className="text-destructive">{p.blocked}</p>}
    </div>
  );
}

function InvestDialog({ shareholders, onClose }: { shareholders: Row[]; onClose: () => void }) {
  const run = useRun();
  const [who, setWho] = useState<"new" | "existing">("existing"); const [s, setS] = useState(""); const [name, setName] = useState(""); const [info, setInfo] = useState("");
  const [type, setType] = useState<"new" | "loan">("new"); const [a, setA] = useState(""); const [d, setD] = useState(today()); const [w, setW] = useState(""); const [note, setNote] = useState("");
  const [manual, setManual] = useState(""); const [approval, setApproval] = useState(""); const [busy, setBusy] = useState(false);
  const amount = Number(a); const loan = who === "existing" && type === "loan";
  const investor = who === "existing" ? !!s : !!name.trim();
  const preview = useRpcQuery<Preview>("investment_preview", { _shareholder: who === "existing" ? s || null : null, _name: who === "new" ? name.trim() : null, _type: loan ? "loan" : "new", _amount: amount > 0 ? amount : 0, _manual_pre: manual ? Number(manual) : null });
  const p = preview.data;
  const ready = investor && amount > 0 && !!w && !!d;
  const canConfirm = ready && !!p && !p.blocked && (!p.needs_manual || loan || approval.trim().length >= 3);
  const save = async (confirm: boolean) => {
    setBusy(true);
    const r = await run("record_investment", { _shareholder: who === "existing" ? s : null, _name: who === "new" ? name.trim() : null, _info: who === "new" ? info || null : null, _type: loan ? "loan" : "new",
      _amount: amount, _date: d, _wallet: w, _note: note || null, _confirm: confirm, _expected_pre: confirm ? p!.net : null, _manual_pre: manual ? Number(manual) : null, _approval_note: approval || null },
      confirm ? "Investment confirmed" : "Saved as pending");
    setBusy(false);
    if (r.ok) onClose(); else void preview.refetch();
  };
  return (
    <Modal wide open onClose={onClose} title="New investment" description="Money received now. It is not sales income or profit."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="outline" disabled={!ready || busy} onClick={() => void save(false)}>Save as pending</Button><Button disabled={!canConfirm || busy} onClick={() => void save(true)}>Confirm investment</Button></>}>
      <div role="group" aria-label="Investor type" className="flex flex-wrap gap-2">
        {([["existing", "Existing shareholder"], ["new", "New investor"]] as const).map(([k, l]) => <Button key={k} type="button" aria-pressed={who === k} variant={who === k ? "default" : "outline"} onClick={() => { setWho(k); if (k === "new") setType("new"); }}>{l}</Button>)}
      </div>
      <Grid>
        {who === "existing" ? <F label="Shareholder"><NativeSelect className="w-full" value={s} onChange={(e) => setS(e.target.value)}><option value="">Choose…</option>{shareholders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</NativeSelect></F>
          : <><F label="Investor name"><TextIn value={name} set={setName} /></F><F label="Investor information (phone, address…)"><TextIn value={info} set={setInfo} /></F></>}
        <F label="Investment type" hint={loan ? "To be repaid. Ownership does not change" : "Buys ownership in the business"}>
          <NativeSelect className="w-full" value={loan ? "loan" : "new"} onChange={(e) => setType(e.target.value as "new" | "loan")}><option value="new">New equity investment</option>{who === "existing" && <option value="loan">Shareholder loan</option>}</NativeSelect></F>
        <F label="Amount"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F>
        <F label="Payment method (wallet receiving the money)"><WalletSelect value={w} set={setW} /></F><F label="Note / reference"><TextIn value={note} set={setNote} /></F>
      </Grid>
      {p?.needs_manual && !loan && <Grid><F label="Approved manual business value (before the money)"><TextIn type="number" value={manual} set={setManual} /></F><F label="Who approved it (required)"><TextIn value={approval} set={setApproval} /></F></Grid>}
      {p && amount > 0 && investor && <PreviewPanel p={p} type={loan ? "loan" : "new"} amount={amount} />}
      {preview.error && <p role="alert" className="text-sm text-destructive">{(preview.error as Error).message}</p>}
    </Modal>
  );
}

const FILE_TYPES = ".pdf,.png,.jpg,.jpeg,.xlsx";
function DetailDialog({ row, wallet, onClose }: { row: Row; wallet: string; onClose: () => void }) {
  const isAdmin = useIsAdmin(); const run = useRun(); const qc = useQueryClient(); const upload = useServerFn(uploadDocumentFn);
  const docs = useTable("documents"); const view = useDocumentView(); const files = (docs.data ?? []).filter((x) => x.linked_type === "investments" && x.linked_ref === row.id);
  const history = useRows<Row>("ownership_history", { eq: { investment_id: row.id }, order: "seq", asc: true }); const people = useRows<Row>("shareholders");
  const log = useRows<Row>("activity_log", { eq: { table_name: "investments", record_id: row.id }, order: "created_at", asc: true });
  const pending = row.status === "Pending"; const loan = row.entry_type === "loan";
  const [manual, setManual] = useState(""); const [approval, setApproval] = useState(""); const [busy, setBusy] = useState(false);
  const preview = useRpcQuery<Preview>("investment_preview", { _shareholder: row.shareholder_id, _name: row.investor_name, _type: loan ? "loan" : "new", _amount: Number(row.amount), _manual_pre: manual ? Number(manual) : null });
  const p = preview.data;
  const line = (l: string, value: string) => <div className="flex justify-between gap-3"><span className="text-muted-foreground">{l}</span><span className="text-right">{value}</span></div>;
  const name = (id: string) => (people.data ?? []).find((x) => x.id === id)?.name ?? "—";
  const attach = async (input: HTMLInputElement) => {
    const f = input.files?.[0]; if (!f) return; setBusy(true);
    try { await validateDocument(f); const form = new FormData(); form.set("file", f); form.set("category", "Other"); form.set("linked_type", "investments"); form.set("linked_ref", row.id); await upload({ data: form }); await qc.invalidateQueries({ queryKey: ["table", "documents"] }); toast.success("File attached."); }
    catch (x) { toast.error((x as Error).message); } finally { setBusy(false); input.value = ""; }
  };
  return (
    <Modal wide open onClose={onClose} title={`${row.txn_no} · ${row.investor_name}`} description={`${investmentType(row)}, ${row.status.toLowerCase()}`}
      footer={<><Button variant="ghost" onClick={onClose}>Close</Button>{isAdmin && pending && <Button disabled={!p || !!p.blocked || (p.needs_manual && !loan && approval.trim().length < 3)} onClick={async () => { const r = await run("confirm_investment", { _id: row.id, _expected_pre: p!.net, _manual_pre: manual ? Number(manual) : null, _approval_note: approval || null }, "Investment confirmed"); if (r.ok) onClose(); }}>Confirm investment</Button>}</>}>
      <div className="space-y-1 text-sm">
        {line("Amount", money(row.amount))}{line("Date", row.inv_date)}{line("Payment method", row.entry_type === "opening" ? "Historical (no cash)" : wallet)}{line("Investor type", investorType(row))}
        {row.investor_info && line("Investor information", row.investor_info)}{row.note && line("Note / reference", row.note)}
        {row.pre_value != null && line("Pre-money → post-money", `${money(row.pre_value)} → ${money(row.post_value)}`)}
        {row.valuation_basis === "manual" && line("Valuation", "Approved manual value")}{row.approval_note && line("Approval note", row.approval_note)}
        {line("Recorded", when(row.created_at))}{row.confirmed_at && row.entry_type !== "opening" && line("Confirmed", when(row.confirmed_at))}
        {row.reversed_at && line(row.status === "Cancelled" ? "Cancelled" : "Reversed", `${when(row.reversed_at)}${row.reverse_reason ? `: ${row.reverse_reason}` : ""}`)}
      </div>
      {isAdmin && pending && p && <>{p.needs_manual && !loan && <Grid><F label="Approved manual business value (before the money)"><TextIn type="number" value={manual} set={setManual} /></F><F label="Who approved it (required)"><TextIn value={approval} set={setApproval} /></F></Grid>}<PreviewPanel p={p} type={loan ? "loan" : "new"} amount={Number(row.amount)} /></>}
      {(history.data ?? []).length > 0 && <Section title="Ownership changes"><DataTable rows={history.data ?? []} cols={[{ h: "Shareholder", cell: (h) => name(h.shareholder_id) }, { h: "Change", cell: (h) => h.event }, { h: "Before", right: true, cell: (h) => pct(h.pct_before) }, { h: "After", right: true, cell: (h) => pct(h.pct_after) }]} /></Section>}
      <div className="space-y-1 text-sm"><div className="font-medium">Partner approval and other records</div>
        {files.map((x) => <button key={x.id} type="button" className="block max-w-full truncate text-primary underline-offset-2 hover:underline" onClick={() => void view.open(x)}>{x.name}</button>)}
        <label className={"inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground focus-within:underline hover:text-foreground" + (busy ? " pointer-events-none opacity-60" : "")}><Paperclip className="size-3.5" />{busy ? "Attaching…" : "Attach a file"}
          <input type="file" className="sr-only" aria-label={`Attach a file to ${row.txn_no}`} accept={FILE_TYPES} disabled={busy} onChange={(e) => void attach(e.currentTarget)} /></label>
      </div>
      {(log.data ?? []).length > 0 && <div className="space-y-1 text-sm"><div className="font-medium">Audit history</div>{(log.data ?? []).map((x) => <div key={x.id} className="text-muted-foreground">{when(x.created_at)} · {String(x.action).toLowerCase()} · {x.actor_email ?? "system"}</div>)}</div>}
      {view.dialog}
    </Modal>
  );
}

function HistoryDialog({ person, investments, onClose }: { person: Row; investments: Row[]; onClose: () => void }) {
  const h = useRows<Row>("ownership_history", { eq: { shareholder_id: person.id }, order: "seq", asc: true });
  const txn = (id: string | null) => investments.find((i) => i.id === id)?.txn_no ?? "—";
  const EVENT: Record<string, string> = { opening: "Opening ownership", investment: "Own investment", dilution: "Someone else invested", reversal: "Reversal" };
  return (
    <Modal wide open onClose={onClose} title={`Ownership history: ${person.name}`} description={person.opening_pct == null ? "Joined after the opening" : `Opening ownership ${pct(person.opening_pct)}`}>
      <DataTable rows={h.data ?? []} loading={h.isLoading} empty="No ownership changes recorded." cols={[
        { h: "Date", cell: (r) => r.event_date }, { h: "What happened", cell: (r) => EVENT[r.event] ?? r.event }, { h: "Transaction", cell: (r) => txn(r.investment_id) },
        { h: "Before", right: true, cell: (r) => pct(r.pct_before) }, { h: "After", right: true, cell: (r) => pct(r.pct_after) }]} />
      <Section title="Money from this person"><DataTable rows={investments.filter((i) => i.shareholder_id === person.id)} empty="Nothing recorded." cols={[
        { h: "Transaction", cell: (r) => r.txn_no }, { h: "Date", cell: (r) => r.inv_date }, { h: "Type", cell: (r) => investmentType(r) }, { h: "Amount", right: true, cell: (r) => money(r.amount) }, { h: "Status", cell: (r) => r.status }]} /></Section>
    </Modal>
  );
}

function NewShareholder({ onClose }: { onClose: () => void }) {
  const run = useRun(); const [n, setN] = useState(""); const [p, setP] = useState(""); const [a, setA] = useState(""); const [d, setD] = useState(today());
  const bad = !n.trim() || p === "" || Number(p) < 0 || Number(p) > 100 || Number(a) < 0;
  return <Modal open onClose={onClose} title="Add shareholder" description="For people who invested before you started the system. No cash moves. Money received now goes through New investment." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={bad} onClick={async () => { const r = await run("add_shareholder", { _name: n.trim(), _pct: Number(p), _type: "old", _amount: Number(a || 0), _date: d, _wallet: null }, "Shareholder saved"); if (r.ok) onClose(); }}>Save</Button></>}>
    <Grid><F label="Name *"><TextIn value={n} set={setN} /></F><F label="Opening ownership % *"><TextIn type="number" value={p} set={setP} /></F><F label="Opening investment (BDT)"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F></Grid></Modal>;
}
