import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";

type Bal = { code: string; net_debit: number };
type Res<T> = { data: T | null; error: { message: string } | null };
const rpc = <T,>(name: string, args: object) =>
  (supabase as unknown as { rpc: (n: string, a: object) => PromiseLike<Res<T>> }).rpc(name, args);

function ledgerSum(rows: Bal[], codes: string[]) {
  return rows.filter((r) => codes.includes(r.code)).reduce((s, r) => s + Number(r.net_debit), 0);
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Dues and reminders falling due in the next 30 days, plus overdue open dues. */
export function UpcomingDeadlines() {
  const q = useQuery({
    queryKey: ["dashboard", "deadlines"],
    queryFn: async () => {
      const today = new Date();
      const horizon = new Date(today);
      horizon.setDate(horizon.getDate() + 30);
      const [dues, reminders] = await Promise.all([
        supabase
          .from("dues")
          .select("id, person, reason, amount, settled, due_date, due_type")
          .not("due_date", "is", null)
          .lte("due_date", isoDate(horizon)),
        supabase
          .from("reminders")
          .select("id, title, remind_date, done")
          .eq("done", false)
          .lte("remind_date", isoDate(horizon)),
      ]);
      if (dues.error) throw new Error(dues.error.message);
      if (reminders.error) throw new Error(reminders.error.message);
      const open = (dues.data ?? []).filter((d) => Number(d.amount) - Number(d.settled) > 0.005);
      return { open, reminders: reminders.data ?? [], today: isoDate(today) };
    },
  });

  if (q.isError) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>;
  const { open = [], reminders = [], today = "" } = q.data ?? {};
  const rows = [
    ...open.map((d) => ({
      key: "d" + d.id,
      date: d.due_date as string,
      what: `${d.person}: ${d.reason ?? d.due_type}`,
      amount: Number(d.amount) - Number(d.settled),
      overdue: (d.due_date as string) < today,
    })),
    ...reminders.map((r) => ({
      key: "r" + r.id,
      date: r.remind_date as string,
      what: r.title as string,
      amount: null as number | null,
      overdue: (r.remind_date as string) < today,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <section className="rounded-lg border p-4 space-y-2">
      <h3 className="text-sm font-semibold">
        Upcoming payment deadlines (next 30 days, and overdue)
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing due in the next 30 days.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={"border-t " + (r.overdue ? "text-destructive" : "")}>
                <td className="py-1">
                  {r.date}
                  {r.overdue ? " (overdue)" : ""}
                </td>
                <td>{r.what}</td>
                <td className="text-right">
                  {r.amount === null
                    ? ""
                    : r.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Monthly sales against profit for the current year, from the ledger. */
export function SalesProfitChart() {
  const q = useQuery({
    queryKey: ["dashboard", "sales-profit", new Date().getFullYear()],
    queryFn: async () => {
      const year = new Date().getFullYear();
      const months = Array.from({ length: 12 }, (_, i) => {
        const from = `${year}-${String(i + 1).padStart(2, "0")}-01`;
        const last = new Date(year, i + 1, 0).getDate();
        return {
          label: new Date(year, i, 1).toLocaleString("en-US", { month: "short" }),
          from,
          to: `${year}-${String(i + 1).padStart(2, "0")}-${last}`,
        };
      });
      return Promise.all(
        months.map(async (m) => {
          const r = await rpc<Bal[]>("ledger_balances_between", { _from: m.from, _to: m.to });
          if (r.error) throw new Error(r.error.message);
          const rows = r.data ?? [];
          const sales = -ledgerSum(rows, ["4000", "4010", "4020"]) - ledgerSum(rows, ["4900"]);
          const costs = ledgerSum(rows, [
            "5000",
            "5010",
            "5100",
            "5110",
            "5200",
            "5300",
            "5400",
            "5500",
          ]);
          return { month: m.label, sales: Math.round(sales), profit: Math.round(sales - costs) };
        }),
      );
    },
  });

  if (q.isError) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>;
  return (
    <section className="rounded-lg border p-4 space-y-2">
      <h3 className="text-sm font-semibold">Sales vs profit by month (ledger, BDT)</h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={q.data ?? []}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="month" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Bar dataKey="sales" fill="hsl(var(--primary))" />
            <Bar dataKey="profit" fill="hsl(var(--muted-foreground))" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
