// Forms for the Shareholders page. Figures shown here are previews; the server recalculates before saving.
import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSave } from "@/lib/data";
import type { FinanceData, Shareholder, ValuationItem } from "@/lib/finance";
import { displayPercentages, issuancePreview, priceNeedsConfirmation, roundShares, transferProblem, TX_LABEL, type OwnershipRow, type ShareTx } from "@/lib/shares";
import { type ShareTxInput, recordShareTransactionFn, reverseShareTransactionFn, setupOpeningSharesFn } from "@/lib/shares.functions";
import type { Snapshot } from "@/lib/share-reports";
import { MANUAL_CATEGORIES, VALUATION_BASES, type Valuation } from "@/lib/valuation";
import { NativeSelect } from "./CrudPage";

export interface ShareCtx {
  finance: FinanceData;
  txs: ShareTx[];
  snapshots: Snapshot[];
  valuation: Valuation;
  totalShares: number;
  vps: number | null;
  own: OwnershipRow[];
  admin: boolean;
}

export const money2 = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : "৳" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const sharesFmt = (v: number) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 4 });
export const pctFmt = (v: number) => `${v.toFixed(2)}%`;
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={"grid gap-1 text-sm " + (wide ? "sm:col-span-2" : "")}>
      <span className="text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Confirm({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-start gap-2 rounded-md border border-border bg-secondary p-3 text-sm">
      <input type="checkbox" className="mt-0.5 accent-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

const textarea = "min-h-16 rounded-md border border-input bg-secondary p-2 text-sm";

function useRefresh() {
  const qc = useQueryClient();
  return (snapshotSaved: boolean, message: string) => {
    void qc.invalidateQueries({ queryKey: ["table"] });
    if (snapshotSaved) toast.success(message);
    else toast.warning(`${message} The valuation history entry could not be saved; use "Save snapshot" in Valuation History.`);
  };
}

/** One-time setup of the share structure. Nothing is issued until an administrator confirms. */
export function OpeningSetup({ ctx }: { ctx: ShareCtx }) {
  const holders = ctx.finance.shareholders;
  const [date, setDate] = useState(todayISO());
  const [values, setValues] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const refresh = useRefresh();
  const setup = useServerFn(setupOpeningSharesFn);
  const run = useMutation({
    mutationFn: (rows: { shareholder_id: string; shares: number }[]) => setup({ data: { tx_date: date, rows } }),
    onSuccess: (r) => refresh(r.snapshotSaved, "Opening share structure saved."),
    onError: (e) => toast.error(e.message),
  });
  const nums = holders.map((h) => Number(values[h.id] ?? "") || 0);
  const total = roundShares(nums.reduce((a, b) => a + b, 0));
  const pcts = displayPercentages(nums);
  const invalid = nums.some((n) => n < 0) || total <= 0;

  if (!ctx.admin) return <p className="text-sm text-muted-foreground">No shares have been issued yet. An administrator needs to set up the opening share structure.</p>;
  if (holders.length === 0) return <p className="text-sm text-muted-foreground">Add your shareholders in the Shareholders section first, then set their opening shares here.</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Enter how many shares each current shareholder owns today. Ownership percentages are worked out from these numbers. This can be done once; later changes are made through share transactions.</p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="p-3 font-medium">Shareholder</th><th className="p-3 font-medium">Opening shares</th><th className="p-3 font-medium">Ownership</th></tr></thead>
          <tbody>
            {holders.map((h, i) => (
              <tr key={h.id} className="border-b border-border/60 last:border-0">
                <td className="p-3">{h.name}</td>
                <td className="p-3"><Input type="number" min="0" step="any" className="w-40" aria-label={`Opening shares for ${h.name}`} value={values[h.id] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [h.id]: e.target.value }))} /></td>
                <td className="p-3">{total > 0 ? pctFmt(pcts[i] ?? 0) : "—"}</td>
              </tr>
            ))}
            <tr className="font-medium"><td className="p-3">Total</td><td className="p-3">{sharesFmt(total)}</td><td className="p-3">{total > 0 ? "100.00%" : "—"}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 sm:max-w-xs"><Field label="Effective date"><Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
      <Confirm checked={confirmed} onChange={setConfirmed}>I confirm these opening shares are correct. They become permanent share records.</Confirm>
      <Button disabled={invalid || !confirmed || run.isPending} onClick={() => run.mutate(holders.map((h, i) => ({ shareholder_id: h.id, shares: nums[i] ?? 0 })))}>
        {run.isPending ? "Saving…" : "Save opening share structure"}
      </Button>
    </div>
  );
}

const INVESTMENT_TYPES = ["Cash", "Bank transfer", "Mobile banking", "Other"];

/** Scenario A (new shares, money to the business) or scenario B (transfer, money to the seller). */
export function InvestorDialog({ ctx, requestId, onClose }: { ctx: ShareCtx; requestId: string; onClose: () => void }) {
  const holders = ctx.finance.shareholders;
  const [type, setType] = useState<"issuance" | "transfer">("issuance");
  const [who, setWho] = useState("new");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState("");
  const [price, setPrice] = useState(ctx.vps !== null && ctx.vps > 0 ? String(Math.round(ctx.vps * 100) / 100) : "");
  const [wallet, setWallet] = useState(ctx.finance.wallets[0]?.name ?? "");
  const [invType, setInvType] = useState(INVESTMENT_TYPES[0] ?? "");
  const [from, setFrom] = useState("");
  const [shares, setShares] = useState("");
  const [agreed, setAgreed] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [confirmPrice, setConfirmPrice] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const refresh = useRefresh();
  const record = useServerFn(recordShareTransactionFn);
  const run = useMutation({
    mutationFn: (data: ShareTxInput) => record({ data }),
    onSuccess: (r) => {
      refresh(r.snapshotSaved, type === "issuance" ? "New shares issued." : "Share transfer recorded.");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  const balanceOf = (id: string) => ctx.own.find((o) => o.id === id)?.shares ?? 0;
  const amt = Number(amount);
  const prc = Number(price);
  const preview = type === "issuance" ? issuancePreview({ amount: amt, price: prc, totalShares: ctx.totalShares, preMoney: ctx.valuation.net }) : null;
  const needsPrice = type === "issuance" && preview !== null && priceNeedsConfirmation(prc, ctx.vps);
  const qty = Number(shares);
  const problem = type === "transfer" && from ? transferProblem(balanceOf(from), qty, who === from) : null;
  const buyerName = who === "new" ? name.trim() || "New investor" : (holders.find((h) => h.id === who)?.name ?? "");

  // Ownership after the transaction, for the preview table only.
  const afterRows = [...ctx.own.map((o) => ({ id: o.id, name: o.name, before: o.shares, after: o.shares })), ...(who === "new" ? [{ id: "new", name: buyerName, before: 0, after: 0 }] : [])];
  const delta = type === "issuance" ? (preview?.newShares ?? 0) : problem === null && from && qty > 0 ? roundShares(qty) : 0;
  for (const r of afterRows) {
    if (r.id === who) r.after = roundShares(r.after + delta);
    if (type === "transfer" && r.id === from) r.after = roundShares(r.after - delta);
  }
  const afterPct = displayPercentages(afterRows.map((r) => r.after));

  const buyerOk = who === "new" ? name.trim().length > 0 : true;
  const ready = buyerOk && date && confirmed && (type === "issuance" ? preview !== null && wallet !== "" && (!needsPrice || confirmPrice) : Boolean(from) && qty > 0 && problem === null && (agreed === "" || Number(agreed) >= 0));

  const submit = () => {
    const opt = (key: string, v: string) => (v.trim() ? { [key]: v.trim() } : {});
    run.mutate({
      tx_type: type,
      tx_date: date,
      request_id: requestId,
      ...(who === "new" ? { new_name: name.trim(), ...opt("new_phone", phone), ...opt("new_email", email) } : { to_shareholder_id: who }),
      ...(type === "issuance"
        ? { amount: amt, price_per_share: prc, wallet, investment_type: invType, confirm_price_difference: confirmPrice }
        : { from_shareholder_id: from, shares: qty, ...(agreed !== "" ? { price_per_share: Number(agreed) } : {}) }),
      ...opt("reference", reference),
      ...opt("note", note),
    });
  };

  const noShares = ctx.totalShares <= 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Add new investor</DialogTitle>
          <DialogDescription>Choose where the investor's money goes. The two types are recorded differently and cannot be changed afterwards.</DialogDescription>
        </DialogHeader>
        {noShares ? (
          <p className="text-sm text-muted-foreground">Set up the opening share structure in the Share Valuation section before adding an investor.</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Transaction type">
              {(["issuance", "transfer"] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => { setType(t); setConfirmed(false); setConfirmPrice(false); }}
                  className={"rounded-lg border p-3 text-left text-sm " + (type === t ? "border-primary bg-primary/10" : "border-border bg-secondary")}>
                  <span className="block font-medium">{t === "issuance" ? "New shares issued" : "Transfer of existing shares"}</span>
                  <span className="text-muted-foreground">{t === "issuance" ? "Money enters the business. Total shares rise and existing shareholders are diluted." : "Money goes to the selling shareholder. Business cash and total shares do not change."}</span>
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={type === "issuance" ? "Investor" : "Buyer"}>
                <NativeSelect value={who} onChange={(e) => setWho(e.target.value)}>
                  <option value="new">New investor…</option>
                  {holders.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Date"><Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              {who === "new" && <>
                <Field label="Investor name *"><Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></Field>
                <Field label="Phone"><Input value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} /></Field>
                <Field label="Email" wide><Input type="email" value={email} maxLength={160} onChange={(e) => setEmail(e.target.value)} /></Field>
              </>}
              {type === "issuance" ? <>
                <Field label="Investment amount (BDT) *"><Input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
                <Field label="Issue price per share (BDT) *"><Input type="number" min="0" step="any" value={price} onChange={(e) => { setPrice(e.target.value); setConfirmPrice(false); }} /></Field>
                <Field label="Wallet that received the money *">
                  <NativeSelect value={wallet} onChange={(e) => setWallet(e.target.value)}>
                    <option value="">—</option>
                    {ctx.finance.wallets.map((w) => <option key={w.id}>{w.name}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Investment type">
                  <NativeSelect value={invType} onChange={(e) => setInvType(e.target.value)}>{INVESTMENT_TYPES.map((t) => <option key={t}>{t}</option>)}</NativeSelect>
                </Field>
              </> : <>
                <Field label="Seller *">
                  <NativeSelect value={from} onChange={(e) => setFrom(e.target.value)}>
                    <option value="">—</option>
                    {ctx.own.filter((o) => o.shares > 0).map((o) => <option key={o.id} value={o.id}>{o.name} ({sharesFmt(o.shares)} shares)</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Shares to transfer *"><Input type="number" min="0" step="any" value={shares} onChange={(e) => setShares(e.target.value)} /></Field>
                <Field label="Agreed price per share (BDT)" wide><Input type="number" min="0" step="any" value={agreed} onChange={(e) => setAgreed(e.target.value)} /></Field>
              </>}
              <Field label="Supporting reference"><Input value={reference} maxLength={200} onChange={(e) => setReference(e.target.value)} /></Field>
              <Field label="Notes"><Input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>

            {problem && <p className="text-sm text-destructive">{problem}</p>}

            <div className="rounded-lg border border-border bg-secondary p-3 text-sm">
              <h3 className="mb-2 font-medium">Preview</h3>
              {type === "issuance" ? (
                preview ? (
                  <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                    <Row k="Valuation before the investment" v={money2(ctx.valuation.net)} />
                    <Row k="Current value per share" v={money2(ctx.vps)} />
                    <Row k="New shares issued" v={sharesFmt(preview.newShares)} />
                    <Row k="New total issued shares" v={sharesFmt(preview.newTotal)} />
                    <Row k="Money received by the business" v={money2(amt)} />
                    <Row k="Valuation after the investment" v={money2(preview.postMoney)} />
                    <Row k="Value per share afterwards" v={money2(preview.postVps)} />
                    <Row k={`${buyerName} ownership after the investment`} v={pctFmt(preview.investorPct)} />
                  </dl>
                ) : <p className="text-muted-foreground">Enter the investment amount and issue price to see the result.</p>
              ) : (
                <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  <Row k="Total issued shares (unchanged)" v={sharesFmt(ctx.totalShares)} />
                  <Row k="Money entering the business" v={money2(0)} />
                  <Row k="Paid by the buyer to the seller" v={agreed !== "" && qty > 0 ? money2(qty * Number(agreed)) : "—"} />
                  <Row k="Business valuation (unchanged)" v={money2(ctx.valuation.net)} />
                </dl>
              )}
              {delta > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="py-1 pr-3 font-medium">Shareholder</th><th className="py-1 pr-3 font-medium">Shares before</th><th className="py-1 pr-3 font-medium">Shares after</th><th className="py-1 font-medium">Ownership after</th></tr></thead>
                    <tbody>{afterRows.map((r, i) => <tr key={r.id} className="border-t border-border/60"><td className="py-1 pr-3">{r.name}</td><td className="py-1 pr-3">{sharesFmt(r.before)}</td><td className="py-1 pr-3">{sharesFmt(r.after)}</td><td className="py-1">{pctFmt(afterPct[i] ?? 0)}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </div>

            {needsPrice && preview && (
              <Confirm checked={confirmPrice} onChange={setConfirmPrice}>
                The issue price of {money2(prc)} is {preview.priceDifference !== null && preview.priceDifference > 0 ? "above" : "below"} the current value per share of {money2(ctx.vps)} (difference {money2(Math.abs(preview.priceDifference ?? 0))}). I confirm this agreed price.
              </Confirm>
            )}
            <Confirm checked={confirmed} onChange={setConfirmed}>
              {type === "issuance"
                ? "I confirm this money was received by the business and new shares should be issued."
                : "I confirm this is a sale between shareholders: the payment goes to the seller, not to the business."}
            </Confirm>
          </div>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          {!noShares && <Button disabled={!ready || run.isPending} onClick={submit}>{run.isPending ? "Saving…" : type === "issuance" ? "Issue new shares" : "Record transfer"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>;
}

/** Corrections are reversal records; the original row is kept. */
export function ReverseDialog({ tx, onClose }: { tx: ShareTx; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const refresh = useRefresh();
  const reverse = useServerFn(reverseShareTransactionFn);
  const run = useMutation({
    mutationFn: () => reverse({ data: { id: tx.id, reason: reason.trim() } }),
    onSuccess: (r) => { refresh(r.snapshotSaved, "Transaction reversed."); onClose(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reverse this transaction?</DialogTitle>
          <DialogDescription>{TX_LABEL[tx.tx_type] ?? tx.tx_type} of {sharesFmt(Number(tx.shares))} shares on {tx.tx_date}. The original record stays in the history and a reversal record is added{tx.tx_type === "issuance" ? "; the money is recorded as leaving the same wallet" : ""}.</DialogDescription>
        </DialogHeader>
        <Field label="Reason for the reversal *"><textarea className={textarea} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={reason.trim().length < 3 || run.isPending} onClick={() => run.mutate()}>{run.isPending ? "Reversing…" : "Reverse transaction"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ValuationItemDialog({ item, onClose }: { item: Partial<ValuationItem>; onClose: () => void }) {
  const save = useSave("valuation_items");
  const [kind, setKind] = useState<"asset" | "liability">(item.kind === "liability" ? "liability" : "asset");
  const [category, setCategory] = useState(item.category ?? MANUAL_CATEGORIES.asset[0] ?? "");
  const [description, setDescription] = useState(item.description ?? "");
  const [amount, setAmount] = useState(item.amount === undefined ? "" : String(item.amount));
  const [date, setDate] = useState(item.effective_date ?? todayISO());
  const [basis, setBasis] = useState(item.valuation_basis ?? VALUATION_BASES[0] ?? "Book value");
  const [reference, setReference] = useState(item.reference ?? "");
  const [note, setNote] = useState(item.note ?? "");
  const cats = MANUAL_CATEGORIES[kind];
  const submit = async () => {
    const value = Number(amount);
    if (!description.trim() || amount === "" || Number.isNaN(value)) { toast.error("Enter a description and an amount."); return; }
    try {
      await save.mutateAsync({ id: item.id, values: { kind, category: cats.includes(category) ? category : cats[0], description: description.trim(), amount: value, effective_date: date, valuation_basis: basis, reference: reference.trim() || null, note: note.trim() || null } });
      toast.success("Saved. The valuation has been recalculated.");
      onClose();
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item.id ? "Edit" : "Add"} asset or liability</DialogTitle>
          <DialogDescription>Only for items not already tracked elsewhere. Cash, stock, accessories, asset purchases and dues are counted automatically.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <NativeSelect value={kind} onChange={(e) => { const k = e.target.value === "liability" ? "liability" : "asset"; setKind(k); setCategory(MANUAL_CATEGORIES[k][0] ?? ""); }}>
              <option value="asset">Asset</option><option value="liability">Liability</option>
            </NativeSelect>
          </Field>
          <Field label="Category"><NativeSelect value={category} onChange={(e) => setCategory(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</NativeSelect></Field>
          <Field label="Description *" wide><Input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} /></Field>
          <Field label="Amount (BDT) *"><Input type="number" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Effective date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Valuation basis"><NativeSelect value={basis} onChange={(e) => setBasis(e.target.value)}>{VALUATION_BASES.map((b) => <option key={b}>{b}</option>)}</NativeSelect></Field>
          <Field label="Supporting reference"><Input value={reference} maxLength={200} onChange={(e) => setReference(e.target.value)} /></Field>
          <Field label="Notes" wide><textarea className={textarea} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={save.isPending} onClick={submit}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ShareholderDialog({ holder, onClose }: { holder: Partial<Shareholder>; onClose: () => void }) {
  const save = useSave("shareholders");
  const [name, setName] = useState(holder.name ?? "");
  const [phone, setPhone] = useState(holder.phone ?? "");
  const [email, setEmail] = useState(holder.email ?? "");
  const [joined, setJoined] = useState(holder.joined_on ?? "");
  const [initial, setInitial] = useState(String(holder.initial_investment ?? 0));
  const [active, setActive] = useState(holder.active ?? true);
  const submit = async () => {
    const value = Number(initial || 0);
    if (!name.trim()) { toast.error("Name is required"); return; }
    if (Number.isNaN(value) || value < 0) { toast.error("Initial investment must be zero or more."); return; }
    try {
      await save.mutateAsync({ id: holder.id, values: { name: name.trim(), phone: phone.trim() || null, email: email.trim() || null, joined_on: joined || null, initial_investment: value, active, ...(holder.id ? {} : { share_pct: 0 }) } });
      toast.success("Saved");
      onClose();
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{holder.id ? "Edit" : "Add"} shareholder</DialogTitle>
          <DialogDescription>Shares and ownership are not typed in here; they come from share transactions.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name *"><Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Phone"><Input value={phone} maxLength={40} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="Email"><Input type="email" value={email} maxLength={160} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Joining date"><Input type="date" value={joined} onChange={(e) => setJoined(e.target.value)} /></Field>
          <Field label="Initial investment (BDT)"><Input type="number" min="0" step="any" value={initial} onChange={(e) => setInitial(e.target.value)} /></Field>
          <Field label="Status"><NativeSelect value={active ? "Active" : "Inactive"} onChange={(e) => setActive(e.target.value === "Active")}><option>Active</option><option>Inactive</option></NativeSelect></Field>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={save.isPending} onClick={submit}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
