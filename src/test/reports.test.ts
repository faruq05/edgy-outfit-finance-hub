import { describe, expect, it } from "vitest";
import { buildReportSnapshot, parseReportSnapshot, reportPeriod } from "@/lib/reports";
import type { FinanceData, Order, Expense, Wallet } from "@/lib/finance";

const order = (order_date: string, amount: number): Order => ({
  id: order_date,
  created_at: "2027-01-01T00:00:00Z",
  updated_at: "2027-01-01T00:00:00Z",
  order_date,
  order_no: `EO-${order_date}`,
  customer_name: null,
  phone: null,
  address: null,
  product_id: null,
  archived_at: null,
  product_name: "Tee",
  qty: 1,
  unit_price: amount,
  delivery_charge: 0,
  status: "Delivered",
  payment_received: true,
  wallet: "Cash",
  courier_cost: 0,
  design_cost: 0,
  packaging_cost: 0,
  boosting_cost: 0,
  other_cost: 0,
});

const expense = (expense_date: string, category: string, amount: number): Expense => ({
  id: `${expense_date}-${category}`,
  created_at: "2027-01-01T00:00:00Z",
  expense_date,
  category,
  amount,
  paid_from: "Cash",
  description: null,
  fingerprint: null,
});

const wallet: Wallet = {
  id: "cash",
  created_at: "2027-01-01T00:00:00Z",
  name: "Cash",
  sort: 0,
  starting_balance: 100,
  correction: 0,
};

function finance(): FinanceData {
  return {
    orders: [order("2027-01-10", 1000), order("2027-02-10", 500)],
    products: [],
    inventory: [],
    accessories: [],
    assets: [],
    expenses: [expense("2027-01-11", "Transport", 100), expense("2027-01-20", "Transport", 50), expense("2027-02-01", "Rent", 200)],
    dues: [],
    shareholders: [],
    capital: [],
    wallets: [wallet],
    settings: null,
  };
}

describe("financial report snapshots", () => {
  it("uses an exclusive month end and calculates concrete monthly totals", () => {
    const report = buildReportSnapshot(finance(), "2027-01-01", "monthly");
    expect(report).toMatchObject({
      period_start: "2027-01-01",
      period_end: "2027-02-01",
      sales: 1000,
      order_profit: 1000,
      expenses: 150,
      net_profit: 850,
      orders_delivered: 1,
      categories: { Transport: 150 },
    });
    expect(report.accounts?.[0]).toMatchObject({ name: "Cash", balance: 950, sales_in: 1000, expenses_out: 150 });
  });

  it("includes the whole selected year", () => {
    const report = buildReportSnapshot(finance(), "2027-01-01", "yearly");
    expect(report.period_end).toBe("2028-01-01");
    expect(report.sales).toBe(1500);
    expect(report.net_profit).toBe(1150);
    expect(report.orders_delivered).toBe(2);
  });

  it("rejects impossible dates and malformed historical data", () => {
    expect(() => reportPeriod("2027-02-30", "monthly")).toThrow("Choose a valid report period");
    expect(parseReportSnapshot({ frequency: "monthly" })).toBeNull();
  });

  it("reads an automatically saved report and derives net profit as order profit minus expenses", () => {
    const report = parseReportSnapshot({
      frequency: "monthly", period_start: "2027-01-01", period_end: "2027-02-01",
      sales: 1600, order_profit: 950, expenses: 500, orders_delivered: 1, categories: { Transport: 500 },
    });
    expect(report?.net_profit).toBe(450);
    expect(report?.categories).toEqual({ Transport: 500 });
  });
});
