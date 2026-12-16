import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuthRole } from "./formula-role";
import {
  commissionableProfit,
  commissionableSales,
  effectiveSettings,
} from "@/lib/v2/formula-registry";

// Newer tables and functions than the generated types file: read and called through this narrow wrapper.
type Res = { data: unknown; error: { message: string } | null };
type Loose = {
  from: (t: string) => {
    select: (c: string) => PromiseLike<Res>;
    insert: (r: object) => PromiseLike<Res>;
    update: (r: object) => { eq: (c: string, v: string) => PromiseLike<Res> };
  };
  rpc: (n: string, a: object) => PromiseLike<Res>;
};
const db = supabase as unknown as Loose;

async function readAll<T>(table: string): Promise<T[]> {
  const r = await db.from(table).select("*");
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as T[];
}

async function rpcAll<T>(name: string, args: object): Promise<T[]> {
  const r = await db.rpc(name, args);
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as T[];
}

const today = () => new Date().toISOString().slice(0, 10);
const money = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
const yearStart = () => `${new Date().getFullYear()}-01-01`;

type Bal = { code: string; name: string; account_type: string; net_debit: number };

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Fig({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold">{money(value)}</div>
    </div>
  );
}

/** Balances as of today from the ledger. Used for payables and the dashboard. */
function useLedgerBalances() {
  return useQuery({
    queryKey: ["ledger-report", "asof-today"],
    queryFn: () => rpcAll<Bal>("ledger_balances_between", { _from: "1900-01-01", _to: today() }),
  });
}

function ledgerSum(rows: Bal[], codes: string[]) {
  return rows.filter((r) => codes.includes(r.code)).reduce((s, r) => s + Number(r.net_debit), 0);
}

/** Payables: supplier, asset, loan and commission balances from the ledger, plus payable dues still open. */
export function PayablesBlock() {
  const bal = useLedgerBalances();
  const dues = useQuery({
    queryKey: ["table", "__open_payable_dues"],
    queryFn: async () =>
      (
        await readAll<{
          person: string;
          due_type: string;
          amount: number;
          settled: number;
          reason: string | null;
        }>("dues")
      ).filter((d) => d.due_type === "Payable" && Number(d.amount) - Number(d.settled) > 0.004),
  });
  const rows = bal.data ?? [];
  const lines = [
    { label: "Supplier payable (2000)", value: -ledgerSum(rows, ["2000"]) },
    { label: "Asset payable (2010)", value: -ledgerSum(rows, ["2010"]) },
    { label: "Loans payable (2100)", value: -ledgerSum(rows, ["2100"]) },
    { label: "External commission payable (2200)", value: -ledgerSum(rows, ["2200"]) },
    { label: "Owner commission payable (2210)", value: -ledgerSum(rows, ["2210"]) },
    { label: "Expenses payable (2050)", value: -ledgerSum(rows, ["2050"]) },
  ];
  const duesTotal = (dues.data ?? []).reduce((s, d) => s + Number(d.amount) - Number(d.settled), 0);
  return (
    <Block title="Payables (as of today)">
      {bal.error ? (
        <p className="text-sm text-destructive">{(bal.error as Error).message}</p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-3">
        {lines.map((l) => (
          <Fig key={l.label} label={l.label} value={l.value} />
        ))}
      </div>
      <p className="text-sm font-medium pt-2">Open payable dues (from the Dues section)</p>
      {(dues.data ?? []).length ? (
        <table className="w-full text-sm">
          <tbody>
            {(dues.data ?? []).map((d, i) => (
              <tr key={i} className="border-t">
                <td className="py-1">
                  {d.person}
                  {d.reason ? ` · ${d.reason}` : ""}
                </td>
                <td className="text-right">{money(Number(d.amount) - Number(d.settled))}</td>
              </tr>
            ))}
            <tr className="border-t font-semibold">
              <td className="py-1">Total open dues</td>
              <td className="text-right">{money(duesTotal)}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">No open payable dues.</p>
      )}
    </Block>
  );
}

/** Headline figures for the dashboard, from the ledger for the year to date. */
export function DashboardFigures() {
  const bal = useLedgerBalances();
  const period = useQuery({
    queryKey: ["ledger-report", "ytd", yearStart(), today()],
    queryFn: () => rpcAll<Bal>("ledger_balances_between", { _from: yearStart(), _to: today() }),
  });
  if (bal.isError)
    return <p className="text-sm text-destructive">{(bal.error as Error).message}</p>;
  const a = bal.data ?? [];
  const p = period.data ?? [];
  // Sales discount (4900) is a debit contra-revenue, so it reduces sales.
  const sales = -ledgerSum(p, ["4000", "4010", "4020"]) - ledgerSum(p, ["4900"]);
  const expenses = ledgerSum(p, ["5000", "5010", "5100", "5110", "5200", "5300", "5400", "5500"]);
  const cash = ledgerSum(a, ["1000", "1010", "1020", "1030", "1040"]);
  return (
    <Block title="Dashboard from the ledger">
      <div className="grid gap-3 md:grid-cols-4">
        <Fig label="Cash and bank (today)" value={cash} />
        <Fig label="Courier COD held (not available cash)" value={ledgerSum(a, ["1050"])} />
        <Fig label="Customers owe (1100)" value={ledgerSum(a, ["1100"])} />
        <Fig label="Product stock (1200)" value={ledgerSum(a, ["1200"])} />
        <Fig label="Net profit this year" value={sales - expenses} />
        <Fig label="Sales this year (net)" value={sales} />
        <Fig label="Expenses this year" value={expenses} />
        <Fig label="Supplier payable (2000)" value={-ledgerSum(a, ["2000"])} />
        <Fig label="Commission payable (2200 + 2210)" value={-ledgerSum(a, ["2200", "2210"])} />
      </div>
    </Block>
  );
}

/** Shareholder money in and out, posted to the ledger. */
export function ShareholderLedgerPanel() {
  const { isAdmin } = useAuthRole();
  const qc = useQueryClient();
  const holders = useQuery({
    queryKey: ["table", "shareholders"],
    queryFn: () => readAll<{ name: string; share_pct: number }>("shareholders"),
  });
  const [name, setName] = useState("");
  const [type, setType] = useState("investment");
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("1000");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await db.rpc("shareholder_record", {
      _name: name,
      _type: type,
      _date: date,
      _amount: Number(amount),
      _account: account,
      _note: note || null,
    });
    setBusy(false);
    if (r.error) toast.error(`Shareholder money: ${r.error.message}`);
    else {
      toast.success("Recorded in the ledger.");
      setAmount("");
      setNote("");
      qc.invalidateQueries({ queryKey: ["table"] });
    }
  }

  if (!isAdmin)
    return (
      <Block title="Shareholder money">
        <p className="text-sm text-muted-foreground">
          Only an administrator can record shareholder money.
        </p>
      </Block>
    );
  return (
    <Block title="Record shareholder money (posts to the ledger)">
      <form onSubmit={submit} className="grid gap-3 md:grid-cols-7 items-center">
        <select
          className={selectClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        >
          <option value="">Shareholder…</option>
          {(holders.data ?? []).map((h) => (
            <option key={h.name} value={h.name}>
              {h.name}
            </option>
          ))}
        </select>
        <select className={selectClass} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="investment">Investment (in)</option>
          <option value="withdrawal">Withdrawal (out)</option>
        </select>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <Input
          type="number"
          min={0}
          step="0.01"
          placeholder="Amount (BDT)"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
        <select
          className={selectClass}
          value={account}
          onChange={(e) => setAccount(e.target.value)}
        >
          <option value="1000">Cash in Hand</option>
          <option value="1010">Bank</option>
          <option value="1020">bKash</option>
          <option value="1030">Nagad</option>
          <option value="1040">Rocket</option>
        </select>
        <Input placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" disabled={busy}>
          Record
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Investments credit Share Capital (3000). Withdrawals debit Owner Drawings (3100).
      </p>
    </Block>
  );
}

/** Book valuation and value per 1 percent of ownership. A snapshot is saved only when an administrator asks. */
export function ValuationPanel() {
  const { isAdmin } = useAuthRole();
  const qc = useQueryClient();
  const history = useQuery({
    queryKey: ["table", "valuation_snapshots"],
    queryFn: () =>
      readAll<{
        id: string;
        snapshot_date: string;
        business_valuation: number;
        value_per_percent: number;
        note: string | null;
      }>("valuation_snapshots"),
  });
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  async function save() {
    const r = await db.rpc("record_valuation", { _date: date, _note: note || null });
    if (r.error) toast.error(`Valuation: ${r.error.message}`);
    else {
      toast.success("Valuation saved.");
      setNote("");
      qc.invalidateQueries({ queryKey: ["table"] });
    }
  }
  const rows = [...(history.data ?? [])].sort((a, b) =>
    b.snapshot_date.localeCompare(a.snapshot_date),
  );
  return (
    <Block title="Valuation history (book equity from the ledger)">
      {isAdmin ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="max-w-xs"
          />
          <Input
            placeholder="Note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="max-w-xs"
          />
          <Button onClick={save}>Save valuation now</Button>
        </div>
      ) : null}
      {rows.length ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1">Date</th>
              <th className="text-right">Valuation</th>
              <th className="text-right">Value per 1%</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="py-1">{r.snapshot_date}</td>
                <td className="text-right">{money(r.business_valuation)}</td>
                <td className="text-right">{money(r.value_per_percent)}</td>
                <td>{r.note ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-muted-foreground">No valuation saved yet.</p>
      )}
    </Block>
  );
}

/** Commission: people (with generated IDs), accruals per delivered order, and payouts. All money goes through the ledger functions. */
export function CommissionPanel() {
  const { isAdmin } = useAuthRole();
  const qc = useQueryClient();
  const people = useQuery({
    queryKey: ["table", "commission_balances"],
    queryFn: () =>
      readAll<{
        person_id: string;
        person_code: string;
        name: string;
        kind: string;
        method: string;
        rate: number;
        fixed_amount: number;
        active: boolean;
        accrued: number;
        withdrawn: number;
        outstanding: number;
      }>("commission_balances"),
  });
  const delivered = useQuery({
    queryKey: ["table", "__commission_orders"],
    queryFn: async () => ({
      orders: (
        await readAll<{
          id: string;
          order_no: string;
          status: string;
          discount: number;
          delivery_charge: number;
          courier_cost: number;
          design_cost: number;
          boosting_cost: number;
          other_cost: number;
        }>("sales_orders")
      ).filter((o) => o.status === "Delivered"),
      items: await readAll<{
        order_id: string;
        qty: number;
        unit_price: number;
        cost_per_piece: number | null;
      }>("sales_order_items"),
      packs: await readAll<{ order_id: string; qty: number; unit_cost: number | null }>(
        "sales_order_packaging",
      ),
    }),
  });
  // Saved Formula Chamber settings for the two commission bases (defaults when nothing is saved).
  const settings = useQuery({
    queryKey: ["formula", "commission-settings"],
    queryFn: async () => {
      const profit = (await db.rpc("current_formula", { _key: "commission.profit_base" }))
        .data as Record<string, unknown> | null;
      const sales = (await db.rpc("current_formula", { _key: "commission.sales_base" }))
        .data as Record<string, unknown> | null;
      return {
        profit: effectiveSettings("commission.profit_base", profit),
        sales: effectiveSettings("commission.sales_base", sales),
      };
    },
  });
  const [name, setName] = useState("");
  const [kind, setKind] = useState("external");
  const [method, setMethod] = useState("profit_percent");
  const [rate, setRate] = useState("");
  const [fixed, setFixed] = useState("");
  const [who, setWho] = useState("");
  const [orderId, setOrderId] = useState("");
  const [date, setDate] = useState(today());
  const [manualBase, setManualBase] = useState("");
  const [pay, setPay] = useState("");
  const [payAccount, setPayAccount] = useState("1000");
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["table"] });

  const list = people.data ?? [];
  const person = list.find((p) => p.person_id === who);

  // The commission base for one delivered order, using the same formulas as the Formula Chamber.
  function orderBase(id: string, m: string): number | null {
    const d = delivered.data;
    const s = settings.data;
    const o = d?.orders.find((x) => x.id === id);
    if (!d || !s || !o) return null;
    const its = d.items.filter((i) => i.order_id === id);
    const pk = d.packs.filter((p) => p.order_id === id);
    const productSales = its.reduce((t, i) => t + Number(i.qty) * Number(i.unit_price), 0);
    if (m === "sales_percent") {
      return commissionableSales(
        { productSales, discount: Number(o.discount), deliveryCharge: Number(o.delivery_charge) },
        s.sales,
      );
    }
    if (m === "profit_percent") {
      return commissionableProfit(
        {
          productSales,
          discount: Number(o.discount),
          deliveryIncome: Number(o.delivery_charge),
          productCogs: its.reduce((t, i) => t + Number(i.qty) * Number(i.cost_per_piece ?? 0), 0),
          courier: Number(o.courier_cost),
          packaging: pk.reduce((t, p) => t + Number(p.qty) * Number(p.unit_cost ?? 0), 0),
          boosting: Number(o.boosting_cost),
          design: Number(o.design_cost),
          other: Number(o.other_cost),
        },
        s.profit,
      );
    }
    return 0;
  }

  const chosenBase = orderId && person ? orderBase(orderId, person.method) : null;

  async function addPerson(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await db.from("commission_people").insert({
      name,
      kind,
      method,
      rate: rate ? Number(rate) / 100 : 0,
      fixed_amount: fixed ? Number(fixed) : 0,
      active: true,
    });
    setBusy(false);
    if (r.error) toast.error(`Commission person: ${r.error.message}`);
    else {
      toast.success("Person added. An ID was generated.");
      setName("");
      setRate("");
      setFixed("");
      refresh();
    }
  }
  async function accrue(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const base = orderId ? (chosenBase ?? 0) : Number(manualBase || 0);
    const r = await db.rpc("commission_accrue", {
      _person: who,
      _date: date,
      _base: base,
      _order: orderId || null,
      _note: orderId ? null : "Period accrual",
    });
    setBusy(false);
    if (r.error) toast.error(`Commission: ${r.error.message}`);
    else {
      toast.success("Commission accrued.");
      setOrderId("");
      setManualBase("");
      refresh();
    }
  }
  async function payOut(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await db.rpc("commission_withdraw", {
      _person: who,
      _date: date,
      _amount: Number(pay),
      _account: payAccount,
      _note: null,
    });
    setBusy(false);
    if (r.error) toast.error(`Payout: ${r.error.message}`);
    else {
      toast.success("Payout recorded.");
      setPay("");
      refresh();
    }
  }

  return (
    <div className="space-y-6">
      <Block title="Commission people">
        {list.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1">ID</th>
                <th>Name</th>
                <th>Type</th>
                <th>Method</th>
                <th className="text-right">Accrued</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.person_id} className="border-t">
                  <td className="py-1">{p.person_code}</td>
                  <td>{p.name}</td>
                  <td>{p.kind === "owner" ? "Owner (equity)" : "External (expense)"}</td>
                  <td>
                    {p.method === "profit_percent"
                      ? `${(Number(p.rate) * 100).toFixed(2)}% of profit`
                      : p.method === "sales_percent"
                        ? `${(Number(p.rate) * 100).toFixed(2)}% of sales`
                        : `${money(p.fixed_amount)} per order`}
                  </td>
                  <td className="text-right">{money(p.accrued)}</td>
                  <td className="text-right">{money(p.withdrawn)}</td>
                  <td className="text-right">{money(p.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">No commission people yet.</p>
        )}
        {isAdmin ? (
          <form
            onSubmit={addPerson}
            className="grid gap-3 md:grid-cols-6 items-center border-t pt-3"
          >
            <Input
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <select className={selectClass} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="external">External (expense)</option>
              <option value="owner">Owner (equity)</option>
            </select>
            <select
              className={selectClass}
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="profit_percent">% of profit</option>
              <option value="sales_percent">% of sales</option>
              <option value="fixed_per_order">Fixed per order</option>
            </select>
            <Input
              type="number"
              min={0}
              step="0.01"
              placeholder="Rate % (for % methods)"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            <Input
              type="number"
              min={0}
              placeholder="Fixed amount (BDT)"
              value={fixed}
              onChange={(e) => setFixed(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              Add person
            </Button>
          </form>
        ) : null}
      </Block>

      {isAdmin ? (
        <Block title="Accrue commission">
          <form onSubmit={accrue} className="grid gap-3 md:grid-cols-4 items-center">
            <select
              className={selectClass}
              value={who}
              onChange={(e) => {
                setWho(e.target.value);
                setOrderId("");
              }}
              required
            >
              <option value="">Person…</option>
              {list
                .filter((p) => p.active !== false)
                .map((p) => (
                  <option key={p.person_id} value={p.person_id}>
                    {p.person_code} · {p.name}
                  </option>
                ))}
            </select>
            <select
              className={selectClass}
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              disabled={!who || person?.method === "fixed_per_order"}
            >
              <option value="">Not tied to an order (enter base below)</option>
              {(delivered.data?.orders ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.order_no}
                </option>
              ))}
            </select>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            {orderId ? (
              <div className="text-sm">
                Base: <strong>{money(chosenBase ?? 0)}</strong>
              </div>
            ) : (
              <Input
                type="number"
                min={0}
                step="0.01"
                placeholder="Base: commissionable profit or sales (BDT)"
                value={manualBase}
                onChange={(e) => setManualBase(e.target.value)}
              />
            )}
            <Button type="submit" disabled={busy || !who}>
              Accrue
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            With an order chosen, the base is worked out from that delivered order using the saved
            Formula Chamber settings. Each person can be accrued once per order; a second accrual
            for the same order is refused.
          </p>
          <form onSubmit={payOut} className="grid gap-3 md:grid-cols-4 items-center border-t pt-3">
            <Input
              type="number"
              min={0}
              step="0.01"
              placeholder="Amount to pay (BDT)"
              value={pay}
              onChange={(e) => setPay(e.target.value)}
              required
            />
            <select
              className={selectClass}
              value={payAccount}
              onChange={(e) => setPayAccount(e.target.value)}
            >
              <option value="1000">Cash in Hand</option>
              <option value="1010">Bank</option>
              <option value="1020">bKash</option>
              <option value="1030">Nagad</option>
              <option value="1040">Rocket</option>
            </select>
            <Button type="submit" disabled={busy || !who} variant="outline">
              Pay out
            </Button>
          </form>
        </Block>
      ) : null}
    </div>
  );
}
