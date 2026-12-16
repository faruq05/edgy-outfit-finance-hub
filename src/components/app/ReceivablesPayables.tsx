import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { fmt } from "@/lib/finance";
import { useWalletAccounts } from "@/lib/wallets";

type Bal = { code: string; net_debit: number };
type Due = { order_id: string; order_no: string; due: number; status: string };

const today = () => new Date().toISOString().slice(0, 10);
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

/** Receivables and payables from the ledger. Settling one never creates income or expense. */
export function ReceivablesPayablesSummary() {
  const qc = useQueryClient();
  const bal = useQuery({
    queryKey: ["table", "__rp_balances"],
    queryFn: async () => {
      const r = await supabase.rpc(
        "ledger_balances_between" as never,
        { _from: "1900-01-01", _to: "2999-12-31" } as never,
      );
      if (r.error) throw new Error(r.error.message);
      return (r.data ?? []) as unknown as Bal[];
    },
  });
  const orders = useQuery({
    queryKey: ["table", "__rp_orders"],
    queryFn: async () => {
      const r = await supabase
        .from("sales_order_totals" as never)
        .select("order_id, order_no, due, status" as never);
      if (r.error) throw new Error(r.error.message);
      return ((r.data ?? []) as unknown as Due[]).filter(
        (d) => d.status === "Delivered" && Number(d.due) > 0.004,
      );
    },
  });
  const [paying, setPaying] = useState<{ code: string; label: string; owed: number } | null>(null);
  const net = (code: string) =>
    Number((bal.data ?? []).find((b) => b.code === code)?.net_debit ?? 0);
  const receivable = net("1100");
  const payables = [
    {
      code: "2000",
      label: "Supplier payable (credit purchases)",
      owed: -net("2000"),
      payable: true,
    },
    {
      code: "2010",
      label: "Asset payable (credit asset purchases)",
      owed: -net("2010"),
      payable: true,
    },
    {
      code: "2050",
      label: "Expenses payable (unpaid expenses, heat press)",
      owed: -net("2050"),
      payable: true,
    },
    {
      code: "2200",
      label: "Commission payable (pay in Commission)",
      owed: -net("2200") - net("2210"),
      payable: false,
    },
    {
      code: "2100",
      label: "Loans payable (see manual records below)",
      owed: -net("2100"),
      payable: false,
    },
    {
      code: "2300",
      label: "Customer advances held (orders paid before delivery)",
      owed: -net("2300"),
      payable: false,
    },
  ];
  const totalPayable = payables.reduce((s, p) => s + p.owed, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-base font-semibold">Receivables (customers owe you)</h2>
        <p className="text-2xl font-semibold">{fmt(receivable)}</p>
        <p className="text-xs text-muted-foreground">
          Created automatically when an order is Delivered and not fully paid. Advance payments
          reduce the amount due. Record a later payment on the order; it reduces the receivable and
          adds to cash, never to sales.
        </p>
        {orders.data?.length ? (
          <table className="w-full text-sm">
            <tbody>
              {orders.data.map((o) => (
                <tr key={o.order_id} className="border-t">
                  <td className="py-1">{o.order_no}</td>
                  <td className="text-right">{fmt(Number(o.due))}</td>
                  <td className="text-right">
                    <Link to="/orders" className="text-primary underline text-xs">
                      Open orders
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">No delivered orders with money still due.</p>
        )}
      </section>
      <section className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-base font-semibold">Payables (you owe)</h2>
        <p className="text-2xl font-semibold">{fmt(totalPayable)}</p>
        <p className="text-xs text-muted-foreground">
          Created automatically by credit purchases and unpaid expenses. Paying one lowers the
          amount owed and the wallet; it is not an expense.
        </p>
        <table className="w-full text-sm">
          <tbody>
            {payables.map((p) => (
              <tr key={p.code} className="border-t">
                <td className="py-1">{p.label}</td>
                <td className="text-right">{fmt(p.owed)}</td>
                <td className="text-right">
                  {p.payable && p.owed > 0.004 ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setPaying({ code: p.code, label: p.label, owed: p.owed })}
                    >
                      Pay
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {paying ? (
        <PayDialog
          target={paying}
          onClose={() => setPaying(null)}
          onSaved={() => {
            setPaying(null);
            void qc.invalidateQueries({ queryKey: ["table"] });
            void qc.invalidateQueries({ queryKey: ["dashboard"] });
          }}
        />
      ) : null}
    </div>
  );
}

function PayDialog({
  target,
  onClose,
  onSaved,
}: {
  target: { code: string; label: string; owed: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const wallets = useWalletAccounts();
  const [amount, setAmount] = useState(String(target.owed));
  const [account, setAccount] = useState("");
  const [date, setDate] = useState(today());
  const [party, setParty] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = Number(amount);
    if (!(a > 0)) return void toast.error("Enter an amount of more than zero.");
    if (a > target.owed + 0.004) return void toast.error(`Only ${fmt(target.owed)} is owed.`);
    if (!account) return void toast.error("Choose the wallet you are paying from.");
    setBusy(true);
    const { error } = await supabase.rpc("settle_payable", {
      _payable: target.code,
      _amount: a,
      _paid_on: date,
      _account: account,
      _party: party || null,
      _note: null,
    });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success("Payment recorded.");
    onSaved();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pay: {target.label}</DialogTitle>
          <DialogDescription>
            Owed now: {fmt(target.owed)}. The payment is taken from the wallet you choose.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 text-sm">
          <label className="grid gap-1">
            <span className="text-muted-foreground">Amount (BDT)</span>
            <Input
              type="number"
              min={0}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Pay from wallet</span>
            <select
              className={selectClass}
              value={account}
              onChange={(e) => setAccount(e.target.value)}
            >
              <option value="">Choose…</option>
              {(wallets.data ?? []).map((w) => (
                <option key={w.code} value={w.code}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Date</span>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Paid to / reference (optional)</span>
            <Input value={party} onChange={(e) => setParty(e.target.value)} />
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Record payment"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
