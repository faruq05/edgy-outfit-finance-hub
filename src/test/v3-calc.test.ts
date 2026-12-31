import { describe, expect, it } from "vitest";
import { costToSave, entryTotal, fillCost, orderProfit, yearChoices } from "@/lib/v3-calc";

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
  it("pays no commission on a loss", () => {
    expect(orderProfit({ ...base, productSales: 0 })).toMatchObject({ gross: -223, commission: 0, net: -223 });
  });
});

it("offers next year on the dashboard", () => expect(yearChoices(2026)).toEqual([2027, 2026, 2025, 2024, 2023]));
