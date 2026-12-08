import type { Json } from "@/integrations/supabase/types";
import { periodTotals, walletCalcs, type FinanceData } from "./finance";

export type ReportFrequency = "monthly" | "yearly";

export interface ReportAccount {
  name: string;
  balance: number;
  sales_in: number;
  expenses_out: number;
}

export interface ReportSnapshotData {
  frequency: ReportFrequency;
  period_start: string;
  period_end: string;
  sales: number;
  order_profit: number;
  expenses: number;
  net_profit: number;
  orders_delivered: number;
  categories: Record<string, number>;
  accounts?: ReportAccount[];
}

export function reportPeriod(periodStart: string, frequency: ReportFrequency) {
  const from = new Date(`${periodStart}T00:00:00Z`);
  if (!Number.isFinite(from.getTime()) || from.toISOString().slice(0, 10) !== periodStart) {
    throw new Error("Choose a valid report period.");
  }
  const to = new Date(Date.UTC(
    from.getUTCFullYear() + (frequency === "yearly" ? 1 : 0),
    from.getUTCMonth() + (frequency === "monthly" ? 1 : 0),
    1,
  ));
  return { from, to, periodEnd: to.toISOString().slice(0, 10) };
}

export function buildReportSnapshot(
  data: FinanceData,
  periodStart: string,
  frequency: ReportFrequency,
): ReportSnapshotData {
  const { from, to, periodEnd } = reportPeriod(periodStart, frequency);
  const totals = periodTotals(data, from, to);
  const categories: Record<string, number> = {};
  for (const expense of data.expenses) {
    const date = new Date(`${expense.expense_date}T00:00:00Z`).getTime();
    if (date < from.getTime() || date >= to.getTime()) continue;
    categories[expense.category] = (categories[expense.category] ?? 0) + expense.amount;
  }
  const within = (date: string) => date >= periodStart && date < periodEnd;
  const beforeEnd = (date: string) => date < periodEnd;
  const periodData: FinanceData = {
    ...data,
    orders: data.orders.filter((row) => within(row.order_date)),
    inventory: data.inventory.filter((row) => within(row.purchase_date)),
    accessories: data.accessories.filter((row) => within(row.purchase_date)),
    assets: data.assets.filter((row) => within(row.purchase_date)),
    expenses: data.expenses.filter((row) => within(row.expense_date)),
    dues: data.dues.filter((row) => within(row.due_created)),
    capital: data.capital.filter((row) => within(row.entry_date)),
  };
  const closingData: FinanceData = {
    ...data,
    orders: data.orders.filter((row) => beforeEnd(row.order_date)),
    inventory: data.inventory.filter((row) => beforeEnd(row.purchase_date)),
    accessories: data.accessories.filter((row) => beforeEnd(row.purchase_date)),
    assets: data.assets.filter((row) => beforeEnd(row.purchase_date)),
    expenses: data.expenses.filter((row) => beforeEnd(row.expense_date)),
    dues: data.dues.filter((row) => beforeEnd(row.due_created)),
    capital: data.capital.filter((row) => beforeEnd(row.entry_date)),
  };
  const closingWallets = walletCalcs(closingData);
  return {
    frequency,
    period_start: periodStart,
    period_end: periodEnd,
    sales: totals.sales,
    order_profit: totals.orderProfit,
    expenses: totals.expenses,
    net_profit: totals.netProfit,
    orders_delivered: totals.ordersDelivered,
    categories: Object.fromEntries(Object.entries(categories).sort(([a], [b]) => a.localeCompare(b))),
    accounts: walletCalcs(periodData).map((row) => ({
      name: row.wallet.name,
      balance: closingWallets.find((closing) => closing.wallet.id === row.wallet.id)?.balance ?? row.balance,
      sales_in: row.salesIn,
      expenses_out: row.expensesOut,
    })),
  };
}

export function parseReportSnapshot(value: Json): ReportSnapshotData | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, Json | undefined>;
  const numbers = ["sales", "order_profit", "expenses", "orders_delivered"] as const;
  if (numbers.some((key) => typeof row[key] !== "number")) return null;
  if ((row["frequency"] !== "monthly" && row["frequency"] !== "yearly") ||
      typeof row["period_start"] !== "string" || typeof row["period_end"] !== "string") return null;
  const categories: Record<string, number> = {};
  const categoryData = row["categories"];
  if (categoryData && typeof categoryData === "object" && !Array.isArray(categoryData)) {
    for (const [key, amount] of Object.entries(categoryData)) {
      if (typeof amount === "number") categories[key] = amount;
    }
  }
  const accountData = row["accounts"];
  const accounts = Array.isArray(accountData)
    ? accountData.flatMap((account) => {
        if (!account || typeof account !== "object" || Array.isArray(account)) return [];
        const item = account as Record<string, Json | undefined>;
        if (typeof item["name"] !== "string" || typeof item["balance"] !== "number" ||
            typeof item["sales_in"] !== "number" || typeof item["expenses_out"] !== "number") return [];
        return [{ name: item["name"], balance: item["balance"], sales_in: item["sales_in"], expenses_out: item["expenses_out"] }];
      })
    : undefined;
  return {
    frequency: row["frequency"],
    period_start: row["period_start"],
    period_end: row["period_end"],
    sales: row["sales"] as number,
    order_profit: row["order_profit"] as number,
    expenses: row["expenses"] as number,
    // Automatically saved reports store order profit and expenses only; net profit is always their difference.
    net_profit: typeof row["net_profit"] === "number"
      ? row["net_profit"]
      : (row["order_profit"] as number) - (row["expenses"] as number),
    orders_delivered: row["orders_delivered"] as number,
    categories,
    ...(accounts ? { accounts } : {}),
  };
}

export function reportTitle(snapshot: ReportSnapshotData) {
  const date = new Date(`${snapshot.period_start}T00:00:00Z`);
  return snapshot.frequency === "yearly"
    ? `${date.getUTCFullYear()} yearly report`
    : `${date.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })} report`;
}
