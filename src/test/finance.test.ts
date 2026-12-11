import { describe, expect, it } from "vitest";
import { calcOrder, costPerPiece, dueRows, productStats, walletCalcs } from "@/lib/finance";
import { due, emptyFinance, product, purchase, sale, wallet } from "./fixtures";

describe("order calculations", () => {
  it("works out profit and cash received for a delivered, paid order", () => {
    const o = sale("Tee", 2, 500, {
      delivery_charge: 60,
      courier_cost: 60,
      packaging_cost: 20,
      boosting_cost: 30,
    });
    const c = calcOrder(o, 300);
    expect(c).toMatchObject({
      totalSale: 1000,
      productCost: 600,
      totalCost: 710,
      profit: 350,
      cashReceived: 970,
      pending: 0,
    });
    expect(c.profitPct).toBeCloseTo(350 / 1060);
  });

  it("shows unpaid delivered money as pending", () => {
    const c = calcOrder(sale("Tee", 1, 500, { payment_received: false }), 300);
    expect(c).toMatchObject({ cashReceived: 0, pending: 500 });
  });

  it("gives no profit or cash for orders that are not delivered", () => {
    for (const status of ["Pending", "Returned", "Cancelled"]) {
      expect(calcOrder(sale("Tee", 1, 500, { status }), 300)).toMatchObject({
        profit: 0,
        cashReceived: 0,
        pending: 0,
      });
    }
  });
});

describe("cost per piece", () => {
  it("averages all inventory purchases", () => {
    expect(costPerPiece("Tee", [], [purchase("Tee", 5, 1500), purchase("Tee", 5, 2000)])).toBe(350);
  });
  it("falls back to the old stock cost when nothing was purchased", () => {
    expect(costPerPiece("Tee", [product("Tee", { old_cost: 280 })], [])).toBe(280);
  });
});

describe("product break-even pieces", () => {
  it("reports how many pieces are still needed", () => {
    const d = {
      products: [product("Tee", { usual_price: 500 })],
      inventory: [purchase("Tee", 4, 1200)],
      orders: [],
    };
    expect(productStats(d)[0]).toMatchObject({
      totalInvested: 1200,
      breakEvenPieces: 3,
      stillToSell: 3,
      status: "Not yet",
    });
  });
});

describe("wallet balances", () => {
  it("adds money in and takes money out per wallet", () => {
    const cash = wallet("Cash", { starting_balance: 1000, correction: -10 });
    const bkash = wallet("bKash");
    const d = emptyFinance({
      wallets: [cash, bkash],
      orders: [sale("Tee", 1, 500, { wallet: "Cash" }), sale("Tee", 1, 700, { wallet: "bKash" })],
      inventory: [purchase("Tee", 2, 400, { paid_from: "Cash" })],
      expenses: [
        {
          id: "e",
          created_at: "",
          expense_date: "2027-01-02",
          category: "Rent",
          description: null,
          amount: 100,
          paid_from: "Cash",
          fingerprint: null,
        },
      ],
      dues: [due({ due_type: "Receivable", amount: 300, settled: 200, wallet: "Cash" })],
    });
    const [c, b] = walletCalcs(d);
    expect(c!.balance).toBe(1000 + 500 + 200 - 400 - 100 - 10);
    expect(b!.balance).toBe(700);
  });
});

describe("due status", () => {
  it("tracks part payments and settlement", () => {
    const rows = dueRows(
      [due({ amount: 500, settled: 200 }), due({ amount: 500, settled: 500 })],
      null,
    );
    expect(rows.map((r) => [r.balance, r.status])).toEqual([
      [300, "Open"],
      [0, "Settled"],
    ]);
  });
});
