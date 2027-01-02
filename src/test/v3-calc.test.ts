import { describe, expect, it } from "vitest";
import { costToSave, entryDeleteBlock, entryTotal, fillCost, heatPress, orderProfit, walletHistory, yearChoices, commissionFor, commissionTerms } from "@/lib/v3-calc";

describe("cost per unit or total cost", () => {
  it("works out the total from the unit cost", () => {
    expect(fillCost({ qty: "50", unit: "120", total: "", basis: "unit" }).total).toBe("6000");
  });
  it("works out the unit cost from the total, and saves the typed total exactly", () => {
    const e = fillCost({ qty: "3", unit: "", total: "1000", basis: "total" });
    expect(e.unit).toBe("333.3333");
    expect(costToSave(e)).toEqual({ total_cost: 1000 });
    expect(entryTotal(e)).toBe(1000);
  });
  it("clears the worked-out side when quantity or cost is missing", () => {
    expect(fillCost({ qty: "", unit: "5", total: "9", basis: "unit" }).total).toBe("");
    expect(fillCost({ qty: "4", unit: "5", total: "", basis: "total" }).unit).toBe("");
  });
});

describe("order profit", () => {
  const base = { productSales: 600, delivery: 100, productCost: 200, accessoryCost: 3, dtfCost: 30, courier: 80, heatPress: 10, other: 0, pct: 10 };
  it("is income minus the three stock costs and the other costs", () => {
    expect(orderProfit(base)).toEqual({ income: 700, cost: 323, gross: 377, commission: 37.7, net: 339.3 });
  });
  it("adds the courier difference to profit", () => {
    expect(orderProfit({ ...base, courier: 60 }).gross - orderProfit(base).gross).toBe(20);
  });
  it("works out the three commission methods", () => {
    expect(commissionFor("gross", 10, 0, 600)).toBe(60);
    expect(commissionFor("net", 10, 0, 600)).toBe(54.55);
    expect(commissionFor("fixed", 0, 100, 600)).toBe(100);
    expect([commissionFor("gross", 10, 0, -300), commissionFor("net", 10, 0, -300), commissionFor("fixed", 0, 100, -300)]).toEqual([0, 0, 100]);
    expect(commissionTerms("fixed", 0, 100)).toBe("fixed ৳100 per order");
    expect(commissionTerms("net", 10, 0)).toBe("10% on net profit");
  });
  it("pays no commission on a loss", () => {
    expect(orderProfit({ ...base, productSales: 0 })).toMatchObject({ gross: -223, commission: 0, net: -223 });
  });
});

it("offers next year on the dashboard", () => expect(yearChoices(2026)).toEqual([2027, 2026, 2025, 2024, 2023]));

describe("wallet history balance", () => {
  const t = (id: string, wallet_id: string, txn_date: string, created_at: string, direction: string, amount: number) => ({ id, txn_no: id, wallet_id, txn_date, created_at, direction, amount, kind: "expense", note: null });
  it("shows the balance after every row, opening first, newest on top", () => {
    const h = walletHistory([{ id: "a", opening_balance: 1000, created_at: "2026-12-10T00:00:00Z" }, { id: "b", opening_balance: 0, created_at: "2026-12-10T00:00:00Z" }],
      [t("3", "a", "2026-12-12", "2026-12-12T01:00:00Z", "out", 300), t("2", "b", "2026-12-11", "2026-12-12T02:00:00Z", "in", 50), t("1", "a", "2026-12-05", "2026-12-12T03:00:00Z", "in", 200)]);
    expect(h.map((x) => [x.txn_no, x.balance])).toEqual([["3", 900], ["2", 50], ["1", 1200], ["Opening", 1000]]);
  });
});

describe("heat press report", () => {
  const o = (id: string, date: string, heat: number, is_sale = true, status = "Delivered") => ({ id, order_no: `ORD-${id}`, order_date: date, customer_name: `Buyer ${id}`, status, is_sale, heat_press_amount: heat });
  const orders = [o("1", "2026-12-30", 30), o("2", "2027-01-01", 45.5, true, "Confirmed"), o("3", "2027-01-01", 0), o("4", "2027-01-02", 99, false, "Returned"), o("5", "2027-01-02", 99, false, "Draft")];
  const lines = [{ order_id: "1", qty: 2, module: "product" }, { order_id: "1", qty: 5, module: "accessory" }, { order_id: "2", qty: 3, module: "product" }, { order_id: "2", qty: 1, module: "product" }, { order_id: "4", qty: 9, module: "product" }];
  it("counts confirmed and delivered orders with heat press, and only product pieces", () => {
    const h = heatPress(orders, lines);
    expect([h.total, h.orders, h.pieces]).toEqual([75.5, 2, 6]);
    expect(h.rows.map((x) => x.id)).toEqual(["2", "1"]);
  });
  it("filters by date and by order or customer", () => {
    expect(heatPress(orders, lines, { from: "2027-01-01" }).total).toBe(45.5);
    expect(heatPress(orders, lines, { to: "2026-12-31" }).orders).toBe(1);
    expect(heatPress(orders, lines, { q: " ord-1 " }).pieces).toBe(2);
    expect(heatPress(orders, lines, { q: "buyer 2" }).orders).toBe(1);
    expect(heatPress(orders, lines, { q: "none" })).toMatchObject({ total: 0, orders: 0, pieces: 0 });
  });
});

describe("deleting one stock entry", () => {
  it("allows an entry that is still fully in stock", () => { expect(entryDeleteBlock({ qty: 10, total_cost: 1500 }, { qty_on_hand: 10, stock_value: 1500 })).toBe(""); });
  it("refuses when some pieces were used", () => { expect(entryDeleteBlock({ qty: 40, total_cost: 1000 }, { qty_on_hand: 38, stock_value: 950 })).toContain("already used"); });
  it("allows it again once the correct entry is added", () => { expect(entryDeleteBlock({ qty: 40, total_cost: 1000 }, { qty_on_hand: 78, stock_value: 1950 })).toBe(""); });
  it("refuses when the value left would be negative or left without pieces", () => {
    expect(entryDeleteBlock({ qty: 50, total_cost: 15000 }, { qty_on_hand: 60, stock_value: 8000 })).not.toBe("");
    expect(entryDeleteBlock({ qty: 10, total_cost: 1000 }, { qty_on_hand: 10, stock_value: 1400 })).not.toBe("");
  });
  it("asks to delete a later repayment first", () => { expect(entryDeleteBlock({ qty: 1, total_cost: 5 }, { qty_on_hand: 9, stock_value: 45 }, 5)).toContain("Cash & Accounts"); });
});
