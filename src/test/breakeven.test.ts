import { describe, expect, it } from "vitest";
import { productLedger, purchaseEditProblem, stockProblem } from "@/lib/breakeven";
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

describe("stock check and product links", () => {
  const p = product("Tee");
  const inventory = [purchase("Tee", 3, 900)];

  it("blocks a delivered sale larger than the remaining stock", () => {
    const orders = [sale("Tee", 2, 500)];
    expect(
      stockProblem(
        { products: [p], inventory, orders },
        { product_name: "Tee", qty: 2, status: "Delivered" },
      ),
    ).toMatch(/Not enough stock for Tee: 1 in stock, 2 requested/);
    expect(
      stockProblem(
        { products: [p], inventory, orders },
        { product_name: "Tee", qty: 1, status: "Delivered" },
      ),
    ).toBeNull();
  });

  it("does not count the order being edited twice", () => {
    const o = sale("Tee", 3, 500);
    expect(
      stockProblem(
        { products: [p], inventory, orders: [o] },
        { id: o.id, product_name: "Tee", qty: 3, status: "Delivered" },
      ),
    ).toBeNull();
  });

  it("ignores orders that are not delivered and products with no recorded purchases", () => {
    expect(
      stockProblem(
        { products: [p], inventory, orders: [] },
        { product_name: "Tee", qty: 99, status: "Pending" },
      ),
    ).toBeNull();
    expect(
      stockProblem(
        { products: [product("Old")], inventory: [], orders: [] },
        { product_name: "Old", qty: 5, status: "Delivered" },
      ),
    ).toBeNull();
  });

  it("matches by product id even if the product was renamed", () => {
    const renamed = product("Tee v2");
    const rows = productLedger({
      products: [renamed],
      inventory: [purchase("Tee", 2, 600, { product_id: renamed.id })],
      orders: [sale("Tee", 1, 400, { product_id: renamed.id })],
    });
    expect(rows[0]).toMatchObject({ purchaseQty: 2, soldQty: 1, remainingStock: 1 });
  });

  it("keeps similar names with different SKUs separate", () => {
    const a = product("Tee", { sku: "T-1" });
    const b = product("Tee ", { sku: "T-2" });
    const rows = productLedger({
      products: [a, b],
      inventory: [
        purchase("Tee", 1, 100, { product_id: a.id }),
        purchase("Tee ", 1, 900, { product_id: b.id }),
      ],
      orders: [],
    });
    expect(rows.map((r) => r.purchaseCost)).toEqual([100, 900]);
  });
});

describe("pieces still to sell", () => {
  it("counts down to zero as the Katua example reaches break-even", () => {
    const row = (sold: number) => productLedger({ products: [katua], inventory: [purchase("Regular Katua", 3, 1000)], orders: Array.from({ length: sold }, () => sale("Regular Katua", 1, 500)) })[0]!;
    expect([0, 1, 2, 3].map((n) => row(n).piecesToBreakEven)).toEqual([2, 1, 0, 0]);
  });
  it("is unknown without a price or purchases", () => {
    const noPrice = productLedger({ products: [product("X")], inventory: [purchase("X", 2, 100)], orders: [] })[0]!;
    expect(noPrice.piecesToBreakEven).toBeNull();
    expect(productLedger({ products: [product("Y")], inventory: [], orders: [] })[0]!.piecesToBreakEven).toBeNull();
  });
});

describe("purchase edit guard", () => {
  const p = product("Tee");
  const buy = purchase("Tee", 5, 1000);
  const d = { products: [p], inventory: [buy], orders: [sale("Tee", 4, 500)] };
  it("blocks lowering pieces below what is already sold", () => {
    expect(purchaseEditProblem(d, { id: buy.id, product_name: "Tee", pieces: 3 })).toMatch(/Tee with -1 in stock/);
  });
  it("allows edits that keep enough stock, and new purchases", () => {
    expect(purchaseEditProblem(d, { id: buy.id, product_name: "Tee", pieces: 4 })).toBeNull();
    expect(purchaseEditProblem(d, { id: buy.id, product_name: "Tee", pieces: 9 })).toBeNull();
    expect(purchaseEditProblem(d, { id: undefined, product_name: "Tee", pieces: 1 })).toBeNull();
  });
});
