import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, Eye, Pencil, Plus, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lovable } from "@/integrations/lovable-client";
import { useFinance, useMyRoles, useSave, useTable } from "@/lib/data";
import { exportExcel, exportPDF } from "@/lib/export";
import type { Shareholder, ValuationItem } from "@/lib/finance";
import { ownership, roundMoney, totalIssuedShares, TX_LABEL, valuePerShare, type OwnershipRow, type ShareTx } from "@/lib/shares";
import { saveValuationSnapshotFn } from "@/lib/shares.functions";
import { buildShareReport, SHARE_REPORTS, SNAPSHOT_SOURCE, type ShareReportId, type Snapshot } from "@/lib/share-reports";
import { businessValuation, VALUATION_METHODS, type ValuationGroup } from "@/lib/valuation";
import { NativeSelect } from "./CrudPage";
import { RecordsPage } from "./RecordsPage";
import { Field, InvestorDialog, money2, OpeningSetup, pctFmt, ReverseDialog, ShareholderDialog, sharesFmt, todayISO, ValuationItemDialog, type ShareCtx } from "./ShareForms";

const tabs = ["Overview", "Shareholders", "Business Valuation", "Share Valuation", "Investors", "Share Transactions", "Valuation History", "Capital Entries", "Reports", "Settings"] as const;
type Tab = (typeof tabs)[number];
const ESTIMATE = "Asset-based net valuation estimate. It is not a guaranteed market value.";
const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const tip = { background: "var(--card)", border: "1px solid var(--border)", color: "var(--foreground)" };

export function ShareholdersPage() {
  const [tab, setTab] = useState<Tab>("Overview");
  const finance = useFinance();
  const txQ = useTable("share_transactions");
  const snapQ = useTable("valuation_snapshots");
  const roles = useMyRoles();
  const { data: session } = lovable.auth.useSession();
  const admin = Boolean(roles.data?.some((r) => r.user_id === session?.user.id && r.role === "admin"));

  const ctx = useMemo<ShareCtx | null>(() => {
    if (!finance.data || !txQ.data || !snapQ.data) return null;
    const valuation = businessValuation(finance.data);
    const totalShares = totalIssuedShares(txQ.data);
    const vps = valuePerShare(valuation.net, totalShares);
    const snapshots = [...snapQ.data].sort((a, b) => b.snapshot_at.localeCompare(a.snapshot_at));
    return { finance: finance.data, txs: txQ.data, snapshots, valuation, totalShares, vps, own: ownership(finance.data.shareholders, txQ.data, vps), admin };
  }, [finance.data, txQ.data, snapQ.data, admin]);

  const error = finance.error ?? txQ.error ?? snapQ.error;
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Shareholders</h1>
        <p className="mt-1 text-sm text-muted-foreground">Ownership, business valuation, share value and investors.</p>
      </div>
      <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Shareholder sections">
        {tabs.map((t) => <Button key={t} type="button" size="sm" role="tab" aria-selected={tab === t} variant={tab === t ? "default" : "ghost"} onClick={() => setTab(t)}>{t}</Button>)}
      </div>
      {error ? <p className="text-destructive">Could not load shareholder data: {error.message}</p> : !ctx ? <p className="text-muted-foreground">Loading shareholder data…</p> : (
        <>
          {tab === "Overview" && <Overview ctx={ctx} />}
          {tab === "Shareholders" && <Holders ctx={ctx} />}
          {tab === "Business Valuation" && <BusinessValuation ctx={ctx} />}
          {tab === "Share Valuation" && <ShareValuation ctx={ctx} />}
          {tab === "Investors" && <Investors ctx={ctx} />}
          {tab === "Share Transactions" && <Transactions ctx={ctx} />}
          {tab === "Valuation History" && <History ctx={ctx} />}
          {tab === "Capital Entries" && <CapitalEntries />}
          {tab === "Reports" && <Reports ctx={ctx} />}
          {tab === "Settings" && <ShareSettings ctx={ctx} />}
        </>
      )}
    </section>
  );
}

/** Money put in or taken out by a shareholder without issuing or transferring shares. */
function CapitalEntries() {
  return (
    <RecordsPage
      table="capital_log"
      title="Capital entries"
      subtitle="Contributions and withdrawals that do not involve shares. They change the wallet balance and the business valuation. Entries made by a share issuance should be undone with a reversal under Share Transactions, not edited here."
      fields={[
        { key: "entry_date", label: "Date", type: "date", required: true },
        { key: "shareholder", label: "Shareholder", type: "text", required: true },
        { key: "entry_type", label: "Type", type: "select", options: ["Investment", "Withdrawal"], required: true },
        { key: "amount", label: "Amount (BDT)", type: "number", required: true },
        { key: "wallet", label: "Wallet", type: "text", required: true },
        { key: "note", label: "Note", type: "text" },
      ]}
      defaults={{ entry_type: "Investment", amount: 0 }}
      dateKey="entry_date"
      filterKey="entry_type"
      optionSources={{ shareholder: "shareholders", wallet: "wallets" }}
      validate={(v) => (Number(v["amount"] ?? 0) <= 0 ? "The amount must be greater than zero." : null)}
    />
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">{head.map((h) => <th key={h} className="whitespace-nowrap p-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-border/60 last:border-0">{r.map((c, j) => <td key={j} className="whitespace-nowrap p-3">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function invested(ctx: ShareCtx, h: Shareholder) {
  const cap = ctx.finance.capital.filter((c) => c.shareholder === h.name);
  const later = cap.filter((c) => c.entry_type === "Investment").reduce((a, c) => a + Number(c.amount), 0);
  const withdrawn = cap.filter((c) => c.entry_type === "Withdrawal").reduce((a, c) => a + Number(c.amount), 0);
  return { later, withdrawn, total: Number(h.initial_investment) + later };
}
const holderName = (ctx: ShareCtx, id: string | null) => ctx.finance.shareholders.find((h) => h.id === id)?.name ?? "—";
const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

function TxTable({ ctx, txs, onReverse }: { ctx: ShareCtx; txs: ShareTx[]; onReverse?: (t: ShareTx) => void }) {
  if (txs.length === 0) return <Empty>No share transactions recorded yet.</Empty>;
  const head = ["Date", "Type", "From", "To", "Shares", "Price per share", "Amount", "Status", "Reference / note", ...(onReverse ? [""] : [])];
  return <Table head={head} rows={txs.map((t) => [
    t.tx_date, TX_LABEL[t.tx_type] ?? t.tx_type, holderName(ctx, t.from_shareholder_id), holderName(ctx, t.to_shareholder_id), sharesFmt(Number(t.shares)),
    money2(t.price_per_share), money2(t.amount),
    t.status === "reversed" ? <span className="text-destructive">Reversed</span> : "Confirmed",
    <span className="block max-w-64 truncate" title={[t.reference, t.note].filter(Boolean).join(" · ")}>{[t.reference, t.note].filter(Boolean).join(" · ") || "—"}</span>,
    ...(onReverse ? [t.tx_type !== "reversal" && t.status === "confirmed" ? <Button size="sm" variant="ghost" onClick={() => onReverse(t)}><Undo2 className="size-4" /> Reverse</Button> : null] : []),
  ])} />;
}
const newestFirst = (txs: ShareTx[]) => [...txs].sort((a, b) => b.tx_date.localeCompare(a.tx_date) || b.created_at.localeCompare(a.created_at));

function OwnershipChart({ rows }: { rows: OwnershipRow[] }) {
  const data = rows.filter((r) => r.shares > 0).map((r) => ({ name: r.name, value: r.shares }));
  if (data.length === 0) return <Empty>No shares issued yet. Set up the opening share structure in Share Valuation.</Empty>;
  return (
    <div className="h-64" aria-label="Ownership distribution chart">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} isAnimationActive={false} stroke="var(--card)">
            {data.map((d, i) => <Cell key={d.name} fill={COLORS[i % COLORS.length] ?? "var(--primary)"} />)}
          </Pie>
          <Tooltip contentStyle={tip} itemStyle={{ color: "var(--foreground)" }} formatter={(v: number) => `${sharesFmt(v)} shares`} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
function Trend({ snapshots, field, label }: { snapshots: Snapshot[]; field: "net_valuation" | "value_per_share"; label: string }) {
  const data = [...snapshots].reverse().filter((s) => s[field] !== null).map((s) => ({ date: s.snapshot_at.slice(0, 16).replace("T", " "), value: Number(s[field]) }));
  if (data.length === 0) return <Empty>No saved valuation snapshots yet.</Empty>;
  return (
    <div className="h-64" aria-label={`${label} trend chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="date" stroke="var(--muted-foreground)" tickFormatter={(d: string) => d.slice(0, 10)} minTickGap={40} />
          <YAxis stroke="var(--muted-foreground)" width={70} />
          <Tooltip contentStyle={tip} />
          <Line type="monotone" dataKey="value" name={label} stroke="var(--primary)" strokeWidth={2} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function Overview({ ctx }: { ctx: ShareCtx }) {
  const total = ctx.finance.shareholders.reduce((a, h) => a + invested(ctx, h).total, 0);
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">{ESTIMATE}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Net business valuation" value={money2(ctx.valuation.net)} hint="Total assets minus total liabilities" />
        <Stat label="Total assets" value={money2(ctx.valuation.totalAssets)} />
        <Stat label="Total liabilities" value={money2(ctx.valuation.totalLiabilities)} />
        <Stat label="Total issued shares" value={ctx.totalShares > 0 ? sharesFmt(ctx.totalShares) : "Not set up"} />
        <Stat label="Value per share" value={ctx.vps === null ? "—" : money2(ctx.vps)} {...(ctx.vps === null ? { hint: "Needs the opening share structure" } : {})} />
        <Stat label="Shareholders" value={String(ctx.finance.shareholders.length)} hint={`${ctx.finance.shareholders.filter((h) => h.active).length} active`} />
        <Stat label="Total recorded investment" value={money2(total)} hint="Initial plus later investments" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Ownership distribution"><OwnershipChart rows={ctx.own} /></Card>
        <Card title="Valuation trend"><Trend snapshots={ctx.snapshots} field="net_valuation" label="Net valuation" /></Card>
      </div>
      <Card title="Recent share transactions"><TxTable ctx={ctx} txs={newestFirst(ctx.txs).slice(0, 6)} /></Card>
    </div>
  );
}

function Holders({ ctx }: { ctx: ShareCtx }) {
  const [editing, setEditing] = useState<Partial<Shareholder> | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const profile = ctx.finance.shareholders.find((h) => h.id === viewing);
  return (
    <div className="space-y-4">
      <Card title="Shareholders" action={ctx.admin && <Button size="sm" onClick={() => setEditing({})}><Plus className="size-4" /> Add shareholder</Button>}>
        {ctx.finance.shareholders.length === 0 ? <Empty>No shareholders yet.</Empty> : (
          <Table head={["Name", "Shares", "Ownership", "Estimated holding value", "Total invested", "Joined", "Status", ""]} rows={[
            ...ctx.finance.shareholders.map((h) => {
              const o = ctx.own.find((x) => x.id === h.id);
              return [h.name, sharesFmt(o?.shares ?? 0), ctx.totalShares > 0 ? pctFmt(o?.displayPct ?? 0) : "—", money2(o?.value), money2(invested(ctx, h).total), h.joined_on ?? "—", h.active ? "Active" : "Inactive",
                <span className="flex justify-end gap-1">
                  <Button size="icon" variant="ghost" aria-label={`View ${h.name}`} onClick={() => setViewing(h.id)}><Eye className="size-4" /></Button>
                  {ctx.admin && <Button size="icon" variant="ghost" aria-label={`Edit ${h.name}`} onClick={() => setEditing(h)}><Pencil className="size-4" /></Button>}
                </span>];
            }),
            ...(ctx.totalShares > 0 ? [[<b>Total</b>, <b>{sharesFmt(ctx.totalShares)}</b>, <b>100.00%</b>, <b>{money2(ctx.valuation.net)}</b>, "", "", "", ""]] : []),
          ]} />
        )}
        {ctx.totalShares <= 0 && <p className="mt-3 text-xs text-muted-foreground">Ownership appears once the opening share structure is set up in Share Valuation.</p>}
      </Card>
      {editing && <ShareholderDialog holder={editing} onClose={() => setEditing(null)} />}
      {profile && <Profile ctx={ctx} h={profile} onClose={() => setViewing(null)} />}
    </div>
  );
}

function Profile({ ctx, h, onClose }: { ctx: ShareCtx; h: Shareholder; onClose: () => void }) {
  const o = ctx.own.find((x) => x.id === h.id);
  const inv = invested(ctx, h);
  const cap = ctx.finance.capital.filter((c) => c.shareholder === h.name).sort((a, b) => b.entry_date.localeCompare(a.entry_date));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{h.name}</DialogTitle>
          <DialogDescription>{[h.phone, h.email].filter(Boolean).join(" · ") || "No contact details recorded"} · {h.active ? "Active" : "Inactive"} · Joined {h.joined_on ?? "—"}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Shares owned" value={sharesFmt(o?.shares ?? 0)} />
          <Stat label="Ownership" value={ctx.totalShares > 0 ? pctFmt(o?.displayPct ?? 0) : "—"} />
          <Stat label="Estimated holding value" value={money2(o?.value)} />
          <Stat label="Total invested" value={money2(inv.total)} hint={inv.withdrawn > 0 ? `Withdrawn ${money2(inv.withdrawn)}` : `Initial ${money2(Number(h.initial_investment))}`} />
        </div>
        <Card title="Investment history">
          <Table head={["Date", "Type", "Amount", "Wallet", "Note"]} rows={[...cap.map((c) => [c.entry_date, c.entry_type, money2(Number(c.amount)), c.wallet ?? "—", c.note ?? "—"]), [h.joined_on ?? "—", "Initial investment", money2(Number(h.initial_investment)), "—", "—"]]} />
        </Card>
        <Card title="Share history"><TxTable ctx={ctx} txs={newestFirst(ctx.txs.filter((t) => t.to_shareholder_id === h.id || t.from_shareholder_id === h.id))} /></Card>
      </DialogContent>
    </Dialog>
  );
}

function BusinessValuation({ ctx }: { ctx: ShareCtx }) {
  const [editing, setEditing] = useState<Partial<ValuationItem> | null>(null);
  const save = useSave("valuation_items");
  const groups: ValuationGroup[] = ["Current assets", "Fixed and other assets", "Liabilities"];
  const items = [...(ctx.finance.valuationItems ?? [])].sort((a, b) => b.effective_date.localeCompare(a.effective_date));
  const today = todayISO();
  const setStatus = async (i: ValuationItem, status: "active" | "void") => {
    if (status === "void" && !confirm(`Remove "${i.description}" from the valuation? The record is kept and marked as removed.`)) return;
    try { await save.mutateAsync({ id: i.id, values: { status } }); toast.success("Valuation recalculated."); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">{ESTIMATE}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Total assets" value={money2(ctx.valuation.totalAssets)} />
        <Stat label="Total liabilities" value={money2(ctx.valuation.totalLiabilities)} />
        <Stat label="Net business valuation" value={money2(ctx.valuation.net)} hint="Total assets minus total liabilities" />
      </div>
      {groups.map((g) => {
        const lines = ctx.valuation.lines.filter((l) => l.group === g);
        return (
          <Card key={g} title={g}>
            <Table head={["Category", "Description", "Basis", "Source", "Amount"]} rows={[
              ...lines.map((l) => [l.category, l.label, l.basis, l.source, money2(l.amount)]),
              [<b>Total</b>, "", "", "", <b>{money2(lines.reduce((a, l) => a + l.amount, 0))}</b>],
            ]} />
          </Card>
        );
      })}
      <Card title="Other assets and liabilities you record" action={ctx.admin && <Button size="sm" onClick={() => setEditing({})}><Plus className="size-4" /> Add asset or liability</Button>}>
        <p className="mb-3 text-xs text-muted-foreground">Cash, receivables, stock, accessories, asset purchases and payables come from your existing records automatically, so each is counted once. Expenses are not assets; they already reduce cash. Use this list only for items not tracked elsewhere, such as furniture, equipment, loans or an approved revaluation.</p>
        {items.length === 0 ? <Empty>Nothing recorded here yet.</Empty> : (
          <Table head={["Effective", "Type", "Category", "Description", "Basis", "Amount", "Status", ""]} rows={items.map((i) => [
            i.effective_date, i.kind === "liability" ? "Liability" : "Asset", i.category, <span className="block max-w-56 truncate" title={i.description}>{i.description}</span>, i.valuation_basis, money2(Number(i.amount)),
            i.status === "void" ? <span className="text-muted-foreground">Removed</span> : i.effective_date > today ? "Not yet effective" : "Counted",
            ctx.admin ? <span className="flex justify-end gap-1">
              {i.status === "active" && <Button size="sm" variant="ghost" onClick={() => setEditing(i)}>Edit</Button>}
              <Button size="sm" variant="ghost" onClick={() => setStatus(i, i.status === "void" ? "active" : "void")}>{i.status === "void" ? "Restore" : "Remove"}</Button>
            </span> : null,
          ])} />
        )}
      </Card>
      {editing && <ValuationItemDialog item={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ShareValuation({ ctx }: { ctx: ShareCtx }) {
  const last = ctx.snapshots[0];
  const prev = last?.value_per_share ?? null;
  const change = ctx.vps !== null && prev !== null ? roundMoney(ctx.vps - Number(prev)) : null;
  if (ctx.totalShares <= 0)
    return (
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Net business valuation" value={money2(ctx.valuation.net)} />
          <Stat label="Total issued shares" value="Not set up" />
          <Stat label="Value per share" value="—" hint="Cannot be calculated without issued shares" />
        </div>
        <Card title="Set up the opening share structure"><OpeningSetup ctx={ctx} /></Card>
      </div>
    );
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">Value per share = net business valuation ÷ total issued shares. A change in valuation changes the value per share only, never the number of shares or ownership.</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Net business valuation" value={money2(ctx.valuation.net)} />
        <Stat label="Total issued shares" value={sharesFmt(ctx.totalShares)} />
        <Stat label="Current value per share" value={money2(ctx.vps)} />
        <Stat label="Previous value per share" value={money2(prev === null ? null : Number(prev))} hint={last ? `Snapshot saved ${when(last.snapshot_at)}` : "No snapshot saved yet"} />
        <Stat label="Change since that snapshot" value={change === null ? "—" : `${change > 0 ? "+" : ""}${money2(change)}`} />
      </div>
      <Card title="Holdings at the current value per share">
        <Table head={["Shareholder", "Shares", "Ownership", "Estimated holding value"]} rows={[
          ...ctx.own.map((o) => [o.name, sharesFmt(o.shares), pctFmt(o.displayPct), money2(o.value)]),
          [<b>Total</b>, <b>{sharesFmt(ctx.totalShares)}</b>, <b>100.00%</b>, <b>{money2(ctx.valuation.net)}</b>],
        ]} />
      </Card>
      <Card title="Value per share trend"><Trend snapshots={ctx.snapshots} field="value_per_share" label="Value per share" /></Card>
    </div>
  );
}

function Investors({ ctx }: { ctx: ShareCtx }) {
  const [requestId, setRequestId] = useState<string | null>(null);
  const capital = [...ctx.finance.capital].sort((a, b) => b.entry_date.localeCompare(a.entry_date));
  const investorTx = newestFirst(ctx.txs.filter((t) => t.tx_type === "issuance" || t.tx_type === "transfer"));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Add an investor either by issuing new shares (money enters the business) or by transferring existing shares (money goes to the seller).</p>
        {ctx.admin ? <Button onClick={() => setRequestId(crypto.randomUUID())}><Plus className="size-4" /> Add new investor</Button> : <p className="text-sm text-muted-foreground">Only administrators can add investors.</p>}
      </div>
      <Card title="Investor share transactions"><TxTable ctx={ctx} txs={investorTx} /></Card>
      <Card title="Contributions to the business">
        <p className="mb-3 text-xs text-muted-foreground">Money put into or taken out of the business. Transfers between shareholders are not listed because that money does not reach the business.</p>
        <Table head={["Date", "Shareholder", "Type", "Amount", "Wallet", "Note"]} rows={[
          ...capital.map((c) => [c.entry_date, c.shareholder, c.entry_type, money2(Number(c.amount)), c.wallet ?? "—", <span className="block max-w-64 truncate" title={c.note ?? ""}>{c.note ?? "—"}</span>]),
          ...ctx.finance.shareholders.filter((h) => Number(h.initial_investment) > 0).map((h) => [h.joined_on ?? "—", h.name, "Initial investment", money2(Number(h.initial_investment)), "—", "—"]),
        ]} />
        {capital.length === 0 && ctx.finance.shareholders.every((h) => !(Number(h.initial_investment) > 0)) && <Empty>No contributions recorded yet.</Empty>}
      </Card>
      {requestId && <InvestorDialog key={requestId} ctx={ctx} requestId={requestId} onClose={() => setRequestId(null)} />}
    </div>
  );
}

function Transactions({ ctx }: { ctx: ShareCtx }) {
  const [type, setType] = useState("");
  const [reversing, setReversing] = useState<ShareTx | null>(null);
  const rows = newestFirst(ctx.txs).filter((t) => !type || t.tx_type === type);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <NativeSelect aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(TX_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </NativeSelect>
        <p className="text-xs text-muted-foreground">Records are never edited or deleted. A mistake is corrected with a reversal record.</p>
      </div>
      <Card title="Share transactions"><TxTable ctx={ctx} txs={rows} {...(ctx.admin ? { onReverse: setReversing } : {})} /></Card>
      {reversing && <ReverseDialog tx={reversing} onClose={() => setReversing(null)} />}
    </div>
  );
}

function History({ ctx }: { ctx: ShareCtx }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [asOf, setAsOf] = useState(todayISO());
  const [viewing, setViewing] = useState<Snapshot | null>(null);
  const saveFn = useServerFn(saveValuationSnapshotFn);
  const save = useMutation({
    mutationFn: () => saveFn({ data: note.trim() ? { note: note.trim() } : {} }),
    onSuccess: () => { setNote(""); void qc.invalidateQueries({ queryKey: ["table"] }); toast.success("Valuation snapshot saved."); },
    onError: (e) => toast.error(e.message),
  });
  const past = ownership(ctx.finance.shareholders, ctx.txs, null, asOf).filter((o) => o.shares > 0);
  const pastTotal = totalIssuedShares(ctx.txs, asOf);
  const pastSnap = ctx.snapshots.find((s) => s.snapshot_at.slice(0, 10) <= asOf);
  const pastVps = pastSnap && pastTotal > 0 ? Number(pastSnap.net_valuation) / pastTotal : null;
  return (
    <div className="space-y-5">
      {ctx.admin && (
        <Card title="Save a snapshot now">
          <p className="mb-3 text-xs text-muted-foreground">A snapshot is saved automatically after every share transaction. Save one yourself after updating your financial records. Opening this page never creates one.</p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1"><Field label="Note (optional)"><Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></Field></div>
            <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save snapshot"}</Button>
          </div>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Business valuation trend"><Trend snapshots={ctx.snapshots} field="net_valuation" label="Net valuation" /></Card>
        <Card title="Value per share trend"><Trend snapshots={ctx.snapshots} field="value_per_share" label="Value per share" /></Card>
      </div>
      <Card title="Ownership on a past date" action={<Input type="date" className="w-44" aria-label="Ownership as of date" max={todayISO()} value={asOf} onChange={(e) => setAsOf(e.target.value || todayISO())} />}>
        {past.length === 0 ? <Empty>No shares were issued on or before {asOf}.</Empty> : <>
          <Table head={["Shareholder", "Shares", "Ownership", "Estimated holding value"]} rows={[
            ...past.map((o) => [o.name, sharesFmt(o.shares), pctFmt(o.displayPct), money2(pastVps === null ? null : roundMoney(o.shares * pastVps))]),
            [<b>Total</b>, <b>{sharesFmt(pastTotal)}</b>, <b>100.00%</b>, <b>{money2(pastSnap ? Number(pastSnap.net_valuation) : null)}</b>],
          ]} />
          <p className="mt-2 text-xs text-muted-foreground">{pastSnap ? `Values use the snapshot saved ${when(pastSnap.snapshot_at)} (net valuation ${money2(Number(pastSnap.net_valuation))}).` : "No valuation snapshot was saved on or before this date, so holding values are not shown."}</p>
        </>}
      </Card>
      <Card title="Saved snapshots">
        {ctx.snapshots.length === 0 ? <Empty>No snapshots saved yet.</Empty> : (
          <Table head={["Saved", "Reason", "Total assets", "Total liabilities", "Net valuation", "Issued shares", "Value per share", "Note", ""]} rows={ctx.snapshots.map((s) => [
            when(s.snapshot_at), SNAPSHOT_SOURCE[s.source] ?? s.source, money2(Number(s.total_assets)), money2(Number(s.total_liabilities)), money2(Number(s.net_valuation)), sharesFmt(Number(s.total_shares)),
            money2(s.value_per_share === null ? null : Number(s.value_per_share)), <span className="block max-w-48 truncate" title={s.note ?? ""}>{s.note ?? "—"}</span>,
            <Button size="sm" variant="ghost" onClick={() => setViewing(s)}><Eye className="size-4" /> View</Button>,
          ])} />
        )}
      </Card>
      {viewing && <SnapshotDialog s={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function SnapshotDialog({ s, onClose }: { s: Snapshot; onClose: () => void }) {
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Snapshot saved {when(s.snapshot_at)}</DialogTitle>
          <DialogDescription>{SNAPSHOT_SOURCE[s.source] ?? s.source} · {VALUATION_METHODS[s.method as keyof typeof VALUATION_METHODS] ?? s.method} · Historical figures as saved, not current estimates.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Net valuation" value={money2(Number(s.net_valuation))} />
          <Stat label="Issued shares" value={sharesFmt(Number(s.total_shares))} />
          <Stat label="Value per share" value={money2(s.value_per_share === null ? null : Number(s.value_per_share))} />
        </div>
        <Card title="Ownership at that time">
          {list(s.ownership).length === 0 ? <Empty>No shares were issued.</Empty> : <Table head={["Shareholder", "Shares", "Ownership", "Value"]} rows={list(s.ownership).map((o) => [String(o["name"] ?? "—"), sharesFmt(Number(o["shares"] ?? 0)), pctFmt(Number(o["displayPct"] ?? 0)), money2(o["value"] === null || o["value"] === undefined ? null : Number(o["value"]))])} />}
        </Card>
        <Card title="Assets and liabilities at that time">
          <Table head={["Group", "Category", "Description", "Amount"]} rows={list(s.breakdown).map((l) => [String(l["group"] ?? ""), String(l["category"] ?? ""), String(l["label"] ?? ""), money2(Number(l["amount"] ?? 0))])} />
        </Card>
      </DialogContent>
    </Dialog>
  );
}

function Reports({ ctx }: { ctx: ShareCtx }) {
  const [holder, setHolder] = useState(ctx.finance.shareholders[0]?.id ?? "");
  const [busy, setBusy] = useState("");
  const run = async (id: ShareReportId, kind: "pdf" | "excel") => {
    setBusy(`${id}-${kind}`);
    try {
      const r = buildShareReport(id, { today: todayISO(), valuation: ctx.valuation, holders: ctx.finance.shareholders, own: ctx.own, totalShares: ctx.totalShares, vps: ctx.vps, capital: ctx.finance.capital, txs: ctx.txs, snapshots: ctx.snapshots }, holder);
      await (kind === "pdf" ? exportPDF(r.title, r.sections) : exportExcel(r.title, r.sections));
    } catch (e) { toast.error((e as Error).message); }
    setBusy("");
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Every report states the reporting date, the currency (BDT), the valuation method, and whether figures are current estimates or saved history.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {SHARE_REPORTS.map((r) => (
          <div key={r.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <div><h2 className="font-semibold">{r.title}</h2><p className="text-sm text-muted-foreground">{r.note}</p></div>
            {r.id === "statement" && (
              <NativeSelect aria-label="Shareholder for the statement" value={holder} onChange={(e) => setHolder(e.target.value)}>
                {ctx.finance.shareholders.length === 0 && <option value="">No shareholders yet</option>}
                {ctx.finance.shareholders.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
              </NativeSelect>
            )}
            <div className="mt-auto flex gap-2">
              <Button size="sm" variant="secondary" disabled={busy !== ""} onClick={() => run(r.id, "pdf")}><Download className="size-4" /> PDF</Button>
              <Button size="sm" variant="secondary" disabled={busy !== ""} onClick={() => run(r.id, "excel")}><Download className="size-4" /> Excel</Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ShareSettings({ ctx }: { ctx: ShareCtx }) {
  const opening = ctx.txs.filter((t) => t.tx_type === "opening" && t.status === "confirmed");
  return (
    <div className="space-y-4">
      <Card title="Valuation method">
        <p className="text-sm">{VALUATION_METHODS[ctx.valuation.method]}</p>
        <p className="mt-1 text-sm text-muted-foreground">Net business valuation = total recognized assets − total recognized liabilities. This is the only approved method today; another method can be added later without changing your records.</p>
      </Card>
      <Card title="Share structure">
        {ctx.totalShares > 0 ? (
          <p className="text-sm">{sharesFmt(ctx.totalShares)} shares issued{opening[0] ? `, opening structure effective ${opening[0].tx_date}` : ""}. Further changes are made in Investors (new shares or transfers) and corrected in Share Transactions (reversals).</p>
        ) : <OpeningSetup ctx={ctx} />}
      </Card>
      <Card title="Rounding and currency">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Currency: Bangladeshi taka (BDT).</li>
          <li>Shares are kept to 4 decimal places; money to 2 decimal places.</li>
          <li>Displayed ownership percentages are rounded to 2 decimal places and always add up to 100%.</li>
        </ul>
      </Card>
      <Card title="Who can change what">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Every team member can view this page and download reports.</li>
          <li>Only administrators can set up shares, add investors, reverse transactions, record assets or liabilities, and save snapshots.</li>
          <li>{ctx.admin ? "You are signed in as an administrator." : "You are signed in as a team member without administrator rights."}</li>
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">Opening balances for stock, assets, receivables and payables are set in <Link to="/settings" className="text-primary underline">Settings</Link>.</p>
      </Card>
    </div>
  );
}
