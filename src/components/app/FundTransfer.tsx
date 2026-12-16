import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { fmt } from "@/lib/finance";
import { useWalletAccounts } from "@/lib/wallets";
import { useAuthRole } from "./formula-role";

const today = () => new Date().toISOString().slice(0, 10);
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

type Bal = { code: string; net_debit: number };
type Transfer = {
  id: string;
  transfer_date: string;
  from_code: string;
  to_code: string;
  amount: number;
  note: string | null;
  reversed: boolean;
};

/** Settled money by wallet, taken from the ledger. Courier COD held is shown apart and is not counted as cash. */
export function useLedgerWalletBalances() {
  return useQuery({
    queryKey: ["table", "__wallet_ledger_balances"],
    queryFn: async () => {
      const r = await supabase
        .from("ledger_account_balances" as never)
        .select("code, net_debit" as never);
      if (r.error) throw new Error(r.error.message);
      return new Map(
        ((r.data ?? []) as unknown as Bal[]).map((b) => [b.code, Number(b.net_debit)]),
      );
    },
  });
}

/** Wallet balances from the ledger, the total of settled cash, and the transfer form. */
export function CashAccountsPanel() {
  const qc = useQueryClient();
  const { isAdmin } = useAuthRole();
  const wallets = useWalletAccounts();
  const balances = useLedgerWalletBalances();
  const transfers = useQuery({
    queryKey: ["table", "__fund_transfers"],
    queryFn: async () => {
      const r = await supabase
        .from("fund_transfers" as never)
        .select("id, transfer_date, from_code, to_code, amount, note, reversed" as never)
        .order("transfer_date" as never, { ascending: false });
      if (r.error) throw new Error(r.error.message);
      return (r.data ?? []) as unknown as Transfer[];
    },
  });
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["table"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const list = wallets.data ?? [];
  const bal = (code: string) => balances.data?.get(code) ?? 0;
  const total = list.reduce((s, w) => s + bal(w.code), 0);
  const nameOf = (code: string) => list.find((w) => w.code === code)?.name ?? code;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = Number(amount);
    if (!from || !to)
      return void toast.error("Choose the wallet to take money from and the wallet to add it to.");
    if (from === to) return void toast.error("Choose two different wallets.");
    if (!(a > 0)) return void toast.error("Enter an amount of more than zero.");
    if (a > bal(from) + 0.004)
      return void toast.error(`Only ${fmt(bal(from))} is available in ${nameOf(from)}.`);
    setBusy(true);
    const { error } = await supabase.rpc("record_fund_transfer", {
      _from: from,
      _to: to,
      _amount: a,
      _date: date,
      _note: note.trim() || null,
    });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success("Transfer recorded. It is not income or an expense.");
    setAmount("");
    setNote("");
    refresh();
  }

  async function reverse(t: Transfer) {
    const reason = window.prompt("Why is this transfer being reversed? (required)");
    if (!reason?.trim()) return;
    const { error } = await supabase.rpc("reverse_fund_transfer", {
      _id: t.id,
      _reason: reason.trim(),
    });
    if (error) toast.error(error.message);
    else {
      toast.success("Transfer reversed.");
      refresh();
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-lg border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <h2 className="text-base font-semibold">Wallet balances</h2>
          <span className="text-sm text-muted-foreground">
            Total cash (settled): <strong className="text-foreground">{fmt(total)}</strong>
          </span>
          <span className="text-xs text-muted-foreground">
            Courier COD held, not counted as cash: {fmt(bal("1050"))}
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {list.map((w) => (
            <div key={w.code} className="rounded-md border p-3">
              <div className="text-xs text-muted-foreground">{w.name}</div>
              <div className="text-lg font-semibold">{fmt(bal(w.code))}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-base font-semibold">Fund transfer</h2>
        <form onSubmit={submit} className="grid gap-3 md:grid-cols-6 items-end">
          <label className="grid gap-1 text-sm">
            <span className="text-muted-foreground">From wallet</span>
            <select className={selectClass} value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Choose…</option>
              {list.map((w) => (
                <option key={w.code} value={w.code}>
                  {w.name} ({fmt(bal(w.code))})
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-muted-foreground">To wallet</span>
            <select className={selectClass} value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose…</option>
              {list
                .filter((w) => w.code !== from)
                .map((w) => (
                  <option key={w.code} value={w.code}>
                    {w.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-muted-foreground">Amount (BDT)</span>
            <Input
              type="number"
              min={0}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-muted-foreground">Date</span>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-muted-foreground">Note (optional)</span>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Transfer"}
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">
          Moves money between your own wallets: one amount out, the same amount in. Total cash does
          not change, and it never counts as income or an expense.
        </p>
        {transfers.data?.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1">Date</th>
                <th>From</th>
                <th>To</th>
                <th>Note</th>
                <th className="text-right">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {transfers.data.map((t) => (
                <tr
                  key={t.id}
                  className={"border-t " + (t.reversed ? "text-muted-foreground line-through" : "")}
                >
                  <td className="py-1">{t.transfer_date}</td>
                  <td>{nameOf(t.from_code)}</td>
                  <td>{nameOf(t.to_code)}</td>
                  <td>{t.note ?? ""}</td>
                  <td className="text-right">{fmt(Number(t.amount))}</td>
                  <td className="text-right">
                    {isAdmin && !t.reversed ? (
                      <Button size="sm" variant="ghost" onClick={() => void reverse(t)}>
                        Reverse
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>
    </div>
  );
}
