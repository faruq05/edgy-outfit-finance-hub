import { useState } from "react";
import { Plus, ArrowRightLeft } from "lucide-react";
import { Page, Section, Stats, Stat, DataTable, Modal, F, Grid, TextIn, WalletSelect, SupplierSelect, Pill, NativeSelect, Button, Input, ConfirmButton } from "./kit";
import { money, today, useIsAdmin, useRows, useRun, useSaveRow, type Row } from "@/lib/v3";

const nameOf = (rows: Row[] | undefined, id: string | null | undefined) => (rows ?? []).find((r) => r.id === id)?.name ?? "—";

// ---------------- Assets ----------------
export function AssetsPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const assets = useRows<Row>("assets", { order: "created_at" }); const wallets = useRows<Row>("wallets");
  const [open, setOpen] = useState(false);
  const live = (assets.data ?? []).filter((a) => !a.voided_at);
  return (
    <Page title="Assets" subtitle="Existing (Old) and newly purchased (New) fixed assets. No depreciation: value stays as recorded." actions={<Button onClick={() => setOpen(true)}><Plus className="size-4" /> Add asset</Button>}>
      <Stats><Stat label="Fixed asset value" value={money(live.reduce((s, a) => s + Number(a.value), 0))} /><Stat label="Assets" value={live.length} /><Stat label="Old (existing)" value={money(live.filter((a) => a.entry_type === "old").reduce((s, a) => s + Number(a.value), 0))} /><Stat label="New (purchased)" value={money(live.filter((a) => a.entry_type === "new").reduce((s, a) => s + Number(a.value), 0))} /></Stats>
      <DataTable rows={assets.data ?? []} loading={assets.isLoading} cols={[
        { h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.entry_date }, { h: "Asset", cell: (r) => <span className="font-medium">{r.name}</span> }, { h: "Category", cell: (r) => r.category ?? "—" },
        { h: "Type", cell: (r) => <Pill tone={r.voided_at ? "danger" : r.entry_type === "old" ? "info" : "success"}>{r.voided_at ? "Void" : r.entry_type === "old" ? "OLD (existing)" : "NEW (purchase)"}</Pill> },
        { h: "Value", right: true, cell: (r) => money(r.value) }, { h: "Paid", right: true, cell: (r) => r.entry_type === "new" ? money(r.paid_amount) : "—" }, { h: "Wallet", cell: (r) => r.wallet_id ? nameOf(wallets.data, r.wallet_id) : "—" },
        { h: "", cell: (r) => isAdmin && !r.voided_at ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_asset", { _id: r.id, _reason: w }, "Asset voided"); }} /> : null },
      ]} />
      {open && <AssetDialog onClose={() => setOpen(false)} />}
    </Page>
  );
}
function AssetDialog({ onClose }: { onClose: () => void }) {
  const run = useRun(); const [type, setType] = useState<"old" | "new">("new");
  const [name, setName] = useState(""); const [cat, setCat] = useState(""); const [value, setValue] = useState(""); const [date, setDate] = useState(today()); const [note, setNote] = useState("");
  const [supplier, setSupplier] = useState(""); const [party, setParty] = useState(""); const [wallet, setWallet] = useState(""); const [paid, setPaid] = useState("");
  const v = Number(value || 0); const p = paid === "" ? v : Number(paid);
  return (
    <Modal open onClose={onClose} title="Add asset" description="OLD = already owned before the system started (no cash moves). NEW = purchased now." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button disabled={!name.trim() || !(v >= 0) || value === ""} onClick={async () => { const r = await run("post_asset", { _name: name, _category: cat || null, _type: type, _value: v, _date: date, _note: note || null, _supplier: supplier || null, _supplier_name: party || null, _wallet: wallet || null, _paid: type === "new" ? p : null }, "Asset saved"); if (r.ok) onClose(); }}>Save</Button></>}>
      <div className="flex gap-2">{(["old", "new"] as const).map((t) => <Button key={t} variant={type === t ? "default" : "outline"} onClick={() => setType(t)}>{t === "old" ? "OLD (Existing)" : "NEW (Purchase)"}</Button>)}</div>
      <Grid><F label="Asset name"><TextIn value={name} set={setName} /></F><F label="Category"><TextIn value={cat} set={setCat} /></F><F label={type === "old" ? "Current value (BDT)" : "Purchase cost (BDT)"}><TextIn type="number" value={value} set={setValue} /></F><F label="Date"><TextIn type="date" value={date} set={setDate} /></F></Grid>
      {type === "new" && <Grid><F label="Supplier"><SupplierSelect value={supplier} set={setSupplier} /></F>{!supplier && <F label="…or person owed"><TextIn value={party} set={setParty} /></F>}<F label="Paid from wallet"><WalletSelect value={wallet} set={setWallet} allowNone="No payment now" /></F><F label="Amount paid now" hint={`Unpaid ${money(Math.max(v - p, 0))} becomes a payable`}><TextIn type="number" value={paid} set={setPaid} placeholder={String(v)} /></F></Grid>}
      <F label="Note"><TextIn value={note} set={setNote} /></F>
    </Modal>
  );
}

// ---------------- Expenses ----------------
export function ExpensesPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const ex = useRows<Row>("expenses", { order: "created_at" }); const wallets = useRows<Row>("wallets");
  const [open, setOpen] = useState(false); const year = String(new Date().getFullYear());
  const live = (ex.data ?? []).filter((e) => !e.voided_at && !e.archived_at);
  return (
    <Page title="Expenses" subtitle="Normal business expenses only. Stock, assets and commission payments are recorded in their own modules, and heat press is tracked on orders." actions={<Button onClick={() => setOpen(true)}><Plus className="size-4" /> Add expense</Button>}>
      <Stats><Stat label="Expenses this year" value={money(live.filter((e) => e.expense_date.startsWith(year)).reduce((s, e) => s + Number(e.amount), 0))} /><Stat label="All expenses" value={money(live.reduce((s, e) => s + Number(e.amount), 0))} /><Stat label="Unpaid (payable)" value={money(live.filter((e) => !e.paid).reduce((s, e) => s + Number(e.amount), 0))} /></Stats>
      <DataTable rows={ex.data ?? []} loading={ex.isLoading} cols={[
        { h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.expense_date }, { h: "Category", cell: (r) => r.category }, { h: "Note", cell: (r) => r.note ?? r.payee ?? "" },
        { h: "Amount", right: true, cell: (r) => money(r.amount) }, { h: "Paid from", cell: (r) => r.paid ? nameOf(wallets.data, r.wallet_id) : <Pill tone="warning">Unpaid</Pill> },
        { h: "", cell: (r) => isAdmin && !r.voided_at ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_expense", { _id: r.id, _reason: w }, "Expense voided"); }} /> : r.voided_at ? <Pill tone="danger">Void</Pill> : null },
      ]} />
      {open && <ExpenseDialog onClose={() => setOpen(false)} />}
    </Page>
  );
}
function ExpenseDialog({ onClose }: { onClose: () => void }) {
  const run = useRun(); const cats = useRows<Row>("expense_categories", { order: "sort", asc: true });
  const [date, setDate] = useState(today()); const [cat, setCat] = useState(""); const [amount, setAmount] = useState(""); const [paid, setPaid] = useState(true); const [wallet, setWallet] = useState(""); const [note, setNote] = useState(""); const [payee, setPayee] = useState("");
  return (
    <Modal open onClose={onClose} title="Add expense" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!cat || !(Number(amount) > 0) || (paid && !wallet)} onClick={async () => { const r = await run("post_expense", { _date: date, _category: cat, _amount: Number(amount), _paid: paid, _wallet: paid ? wallet : null, _note: note || null, _payee: payee || null }, "Expense saved"); if (r.ok) onClose(); }}>Save</Button></>}>
      <Grid><F label="Date"><TextIn type="date" value={date} set={setDate} /></F>
        <F label="Category"><NativeSelect className="w-full" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Choose…</option>{(cats.data ?? []).filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></F>
        <F label="Amount (BDT)"><TextIn type="number" value={amount} set={setAmount} /></F>
        <F label="Status"><NativeSelect className="w-full" value={paid ? "paid" : "unpaid"} onChange={(e) => setPaid(e.target.value === "paid")}><option value="paid">Paid now</option><option value="unpaid">Unpaid (creates a payable)</option></NativeSelect></F>
        {paid ? <F label="Paid from wallet"><WalletSelect value={wallet} set={setWallet} /></F> : <F label="Who is owed"><TextIn value={payee} set={setPayee} /></F>}
      </Grid>
      <F label="Note"><TextIn value={note} set={setNote} /></F>
    </Modal>
  );
}

// ---------------- Cash & Accounts ----------------
export function AccountsPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const bal = useRows<Row>("wallet_balances", {}); const tx = useRows<Row>("wallet_txns", { order: "created_at" });
  const orders = useRows<Row>("order_summary", {}); const [transfer, setTransfer] = useState(false); const [correct, setCorrect] = useState(false); const [sel, setSel] = useState("");
  const total = (bal.data ?? []).reduce((s, b) => s + Number(b.balance), 0);
  const held = (orders.data ?? []).filter((o) => o.status === "Delivered").reduce((s, o) => s + Number(o.cod_held), 0);
  const w = (id: string) => nameOf(bal.data?.map((b) => ({ id: b.wallet_id, name: b.name })) as Row[], id);
  const list = (tx.data ?? []).filter((t) => !sel || t.wallet_id === sel).slice(0, 300);
  const reversed = new Set((tx.data ?? []).filter((t) => t.reverses).map((t) => t.reverses));
  return (
    <Page title="Cash & Accounts" subtitle="One wallet ledger is the source of truth. Total cash is the sum of settled wallet balances. COD held by couriers is not cash until it is settled." actions={<><Button variant="outline" onClick={() => setTransfer(true)}><ArrowRightLeft className="size-4" /> Fund transfer</Button>{isAdmin && <Button variant="outline" onClick={() => setCorrect(true)}>Manual correction</Button>}</>}>
      <Stats><Stat label="Total settled cash" value={money(total)} /><Stat label="COD held by couriers" value={money(held)} hint="Awaiting settlement, not in cash" />
        {(bal.data ?? []).filter((b) => b.is_active).map((b) => <Stat key={b.wallet_id} label={b.name} value={money(b.balance)} hint={`opening ${money(b.opening_balance)}`} />)}</Stats>
      <Section title="Courier COD awaiting settlement" hint="Open the order to record the courier's settlement into a wallet.">
        <DataTable rows={(orders.data ?? []).filter((o) => Number(o.cod_held) > 0)} empty="No COD is being held." cols={[{ h: "Order", cell: (r) => r.order_no }, { h: "Customer", cell: (r) => r.customer_name }, { h: "COD held", right: true, cell: (r) => money(r.cod_held) }]} />
      </Section>
      <Section title="Wallet transaction history" actions={<NativeSelect value={sel} onChange={(e) => setSel(e.target.value)}><option value="">All wallets</option>{(bal.data ?? []).map((b) => <option key={b.wallet_id} value={b.wallet_id}>{b.name}</option>)}</NativeSelect>}>
        <DataTable rows={list} loading={tx.isLoading} cols={[{ h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.txn_date }, { h: "Wallet", cell: (r) => w(r.wallet_id) }, { h: "Type", cell: (r) => r.kind.replaceAll("_", " ") },
          { h: "In", right: true, cell: (r) => r.direction === "in" ? money(r.amount) : "" }, { h: "Out", right: true, cell: (r) => r.direction === "out" ? money(r.amount) : "" }, { h: "Note", cell: (r) => r.note ?? "" },
          { h: "", cell: (r) => isAdmin && r.kind !== "reversal" && !reversed.has(r.id) ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("delete_wallet_txn", { _id: r.id, _reason: w }, "Deleted and reversed"); }}><p className="text-sm text-muted-foreground">Deletes the record this entry belongs to (order payment, expense, transfer, commission payment, investment, payable or receivable payment, stock purchase or asset) and reverses every effect it had on stock, wallets, receivables, payables and commission. Other rows are reversed by a new entry.</p></ConfirmButton> : null }]} />
      </Section>
      {transfer && <TransferDialog onClose={() => setTransfer(false)} />}
      {correct && <CorrectionDialog onClose={() => setCorrect(false)} />}
    </Page>
  );
}
function TransferDialog({ onClose }: { onClose: () => void }) {
  const run = useRun(); const [f, setF] = useState(""); const [t, setT] = useState(""); const [a, setA] = useState(""); const [d, setD] = useState(today()); const [n, setN] = useState("");
  return (<Modal open onClose={onClose} title="Fund transfer" description="Moves money between wallets. It is not income, expense, profit or investment; total cash does not change." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!f || !t || f === t || !(Number(a) > 0)} onClick={async () => { const r = await run("post_transfer", { _from: f, _to: t, _amount: Number(a), _date: d, _note: n || null }, "Transfer saved"); if (r.ok) onClose(); }}>Transfer</Button></>}>
    <Grid><F label="From wallet"><WalletSelect value={f} set={setF} /></F><F label="To wallet"><WalletSelect value={t} set={setT} exclude={f} /></F><F label="Amount"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F></Grid><F label="Note (optional)"><TextIn value={n} set={setN} /></F></Modal>);
}
function CorrectionDialog({ onClose }: { onClose: () => void }) {
  const run = useRun(); const [w, setW] = useState(""); const [a, setA] = useState(""); const [why, setWhy] = useState("");
  return (<Modal open onClose={onClose} title="Manual wallet correction" description="Administrator only. A reason is required and the correction appears in the Activity log." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!w || !Number(a) || why.trim().length < 3} onClick={async () => { const r = await run("correct_wallet", { _wallet: w, _delta: Number(a), _reason: why }, "Correction recorded"); if (r.ok) onClose(); }}>Apply</Button></>}>
    <Grid><F label="Wallet"><WalletSelect value={w} set={setW} /></F><F label="Change (+/−)"><TextIn type="number" value={a} set={setA} /></F></Grid><F label="Reason"><TextIn value={why} set={setWhy} /></F></Modal>);
}

// ---------------- Receivables & Payables ----------------
export function DuesPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const rec = useRows<Row>("receivables_all", {}); const pay = useRows<Row>("payables_summary", { order: "created_at" }); const sup = useRows<Row>("suppliers", { order: "name", asc: true });
  const [recv, setRecv] = useState<Row | null>(null); const [rp, setRp] = useState<Row | null>(null); const [dlg, setDlg] = useState<"loan" | "payable" | "opening" | "supplier" | null>(null);
  const tr = (rec.data ?? []).reduce((s, r) => s + Number(r.remaining), 0); const live = (pay.data ?? []).filter((p) => !p.voided_at); const tp = live.reduce((s, p) => s + Number(p.remaining), 0);
  return (
    <Page title="Receivables & Payables" subtitle="Receivables: money customers owe. Payables: money the business owes suppliers or people, including loans received.">
      <Stats><Stat label="Total receivables" value={money(tr)} /><Stat label="Total payables" value={money(tp)} /><Stat label="Loans to repay" value={money(live.filter((p) => p.kind === "loan").reduce((s, p) => s + Number(p.remaining), 0))} /></Stats>
      <Section title="Customer receivables" hint="Created automatically when an order is delivered with an unpaid amount." actions={isAdmin ? <Button size="sm" variant="outline" onClick={() => setDlg("opening")}>Add opening receivable</Button> : undefined}>
        <DataTable rows={rec.data ?? []} cols={[{ h: "Customer", cell: (r) => <div><div className="font-medium">{r.customer_name}</div><div className="text-xs text-muted-foreground">{r.phone}</div></div> }, { h: "Reference", cell: (r) => r.reference }, { h: "Total due", right: true, cell: (r) => money(r.total_due) }, { h: "Received", right: true, cell: (r) => money(r.received) }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) },
          { h: "Status", cell: (r) => <Pill tone={r.status === "Paid" ? "success" : r.status === "Part-paid" ? "warning" : "danger"}>{r.status}</Pill> }, { h: "", cell: (r) => <div className="flex justify-end gap-1">{Number(r.remaining) > 0 && <Button size="sm" onClick={() => setRecv(r)}>Receive payment</Button>}{isAdmin && <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run(r.source === "order" ? "delete_order" : "delete_opening_receivable", r.source === "order" ? { _id: r.ref_id, _restock: true, _reason: w } : { _id: r.ref_id, _reason: w }, "Receivable deleted"); }}><p className="text-sm text-muted-foreground">{r.source === "order" ? "Deletes the order: its payments return to wallets, its stock returns to inventory and its commission is cancelled." : "Deletes this opening receivable and reverses its receipts from wallets."}</p></ConfirmButton>}</div> }]} />
      </Section>
      <Section title="Payables" actions={<><Button size="sm" variant="outline" onClick={() => setDlg("payable")}>Add liability</Button>{isAdmin && <Button size="sm" onClick={() => setDlg("loan")}>Receive loan / cash</Button>}</>}>
        <DataTable rows={pay.data ?? []} cols={[{ h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.payable_date }, { h: "Person / supplier", cell: (r) => r.party_name }, { h: "Type", cell: (r) => r.kind }, { h: "Reason", cell: (r) => r.reason ?? "" }, { h: "Amount", right: true, cell: (r) => money(r.amount) }, { h: "Repaid", right: true, cell: (r) => money(r.repaid) }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) },
          { h: "Status", cell: (r) => <Pill tone={r.status === "Paid" ? "success" : r.status === "Part-paid" ? "warning" : r.status === "Void" ? "danger" : "danger"}>{r.status}</Pill> }, { h: "", cell: (r) => <div className="flex justify-end gap-1">{!r.voided_at && Number(r.remaining) > 0 && <Button size="sm" onClick={() => setRp(r)}>Repay</Button>}{isAdmin && !r.voided_at && <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_payable", { _id: r.id, _reason: w }, "Payable deleted"); }}><p className="text-sm text-muted-foreground">Removes this payable. Loans also return their cash to the receiving wallet. Purchases and expenses are deleted from their own modules.</p></ConfirmButton>}</div> }]} />
      </Section>
      <Section title="Suppliers" actions={<Button size="sm" variant="outline" onClick={() => setDlg("supplier")}>Add supplier</Button>}>
        <DataTable rows={(sup.data ?? []).filter((s) => !s.voided_at)} cols={[{ h: "Supplier", cell: (r) => r.name }, { h: "Phone", cell: (r) => r.phone ?? "" }, { h: "Owed", right: true, cell: (r) => money(live.filter((p) => p.supplier_id === r.id).reduce((s, p) => s + Number(p.remaining), 0)) }, { h: "", cell: (r) => isAdmin ? <ConfirmButton label="Delete" variant="destructive" onConfirm={async () => { await run("delete_supplier", { _id: r.id }, "Supplier deleted"); }}><p className="text-sm text-muted-foreground">Refused while the supplier has payables or purchases. Delete those first.</p></ConfirmButton> : null }]} />
      </Section>
      {recv && <SettleDialog title={`Receive payment: ${recv.customer_name}`} max={Number(recv.remaining)} onClose={() => setRecv(null)} onSave={(w, a, d) => run("receive_payment", { _source: recv.source, _ref: recv.ref_id, _wallet: w, _amount: a, _date: d }, "Payment received")} />}
      {rp && <SettleDialog title={`Repay ${rp.party_name}`} max={Number(rp.remaining)} onClose={() => setRp(null)} onSave={(w, a, d) => run("repay_payable", { _payable: rp.id, _wallet: w, _amount: a, _date: d }, "Repayment saved")} />}
      {dlg === "loan" && <SimpleDialog title="Receive loan / cash" onClose={() => setDlg(null)} fn="record_loan" wallet fields={[["_party", "Received from"], ["_reason", "Reason"]]} />}
      {dlg === "payable" && <SimpleDialog title="Add liability (no cash moves)" onClose={() => setDlg(null)} fn="add_payable" fields={[["_party", "Person / supplier"], ["_reason", "Reason"]]} />}
      {dlg === "opening" && <SimpleDialog title="Opening receivable" onClose={() => setDlg(null)} fn="add_opening_receivable" noDate fields={[["_name", "Customer name"], ["_phone", "Phone"], ["_note", "Note"]]} extra={{ _customer: null, _due: null }} />}
      {dlg === "supplier" && <SupplierDialog onClose={() => setDlg(null)} />}
    </Page>
  );
}
function SettleDialog({ title, max, onClose, onSave }: { title: string; max: number; onClose: () => void; onSave: (w: string, a: number, d: string) => Promise<{ ok: boolean }> }) {
  const [w, setW] = useState(""); const [a, setA] = useState(String(max)); const [d, setD] = useState(today());
  return (<Modal open onClose={onClose} title={title} description={`Up to ${money(max)}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!w || !(Number(a) > 0)} onClick={async () => { const r = await onSave(w, Number(a), d); if (r.ok) onClose(); }}>Save</Button></>}>
    <Grid cols={3}><F label="Wallet"><WalletSelect value={w} set={setW} /></F><F label="Amount"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F></Grid></Modal>);
}
function SimpleDialog({ title, fn, fields, wallet, noDate, extra, onClose }: { title: string; fn: string; fields: [string, string][]; wallet?: boolean; noDate?: boolean; extra?: Record<string, unknown>; onClose: () => void }) {
  const run = useRun(); const [v, setV] = useState<Record<string, string>>({}); const [amount, setAmount] = useState(""); const [w, setW] = useState(""); const [d, setD] = useState(today()); const [due, setDue] = useState("");
  return (<Modal open onClose={onClose} title={title} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!(Number(amount) > 0) || (wallet && !w)} onClick={async () => {
    const args: any = { ...extra, ...v, _amount: Number(amount) }; if (wallet) args._wallet = w; if (noDate) args._due = due || null; else { args._date = d; if (!wallet) args._supplier = null; args._due = due || null; }
    const r = await run(fn, args, "Saved"); if (r.ok) onClose(); }}>Save</Button></>}>
    <Grid>{fields.map(([k, l]) => <F key={k} label={l}><TextIn value={v[k] ?? ""} set={(x) => setV((p) => ({ ...p, [k]: x }))} /></F>)}<F label="Amount"><TextIn type="number" value={amount} set={setAmount} /></F>{wallet && <F label="Into wallet"><WalletSelect value={w} set={setW} /></F>}{!noDate && <F label="Date"><TextIn type="date" value={d} set={setD} /></F>}<F label="Due date (optional)"><TextIn type="date" value={due} set={setDue} /></F></Grid></Modal>);
}
function SupplierDialog({ onClose }: { onClose: () => void }) {
  const save = useSaveRow("suppliers"); const [n, setN] = useState(""); const [p, setP] = useState("");
  return (<Modal open onClose={onClose} title="Add supplier" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!n.trim()} onClick={async () => { if (await save(undefined, { name: n.trim(), phone: p || null })) onClose(); }}>Save</Button></>}><Grid><F label="Name"><TextIn value={n} set={setN} /></F><F label="Phone"><TextIn value={p} set={setP} /></F></Grid></Modal>);
}

// ---------------- Commission ----------------
export function CommissionPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const sum = useRows<Row>("commission_summary", { order: "name", asc: true }); const pays = useRows<Row>("commission_payments", { order: "created_at" }); const save = useSaveRow("commission_people");
  const [pay, setPay] = useState<Row | null>(null); const [edit, setEdit] = useState<Row | "new" | null>(null);
  const tot = (k: string) => (sum.data ?? []).reduce((s, r) => s + Number(r[k]), 0);
  return (
    <Page title="Commission" subtitle="Commission is earned when an order is a real sale and is paid only when you record a payment. Wallet cash falls only by what is paid." actions={isAdmin ? <Button onClick={() => setEdit("new")}><Plus className="size-4" /> Add person</Button> : undefined}>
      <Stats><Stat label="Total earned" value={money(tot("earned"))} /><Stat label="Total paid" value={money(tot("paid"))} /><Stat label="Remaining / outstanding" value={money(tot("remaining"))} tone={tot("remaining") > 0 ? "bad" : undefined} /></Stats>
      <DataTable rows={sum.data ?? []} cols={[{ h: "ID", cell: (r) => <span className="font-mono text-xs">{r.code}</span> }, { h: "Name", cell: (r) => <span className="font-medium">{r.name}</span> }, { h: "Rate", right: true, cell: (r) => `${r.pct}%` }, { h: "Earned", right: true, cell: (r) => money(r.earned) }, { h: "Paid", right: true, cell: (r) => money(r.paid) }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) },
        { h: "Status", cell: (r) => <Pill tone={r.is_active ? "success" : "neutral"}>{r.is_active ? "Active" : "Inactive"}</Pill> },
        { h: "", cell: (r) => <div className="flex justify-end gap-1">{isAdmin && Number(r.remaining) > 0 && <Button size="sm" onClick={() => setPay(r)}>Pay</Button>}{isAdmin && <Button size="sm" variant="ghost" onClick={() => setEdit(r)}>Edit</Button>}{isAdmin && <ConfirmButton label="Delete" variant="destructive" onConfirm={async () => { await run("delete_commission_person", { _id: r.id }, "Person deleted"); }}><p className="text-sm text-muted-foreground">Only possible when this person has never earned or been paid commission and no order uses them. Otherwise deactivate them.</p></ConfirmButton>}</div> }]} />
      <Section title="Payment history"><DataTable rows={pays.data ?? []} cols={[{ h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.pay_date }, { h: "Person", cell: (r) => nameOf(sum.data, r.person_id) }, { h: "Amount", right: true, cell: (r) => money(r.amount) }, { h: "Note", cell: (r) => r.note ?? "" },
        { h: "", cell: (r) => isAdmin && !r.voided_at ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_commission_payment", { _id: r.id, _reason: w }, "Payment voided"); }} /> : r.voided_at ? <Pill tone="danger">Void</Pill> : null }]} /></Section>
      {pay && <SettleDialog title={`Pay commission: ${pay.name}`} max={Number(pay.remaining)} onClose={() => setPay(null)} onSave={(w, a, d) => run("pay_commission", { _person: pay.id, _wallet: w, _amount: a, _date: d, _note: null }, "Commission payment saved")} />}
      {edit && <PersonDialog row={edit === "new" ? null : edit} save={save} onClose={() => setEdit(null)} />}
    </Page>
  );
}
function PersonDialog({ row, save, onClose }: { row: Row | null; save: (id: string | undefined, v: Record<string, unknown>) => Promise<boolean>; onClose: () => void }) {
  const [n, setN] = useState(row?.name ?? ""); const [p, setP] = useState(String(row?.pct ?? "")); const [a, setA] = useState(row?.is_active ?? true);
  return (<Modal open onClose={onClose} title={row ? "Edit commission person" : "Add commission person"} description="The ID is generated automatically. Changing the rate affects new orders only." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!n.trim() || p === ""} onClick={async () => { if (await save(row?.id, { name: n.trim(), pct: Number(p), is_active: a })) onClose(); }}>Save</Button></>}>
    <Grid><F label="Name"><TextIn value={n} set={setN} /></F><F label="Commission %"><TextIn type="number" value={p} set={setP} /></F></Grid><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a} onChange={(e) => setA(e.target.checked)} /> Active</label></Modal>);
}
