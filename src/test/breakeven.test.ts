import { describe, expect, it } from "vitest";
import { productLedger } from "@/lib/breakeven";
import { product, purchase, sale } from "./fixtures";

const katua = product("Regular Katua", { sku: "KAT-01", usual_price: 500 });
const ledger = (soldPieces: number) =>
  productLedger({
    products: [katua],
    inventory: [purchase("Regular Katua", 3, 1000)],
    orders: Array.from({ length: soldPieces }, () => sale("Regular Katua", 1, 500)),
  })[0]!;

describe("product break-even (Feature Stat §4.6 Regular Katua example)", () => {
  it("starts pending with nothing recovered", () => {
    const l = ledger(0);
    expect(l).toMatchObject({
      purchaseQty: 3,
      purchaseCost: 1000,
      avgCost: 333.33,
      soldQty: 0,
      remainingStock: 3,
      remainingStockCost: 1000,
      recovery: 0,
      breakEvenRemaining: 1000,
      status: "Pending",
      profit: 0,
    });
  });
  it("after selling 1 piece", () => {
    expect(ledger(1)).toMatchObject({
      salesAmount: 500,
      remainingStock: 2,
      remainingStockCost: 666.67,
      recovery: 500,
      breakEvenRemaining: 500,
      status: "Pending",
      profit: 0,
    });
  });
  it("after selling 2 pieces reaches break-even", () => {
    expect(ledger(2)).toMatchObject({
      salesAmount: 1000,
      remainingStock: 1,
      remainingStockCost: 333.33,
      recovery: 1000,
      breakEvenRemaining: 0,
      status: "Break-even Achieved",
      profit: 0,
    });
  });
  it("after selling 3 pieces shows profit", () => {
    expect(ledger(3)).toMatchObject({
      salesAmount: 1500,
      remainingStock: 0,
      remainingStockCost: 0,
      recovery: 1000,
      breakEvenRemaining: 0,
      status: "Break-even Achieved",
      profit: 500,
    });
  });
});

describe("product break-even rules", () => {
  it("uses weighted-average cost across purchases at different prices (§4.8)", () => {
    const p = product("Tee");
    const [l] = productLedger({
      products: [p],
      inventory: [purchase("Tee", 5, 1500), purchase("Tee", 5, 2000)],
      orders: [sale("Tee", 4, 600)],
    });
    expect(l).toMatchObject({
      purchaseQty: 10,
      purchaseCost: 3500,
      avgCost: 350,
      remainingStock: 6,
      remainingStockCost: 2100,
    });
  });

  it("counts only delivered orders as sales", () => {
    const p = product("Tee");
    const orders = (["Pending", "Returned", "Cancelled", "Delivered"] as const).map((status) =>
      sale("Tee", 1, 400, { status }),
    );
    const [l] = productLedger({ products: [p], inventory: [purchase("Tee", 4, 1000)], orders });
    expect(l).toMatchObject({ soldQty: 1, salesAmount: 400, remainingStock: 3 });
  });

  it("keeps each product's figures independent", () => {
    const a = product("Tee");
    const b = product("Tee Premium");
    const rows = productLedger({
      products: [a, b],
      inventory: [purchase("Tee", 2, 400), purchase("Tee Premium", 1, 900)],
      orders: [sale("Tee", 2, 300)],
    });
    expect(rows.map((r) => [r.purchaseCost, r.salesAmount, r.status])).toEqual([
      [400, 600, "Break-even Achieved"],
      [900, 0, "Pending"],
    ]);
  });

  it("handles a product with no purchases without dividing by zero", () => {
    const [l] = productLedger({ products: [product("New")], inventory: [], orders: [] });
    expect(l).toMatchObject({
      avgCost: 0,
      remainingStockCost: 0,
      status: "No purchases",
      profit: 0,
    });
  });

  it("flags more pieces sold than purchased", () => {
    const [l] = productLedger({
      products: [product("Tee")],
      inventory: [purchase("Tee", 1, 300)],
      orders: [sale("Tee", 2, 500)],
    });
    expect(l).toMatchObject({ remainingStock: -1, remainingStockCost: 0, oversold: true });
  });

  it("recalculates when an order is removed or cancelled", () => {
    const p = product("Tee");
    const inventory = [purchase("Tee", 2, 1000)];
    const o = sale("Tee", 2, 600);
    expect(productLedger({ products: [p], inventory, orders: [o] })[0]!.status).toBe(
      "Break-even Achieved",
    );
    expect(
      productLedger({ products: [p], inventory, orders: [{ ...o, status: "Cancelled" }] })[0]!
        .status,
    ).toBe("Pending");
    expect(productLedger({ products: [p], inventory, orders: [] })[0]!.salesAmount).toBe(0);
  });
});
