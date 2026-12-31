import { useState } from "react";
import { Plus, ArrowRightLeft } from "lucide-react";
import { Page, Section, Stats, Stat, DataTable, Modal, F, Grid, TextIn, WalletSelect, Pill, NativeSelect, Button, ConfirmButton, OldNew, PaymentFields } from "./kit";
import { money, today, useIsAdmin, useRows, useRun, useSaveRow, type Row } from "@/lib/v3";

const nameOf = (rows: Row[] | undefined, id: string | null | undefined) => (rows ?? []).find((r) => r.id === id)?.name ?? "—";

// ---------------- Assets ----------------
export function AssetsPage() {
  const isAdmin = useIsAdmin(); const run = useRun(); const assets = useRows<Row>("assets", { order: "created_at" }); const wallets = useRows<Row>("wallets");
  const [open, setOpen] = useState(false);
  const all = (assets.data ?? []).filter((a) => !a.voided_at); const live = all.filter((a) => a.is_active); const off = all.filter((a) => !a.is_active); const sum = (l: Row[]) => l.reduce((s, a) => s + Number(a.value), 0);
  return (
    <Page title="Assets" subtitle="Existing (Old) and newly purchased (New) fixed assets. No depreciation: the value stays as recorded. Lost, broken or sold? Make it inactive and the total asset value falls by its value; make it active again and it returns." actions={<Button onClick={() => setOpen(true)}><Plus className="size-4" /> Add asset</Button>}>
      <Stats><Stat label="Total asset value" value={money(sum(live))} hint={`${live.length} active`} /><Stat label="Old (existing)" value={money(sum(live.filter((a) => a.entry_type === "old")))} /><Stat label="New (purchased)" value={money(sum(live.filter((a) => a.entry_type === "new")))} /><Stat label="Inactive" value={money(sum(off))} hint={`${off.length} not counted in the total`} /></Stats>
      <DataTable rows={(assets.data ?? []).filter((a) => !a.archived_at)} loading={assets.isLoading} cols={[
        { h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.entry_date }, { h: "Asset", cell: (r) => <span className="font-medium">{r.name}</span> }, { h: "Category", cell: (r) => r.category ?? "—" },
        { h: "Type", cell: (r) => <Pill tone={r.voided_at ? "danger" : r.entry_type === "old" ? "info" : "success"}>{r.voided_at ? "Void" : r.entry_type === "old" ? "OLD (existing)" : "NEW (purchase)"}</Pill> },
        { h: "Status", cell: (r) => r.voided_at ? "—" : <div><Pill tone={r.is_active ? "success" : "neutral"}>{r.is_active ? "Active" : "Inactive"}</Pill>{!r.is_active && <div className="mt-0.5 text-xs text-muted-foreground">{r.inactive_on} {r.inactive_reason}</div>}</div> },
        { h: "Value", right: true, cell: (r) => money(r.value) }, { h: "Paid", right: true, cell: (r) => r.entry_type === "new" ? money(r.paid_amount) : "—" }, { h: "Wallet", cell: (r) => r.wallet_id ? nameOf(wallets.data, r.wallet_id) : "—" },
        { h: "", cell: (r) => isAdmin && !r.voided_at ? <div className="flex justify-end gap-1">
          {r.is_active ? <ConfirmButton label="Make inactive" reason onConfirm={async (w) => { await run("set_asset_active", { _id: r.id, _active: false, _reason: w }, "Asset is inactive"); }}><p className="text-sm text-muted-foreground">Total asset value falls by {money(r.value)}. No cash moves. You can make it active again at any time.</p></ConfirmButton>
            : <Button size="sm" variant="outline" onClick={() => void run("set_asset_active", { _id: r.id, _active: true }, "Asset is active again")}>Make active</Button>}
          <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_asset", { _id: r.id, _reason: w }, "Asset voided"); }}><p className="text-sm text-muted-foreground">Only for an entry made by mistake: the purchase and its payment are reversed. For a lost or broken asset use Make inactive.</p></ConfirmButton></div> : null },
      ]} />
      {open && <AssetDialog onClose={() => setOpen(false)} />}
    </Page>
  );
}
function AssetDialog({ onClose }: { onClose: () => void }) {
  const run = useRun(); const [type, setType] = useState<"old" | "new">("new");
  const [name, setName] = useState(""); const [cat, setCat] = useState(""); const [value, setValue] = useState(""); const [date, setDate] = useState(today()); const [note, setNote] = useState("");
  const [supplier, setSupplier] = useState(""); const [party, setParty] = useState(""); const [wallet, setWallet] = useState(""); const [paid, setPaid] = useState("0");
  const old = type === "old"; const v = Number(value || 0); const p = Number(paid || 0);
  const problem = !name.trim() ? "Asset name is mandatory." : value === "" || v < 0 ? "Cost is mandatory." : old ? "" : paid === "" || p < 0 || p > v ? "Amount paid now must be between 0 and the cost." : p > 0 && !wallet ? "Choose the wallet the money is paid from." : p < v && !supplier && !party.trim() ? "Name the supplier or person who is owed the unpaid part." : "";
  const [err, setErr] = useState("");
  return (
    <Modal open onClose={onClose} title="Add asset" description="OLD = already owned before the system started: no cash moves. NEW = bought now: the wallet you choose falls." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button onClick={async () => { if (problem) { setErr(problem); return; } const r = await run("post_asset", { _name: name, _category: cat || null, _type: type, _value: v, _date: date, _note: note || null, _supplier: old ? null : supplier || null, _supplier_name: old ? null : party || null, _wallet: old ? null : wallet || null, _paid: old ? null : p }, "Asset saved"); if (r.ok) onClose(); }}>Save</Button></>}>
      <OldNew value={type} set={setType} oldText="OLD (existing)" newText="NEW (purchase)" />
      <Grid><F label="Asset name *"><TextIn value={name} set={setName} /></F><F label="Category"><TextIn value={cat} set={setCat} /></F><F label="Cost (BDT) *"><TextIn type="number" value={value} set={setValue} /></F><F label="Date"><TextIn type="date" value={date} set={setDate} /></F></Grid>
      <PaymentFields old={old} supplier={supplier} setSupplier={setSupplier} party={party} setParty={setParty} wallet={wallet} setWallet={setWallet} paid={paid} setPaid={setPaid} total={v} />
      <F label="Note"><TextIn value={note} set={setNote} /></F>
      {err && problem && <p className="text-sm text-destructive">{problem}</p>}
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
  const orders = useRows<Row>("order_summary", {}); const [transfer, setTransfer] = useState(false); const [correct, setCorrect] = useState(false); const [opening, setOpening] = useState<Row | "pick" | null>(null); const [sel, setSel] = useState("");
  const total = (bal.data ?? []).reduce((s, b) => s + Number(b.balance), 0);
  const held = (orders.data ?? []).filter((o) => o.status === "Delivered").reduce((s, o) => s + Number(o.cod_held), 0);
  const w = (id: string) => nameOf(bal.data?.map((b) => ({ id: b.wallet_id, name: b.name })) as Row[], id);
  const list = (tx.data ?? []).filter((t) => !sel || t.wallet_id === sel).slice(0, 300);
  const reversed = new Set((tx.data ?? []).filter((t) => t.reverses).map((t) => t.reverses));
  return (
    <Page title="Cash & Accounts" subtitle="One wallet ledger is the source of truth. Total cash is the sum of settled wallet balances. COD held by couriers is not cash until it is settled." actions={<><Button variant="outline" onClick={() => setTransfer(true)}><ArrowRightLeft className="size-4" /> Fund transfer</Button>{isAdmin && <Button variant="outline" onClick={() => setCorrect(true)}>Manual correction</Button>}{isAdmin && <Button onClick={() => setOpening("pick")}><Plus className="size-4" /> Add opening balance</Button>}</>}>
      <Stats><Stat label="Total settled cash" value={money(total)} /><Stat label="COD held by couriers" value={money(held)} hint="Awaiting settlement, not in cash" />
        {(bal.data ?? []).filter((b) => b.is_active).map((b) => <Stat key={b.wallet_id} label={b.name} value={money(b.balance)} hint={`in ${money(cashIn(b))} · out ${money(cashOut(b))}`} />)}</Stats>
      <Section title="Accounts" hint="Balance = opening + in − out. Total cash is the sum of these balances.">
        <DataTable rows={(bal.data ?? []).filter((b) => b.is_active || Number(b.balance) !== 0).map((b) => ({ ...b, id: b.wallet_id }))} loading={bal.isLoading} cols={[{ h: "Account", cell: (r) => <span className="font-medium">{r.name}</span> }, { h: "Opening", right: true, cell: (r) => money(r.opening_balance) }, { h: "In", right: true, cell: (r) => money(cashIn(r)) }, { h: "Out", right: true, cell: (r) => money(cashOut(r)) }, { h: "Corrections", right: true, cell: (r) => Number(r.corrections) ? money(r.corrections) : "—" }, { h: "Balance", right: true, cell: (r) => <b>{money(r.balance)}</b> },
          { h: "", cell: (r) => isAdmin ? <Button size="sm" variant="ghost" onClick={() => setOpening(r)}>Opening balance</Button> : null }]} />
      </Section>
      <Section title="Courier COD awaiting settlement" hint="Open the order to record the courier's settlement into a wallet.">
        <DataTable rows={(orders.data ?? []).filter((o) => Number(o.cod_held) > 0)} empty="No COD is being held." cols={[{ h: "Order", cell: (r) => r.order_no }, { h: "Customer", cell: (r) => r.customer_name }, { h: "COD held", right: true, cell: (r) => money(r.cod_held) }]} />
      </Section>
      <Section title="Wallet transaction history" actions={<NativeSelect value={sel} onChange={(e) => setSel(e.target.value)}><option value="">All wallets</option>{(bal.data ?? []).map((b) => <option key={b.wallet_id} value={b.wallet_id}>{b.name}</option>)}</NativeSelect>}>
        <DataTable rows={list} loading={tx.isLoading} cols={[{ h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.txn_date }, { h: "Wallet", cell: (r) => w(r.wallet_id) }, { h: "Type", cell: (r) => r.kind.replaceAll("_", " ") },
          { h: "In", right: true, cell: (r) => r.direction === "in" ? money(r.amount) : "" }, { h: "Out", right: true, cell: (r) => r.direction === "out" ? money(r.amount) : "" }, { h: "Note", cell: (r) => r.note ?? "" },
          { h: "", cell: (r) => isAdmin && r.kind !== "reversal" && !reversed.has(r.id) ? <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("delete_wallet_txn", { _id: r.id, _reason: w }, "Deleted and reversed"); }}><p className="text-sm text-muted-foreground">Deletes the record this entry belongs to (order payment, expense, transfer, commission payment, investment, payable or receivable payment, stock purchase or asset) and reverses every effect it had on stock, wallets, receivables, payables and commission. Other rows are reversed by a new entry.</p></ConfirmButton> : null }]} />
      </Section>
      {transfer && <TransferDialog onClose={() => setTransfer(false)} />}
      {opening && <OpeningDialog balances={bal.data ?? []} wallet={opening === "pick" ? "" : opening.wallet_id} onClose={() => setOpening(null)} />}
      {correct && <CorrectionDialog onClose={() => setCorrect(false)} />}
    </Page>
  );
}
const cashIn = (b: Row) => Number(b.money_in) + Number(b.transfers_in);
const cashOut = (b: Row) => Number(b.money_out) + Number(b.transfers_out);
/** The money an account already held when the system started. It is a starting balance, not income. */
function OpeningDialog({ balances, wallet, onClose }: { balances: Row[]; wallet: string; onClose: () => void }) {
  const save = useSaveRow("wallets"); const [w, setW] = useState(wallet); const cur = balances.find((b) => b.wallet_id === w); const [a, setA] = useState(wallet ? String(cur?.opening_balance ?? "") : "");
  const change = cur && a !== "" ? Number(a) - Number(cur.opening_balance) : 0;
  return (<Modal open onClose={onClose} title="Opening balance" description="The money this account already had when you started using the system. It is not income or profit." footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!w || a === "" || !(Number(a) >= 0)} onClick={async () => { if (await save(w, { opening_balance: Number(a) })) onClose(); }}>Save</Button></>}>
    <Grid><F label="Account"><WalletSelect value={w} set={(v) => { setW(v); const o = Number(balances.find((b) => b.wallet_id === v)?.opening_balance ?? 0); setA(o ? String(o) : ""); }} /></F><F label="Opening balance (BDT)"><TextIn type="number" value={a} set={setA} /></F></Grid>
    {cur && <p className="text-sm text-muted-foreground">Balance now {money(cur.balance)}, after saving <b className="text-foreground">{money(Number(cur.balance) + change)}</b>.{Number(cur.opening_balance) !== 0 && ` This replaces the opening balance of ${money(cur.opening_balance)}.`}</p>}</Modal>);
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
  const [recv, setRecv] = useState<Row | null>(null); const [rp, setRp] = useState<Row | null>(null); const [dlg, setDlg] = useState<"receivable" | "payable" | "supplier" | null>(null);
  const tr = (rec.data ?? []).reduce((s, r) => s + Number(r.remaining), 0); const live = (pay.data ?? []).filter((p) => !p.voided_at); const tp = live.reduce((s, p) => s + Number(p.remaining), 0);
  return (
    <Page title="Receivables & Payables" subtitle="Receivables: money others owe the business, from orders or lent out. Payables: money the business owes suppliers or people, including loans taken. Settle moves the cash, in full or in part.">
      <Stats><Stat label="Total receivables" value={money(tr)} /><Stat label="Total payables" value={money(tp)} /><Stat label="Loans to repay" value={money(live.filter((p) => p.kind === "loan").reduce((s, p) => s + Number(p.remaining), 0))} /></Stats>
      <Section title="Receivables" hint="An order delivered with an unpaid amount appears here by itself." actions={isAdmin ? <Button size="sm" onClick={() => setDlg("receivable")}><Plus className="size-4" /> Add receivable</Button> : undefined}>
        <DataTable rows={(rec.data ?? []).map((r) => ({ ...r, id: r.ref_id })).sort((a, b) => b.entry_date.localeCompare(a.entry_date))} loading={rec.isLoading} cols={[{ h: "Name", cell: (r) => <div><div className="font-medium">{r.customer_name}</div><div className="text-xs text-muted-foreground">{r.phone}</div></div> }, { h: "Date", cell: (r) => r.entry_date }, { h: "From", cell: (r) => r.source === "order" ? `Order ${r.reference}` : <><Pill tone={r.entry_type === "new" ? "success" : "info"}>{r.entry_type === "new" ? "NEW" : "OLD"}</Pill> <span className="font-mono text-xs">{r.reference}</span></> }, { h: "Reason", cell: (r) => r.note ?? "" }, { h: "Total due", right: true, cell: (r) => money(r.total_due) }, { h: "Received", right: true, cell: (r) => money(r.received) }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) },
          { h: "Status", cell: (r) => <Pill tone={r.status === "Paid" ? "success" : r.status === "Part-paid" ? "warning" : "danger"}>{r.status}</Pill> }, { h: "", cell: (r) => <div className="flex justify-end gap-1">{Number(r.remaining) > 0 && <Button size="sm" onClick={() => setRecv(r)}>Settle</Button>}{isAdmin && <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run(r.source === "order" ? "delete_order" : "delete_opening_receivable", r.source === "order" ? { _id: r.ref_id, _restock: true, _reason: w } : { _id: r.ref_id, _reason: w }, "Receivable deleted"); }}><p className="text-sm text-muted-foreground">{r.source === "order" ? "Deletes the order: its payments return to wallets, its stock returns to inventory and its commission is cancelled." : "Deletes this receivable. Money lent out returns to its wallet, and settlements already received are taken back out."}</p></ConfirmButton>}</div> }]} />
      </Section>
      <Section title="Payables" hint="Unpaid purchases and expenses appear here by themselves." actions={<Button size="sm" onClick={() => setDlg("payable")}><Plus className="size-4" /> Add liability</Button>}>
        <DataTable rows={pay.data ?? []} cols={[{ h: "Txn", cell: (r) => <span className="font-mono text-xs">{r.txn_no}</span> }, { h: "Date", cell: (r) => r.payable_date }, { h: "Person / supplier", cell: (r) => r.party_name }, { h: "Type", cell: (r) => r.kind }, { h: "Reason", cell: (r) => r.reason ?? "" }, { h: "Amount", right: true, cell: (r) => money(r.amount) }, { h: "Settled", right: true, cell: (r) => money(r.repaid) }, { h: "Remaining", right: true, cell: (r) => money(r.remaining) },
          { h: "Status", cell: (r) => <Pill tone={r.status === "Paid" ? "success" : r.status === "Part-paid" ? "warning" : r.status === "Void" ? "danger" : "danger"}>{r.status}</Pill> }, { h: "", cell: (r) => <div className="flex justify-end gap-1">{!r.voided_at && Number(r.remaining) > 0 && <Button size="sm" onClick={() => setRp(r)}>Settle</Button>}{isAdmin && !r.voided_at && <ConfirmButton label="Delete" reason variant="destructive" onConfirm={async (w) => { await run("void_payable", { _id: r.id, _reason: w }, "Payable deleted"); }}><p className="text-sm text-muted-foreground">Removes this payable. Loans also return their cash to the receiving wallet. Purchases and expenses are deleted from their own modules.</p></ConfirmButton>}</div> }]} />
      </Section>
      <Section title="Suppliers" actions={<Button size="sm" variant="outline" onClick={() => setDlg("supplier")}>Add supplier</Button>}>
        <DataTable rows={(sup.data ?? []).filter((s) => !s.voided_at)} cols={[{ h: "Supplier", cell: (r) => r.name }, { h: "Phone", cell: (r) => r.phone ?? "" }, { h: "Owed", right: true, cell: (r) => money(live.filter((p) => p.supplier_id === r.id).reduce((s, p) => s + Number(p.remaining), 0)) }, { h: "", cell: (r) => isAdmin ? <ConfirmButton label="Delete" variant="destructive" onConfirm={async () => { await run("delete_supplier", { _id: r.id }, "Supplier deleted"); }}><p className="text-sm text-muted-foreground">Refused while the supplier has payables or purchases. Delete those first.</p></ConfirmButton> : null }]} />
      </Section>
      {recv && <SettleDialog title={`Settle: ${recv.customer_name} pays`} hint="The wallet you choose goes up." max={Number(recv.remaining)} onClose={() => setRecv(null)} onSave={(w, a, d) => run("receive_payment", { _source: recv.source, _ref: recv.ref_id, _wallet: w, _amount: a, _date: d }, "Settled")} />}
      {rp && <SettleDialog title={`Settle: pay ${rp.party_name}`} hint="The wallet you choose goes down." max={Number(rp.remaining)} onClose={() => setRp(null)} onSave={(w, a, d) => run("repay_payable", { _payable: rp.id, _wallet: w, _amount: a, _date: d }, "Settled")} />}
      {(dlg === "receivable" || dlg === "payable") && <DueDialog kind={dlg} isAdmin={isAdmin} onClose={() => setDlg(null)} />}
      {dlg === "supplier" && <SupplierDialog onClose={() => setDlg(null)} />}
    </Page>
  );
}
function SettleDialog({ title, hint, max, onClose, onSave }: { title: string; hint?: string; max: number; onClose: () => void; onSave: (w: string, a: number, d: string) => Promise<{ ok: boolean }> }) {
  const [w, setW] = useState(""); const [a, setA] = useState(String(max)); const [d, setD] = useState(today());
  return (<Modal open onClose={onClose} title={title} description={`Full or partial, up to ${money(max)}. ${hint ?? ""}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!w || !(Number(a) > 0)} onClick={async () => { const r = await onSave(w, Number(a), d); if (r.ok) onClose(); }}>Save</Button></>}>
    <Grid cols={3}><F label="Wallet"><WalletSelect value={w} set={setW} /></F><F label="Amount"><TextIn type="number" value={a} set={setA} /></F><F label="Date"><TextIn type="date" value={d} set={setD} /></F></Grid></Modal>);
}
/** One dialog for receivables and liabilities, with the same fields for OLD (already owed, no cash) and NEW (cash moves today). */
function DueDialog({ kind, isAdmin, onClose }: { kind: "receivable" | "payable"; isAdmin: boolean; onClose: () => void }) {
  const run = useRun(); const recv = kind === "receivable"; const [type, setType] = useState<"old" | "new">(isAdmin ? "new" : "old"); const old = type === "old";
  const [name, setName] = useState(""); const [reason, setReason] = useState(""); const [amount, setAmount] = useState(""); const [w, setW] = useState(""); const [d, setD] = useState(today());
  const save = async () => {
    const why = reason.trim() || null; const a = Number(amount);
    const r = recv ? await run("add_receivable", { _type: type, _name: name.trim(), _reason: why, _amount: a, _date: d, _wallet: old ? null : w }, "Receivable saved")
      : old ? await run("add_payable", { _party: name.trim(), _supplier: null, _amount: a, _date: d, _reason: why }, "Liability saved")
      : await run("record_loan", { _party: name.trim(), _amount: a, _wallet: w, _date: d, _reason: why }, "Liability saved");
    if (r.ok) onClose();
  };
  return (<Modal open onClose={onClose} title={recv ? "Add receivable" : "Add liability"} description={recv ? "OLD = someone already owed you before today: no cash moves. NEW = you give money out now: the wallet goes down and they owe you." : "OLD = you already owed this before today: no cash moves. NEW = you take a loan or cash now: the wallet goes up and you owe it."} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!name.trim() || !(Number(amount) > 0) || !d || (!old && !w)} onClick={() => void save()}>Save</Button></>}>
    <OldNew value={type} set={(t) => { if (t === "old" || isAdmin) setType(t); }} oldText="OLD (already owed)" newText={recv ? "NEW (money given now)" : "NEW (money received now)"} />
    {!isAdmin && <p className="text-xs text-muted-foreground">Only an administrator can record NEW, because it moves cash.</p>}
    <Grid><F label={recv ? "Who owes the money *" : "Who is owed *"}><TextIn value={name} set={setName} /></F><F label="Reason"><TextIn value={reason} set={setReason} /></F><F label="Amount (BDT) *"><TextIn type="number" value={amount} set={setAmount} /></F><F label="Date *"><TextIn type="date" value={d} set={setD} /></F></Grid>
    <fieldset disabled={old} className={old ? "opacity-60" : ""}><F label={recv ? "Paid from wallet" : "Received into wallet"} hint={old ? "OLD never moves cash" : "Mandatory for NEW"}><WalletSelect value={old ? "" : w} set={setW} /></F></fieldset>
    <p className="text-xs text-muted-foreground">It starts as Unpaid. Use Settle when the money comes {recv ? "back" : "due"}, in full or in part.</p></Modal>);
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
