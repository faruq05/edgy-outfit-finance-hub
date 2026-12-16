import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// These report functions are newer than the generated types file, so they are called through this narrow wrapper.
type Res<T> = { data: T; error: { message: string } | null };
const rpc = <T,>(name: string, args: object) =>
  (supabase as unknown as { rpc: (n: string, a: object) => PromiseLike<Res<T>> }).rpc(name, args);

type Bal = {
  code: string;
  name: string;
  account_type: string;
  total_debit: number;
  total_credit: number;
  net_debit: number;
};
type Source = { source_type: string; net_in: number };

const today = () => new Date().toISOString().slice(0, 10);
const money = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inputClass = "h-9 rounded-md border border-input bg-background px-3 text-sm";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Lines({ rows, sign }: { rows: { name: string; amount: number }[]; sign?: string }) {
  return (
    <table className="w-full text-sm">
      <tbody>
        {rows
          .filter((r) => Math.abs(r.amount) > 0.004)
          .map((r) => (
            <tr key={r.name} className="border-t">
              <td className="py-1">{r.name}</td>
              <td className="text-right">
                {sign ?? ""}
                {money(r.amount)}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

function Total({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={"flex justify-between border-t pt-2 " + (strong ? "font-semibold" : "text-sm")}>
      <span>{label}</span>
      <span>{money(value)}</span>
    </div>
  );
}

/** Statements built from the central ledger. Read only; nothing here posts anything. */
export function LedgerReports() {
  const [from, setFrom] = useState("2027-01-01");
  const [to, setTo] = useState(today());

  const period = useQuery({
    queryKey: ["ledger-report", "period", from, to],
    queryFn: async () => {
      const r = await rpc<Bal[]>("ledger_balances_between", { _from: from, _to: to });
      if (r.error) throw new Error(r.error.message);
      return r.data ?? [];
    },
  });
  const asOf = useQuery({
    queryKey: ["ledger-report", "asof", to],
    queryFn: async () => {
      const r = await rpc<Bal[]>("ledger_balances_between", { _from: "1900-01-01", _to: to });
      if (r.error) throw new Error(r.error.message);
      return r.data ?? [];
    },
  });
  const cash = useQuery({
    queryKey: ["ledger-report", "cash", from, to],
    queryFn: async () => {
      const r = await rpc<Source[]>("ledger_cash_by_source", { _from: from, _to: to });
      if (r.error) throw new Error(r.error.message);
      return r.data ?? [];
    },
  });

  const flow = useQuery({
    queryKey: ["ledger-report", "cash-flow", from, to],
    queryFn: async () => {
      const r = await rpc<{ section: string; source_type: string; net: number }[]>(
        "ledger_cash_flow",
        {
          _from: from,
          _to: to,
        },
      );
      if (r.error) throw new Error(r.error.message);
      return r.data ?? [];
    },
  });

  const error = period.error ?? asOf.error ?? cash.error ?? flow.error;
  const p = period.data ?? [];
  const pick = (rows: Bal[], types: string[], invert: boolean) =>
    rows
      .filter((r) => types.includes(r.account_type))
      .map((r) => ({
        name: `${r.code} ${r.name}`,
        amount: invert ? -Number(r.net_debit) : Number(r.net_debit),
      }));

  // Profit and loss: revenue shown as positive, expenses as positive.
  const revenue = pick(p, ["revenue"], true);
  const contraRevenue = pick(p, ["contra_revenue"], false);
  const expenses = pick(p, ["expense"], false);
  const netRevenue =
    revenue.reduce((s, r) => s + r.amount, 0) - contraRevenue.reduce((s, r) => s + r.amount, 0);
  const totalExpenses = expenses.reduce((s, r) => s + r.amount, 0);
  const cogs = expenses.filter((r) => /^50[01]0 /.test(r.name)).reduce((s, r) => s + r.amount, 0);
  const grossProfit = netRevenue - cogs;
  const netProfit = netRevenue - totalExpenses;

  // Balance sheet as of the end date: all entries up to that date.
  const a = asOf.data ?? [];
  const assets = pick(a, ["asset", "contra_asset"], false);
  const liabilities = pick(a, ["liability"], true);
  const equity = pick(a, ["equity", "contra_equity"], true);
  const profitToDate = -a
    .filter((r) => ["revenue", "contra_revenue", "expense"].includes(r.account_type))
    .reduce((s, r) => s + Number(r.net_debit), 0);
  const totalAssets = assets.reduce((s, r) => s + r.amount, 0);
  const totalLiab = liabilities.reduce((s, r) => s + r.amount, 0);
  const totalEquity = equity.reduce((s, r) => s + r.amount, 0) + profitToDate;
  const bsGap = totalAssets - totalLiab - totalEquity;

  // Trial balance: every entry posted up to the To date must balance.
  const allDebit = a.reduce((s, r) => s + Number(r.total_debit), 0);
  const allCredit = a.reduce((s, r) => s + Number(r.total_credit), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          From
          <br />
          <input
            type="date"
            className={inputClass}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="text-sm">
          To
          <br />
          <input
            type="date"
            className={inputClass}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Profit and loss and cash use the period. The balance sheet is as of the To date.
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error.message}</p> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Block title="Profit and loss (from the ledger)">
          <p className="text-xs text-muted-foreground">Revenue</p>
          <Lines rows={revenue} />
          {contraRevenue.length ? (
            <>
              <p className="text-xs text-muted-foreground">Less discounts</p>
              <Lines rows={contraRevenue} />
            </>
          ) : null}
          <Total label="Net revenue" value={netRevenue} />
          <p className="text-xs text-muted-foreground pt-2">Expenses</p>
          <Lines rows={expenses} />
          <Total label="Total expenses" value={totalExpenses} />
          <Total label="Gross profit (after cost of goods)" value={grossProfit} />
          <Total label="Net profit" value={netProfit} strong />
        </Block>

        <Block title="Balance sheet (as of the To date)">
          <p className="text-xs text-muted-foreground">Assets</p>
          <Lines rows={assets} />
          <Total label="Total assets" value={totalAssets} strong />
          <p className="text-xs text-muted-foreground pt-2">Liabilities</p>
          <Lines rows={liabilities} />
          <Total label="Total liabilities" value={totalLiab} />
          <p className="text-xs text-muted-foreground pt-2">Equity</p>
          <Lines rows={equity} />
          <Lines rows={[{ name: "Profit to date", amount: profitToDate }]} />
          <Total label="Total equity" value={totalEquity} />
          <p
            className={
              "text-xs pt-2 " +
              (Math.abs(bsGap) < 0.01 ? "text-muted-foreground" : "text-destructive")
            }
          >
            {Math.abs(bsGap) < 0.01
              ? "Assets equal liabilities plus equity."
              : `Does not balance by ${money(bsGap)}. Check the ledger.`}
          </p>
        </Block>

        <Block title="Cash movement by source (cash, bank, bKash, Nagad, Rocket, courier)">
          <table className="w-full text-sm">
            <tbody>
              {(cash.data ?? []).map((c) => (
                <tr key={c.source_type} className="border-t">
                  <td className="py-1">{c.source_type}</td>
                  <td className="text-right">{money(c.net_in)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Total
            label="Net change in cash"
            value={(cash.data ?? []).reduce((s, c) => s + Number(c.net_in), 0)}
            strong
          />
        </Block>

        <Block title="Cash flow statement">
          {(["operating", "investing", "financing"] as const).map((sec) => {
            const rows = (flow.data ?? []).filter((r) => r.section === sec);
            const total = rows.reduce((s, r) => s + Number(r.net), 0);
            return (
              <div key={sec} className="pb-2">
                <p className="text-sm font-medium capitalize">{sec} activities</p>
                <table className="w-full text-sm">
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.source_type} className="border-t">
                        <td className="py-1">{r.source_type}</td>
                        <td className="text-right">{money(r.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Total label={`Net cash from ${sec}`} value={total} />
              </div>
            );
          })}
          <Total
            label="Net change in cash (must equal the cash movement above)"
            value={(flow.data ?? []).reduce((s, r) => s + Number(r.net), 0)}
            strong
          />
        </Block>

        <Block title="Trial balance check">
          <Total label="Total debits to the To date" value={allDebit} />
          <Total label="Total credits to the To date" value={allCredit} />
          <p
            className={
              "text-sm pt-2 " + (Math.abs(allDebit - allCredit) < 0.01 ? "" : "text-destructive")
            }
          >
            {Math.abs(allDebit - allCredit) < 0.01
              ? "Balanced."
              : "Not balanced. Check the ledger."}
          </p>
        </Block>
      </div>
    </div>
  );
}
