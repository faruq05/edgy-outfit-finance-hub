import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as f from "@/lib/v2/formulas";
import * as j from "@/lib/v2/journals";

describe("V2 order formulas (spec M: order example)", () => {
  it("computes the spec's order example exactly", () => {
    const subtotal = f.productSubtotal([
      { qty: 1, unitPrice: 1000 },
      { qty: 1, unitPrice: 550 },
    ]);
    expect(subtotal).toBe(1550);
    const total = f.customerTotal(subtotal, 50, 80);
    expect(total).toBe(1580);
    expect(f.customerDue(total, f.totalPaid([500]))).toEqual({ due: 1080, advance: 0 });
    const profit = f.orderProfit({
      netProductSales: f.netProductSales(subtotal, 50),
      deliveryIncome: 80,
      productCogs: 750,
      directCosts: [110, 30, 50, 20],
    });
    expect(profit).toBe(620);
  });

  it("never creates a negative receivable; overpayment becomes customer advance", () => {
    expect(f.customerDue(1000, 1200)).toEqual({ due: 0, advance: 200 });
  });
});

describe("V2 inventory and cost formulas", () => {
  it("weighted average cost blends old and new stock", () => {
    expect(f.weightedAverageCost(1000, 10, 600, 20)).toBeCloseTo(1600 / 30);
    expect(f.weightedAverageCost(0, 0, 0, 0)).toBe(0);
  });

  it("current stock and COGS use the movement quantities once each", () => {
    const qty = f.currentStock({ opening: 10, purchased: 20, resellableReturned: 2, deliveredSold: 7, otherUsage: 1 });
    expect(qty).toBe(24);
    expect(f.inventoryValue(qty, 50)).toBe(1200);
    expect(f.productCogs(7, 50)).toBe(350);
  });
});

describe("V2 break-even", () => {
  it("rounds break-even quantity up", () => {
    expect(f.breakEvenQuantity(1000, 300)).toEqual({ achievable: true, units: 4 });
    expect(f.breakEvenQuantity(1000, 0.1)).toEqual({ achievable: true, units: 10000 });
  });
  it("reports unachievable instead of dividing by zero or a negative", () => {
    expect(f.breakEvenQuantity(1000, 0)).toEqual({ achievable: false, units: null });
    expect(f.breakEvenQuantity(1000, -5)).toEqual({ achievable: false, units: null });
  });
});

describe("V2 assets and depreciation", () => {
  it("straight-line annual and monthly", () => {
    const annual = f.straightLineAnnual(120000, 0, 5);
    expect(annual).toBe(24000);
    expect(f.straightLineMonthly(annual)).toBe(2000);
    expect(f.straightLineAnnual(1000, 100, 0)).toBe(0);
  });

  it("reducing balance never goes below salvage", () => {
    expect(f.reducingBalanceDepreciation(1000, 0.2, 0)).toBe(200);
    expect(f.reducingBalanceDepreciation(1000, 0.5, 900)).toBe(100);
    expect(f.reducingBalanceDepreciation(900, 0.5, 900)).toBe(0);
  });

  it("NBV and disposal gain or loss", () => {
    const acc = f.accumulatedDepreciation(4000, 1000);
    expect(f.netBookValue(20000, acc)).toBe(15000);
    expect(f.disposalGainLoss(16000, 15000)).toBe(1000);
    expect(f.disposalGainLoss(10000, 15000)).toBe(-5000);
  });
});

describe("V2 DTF", () => {
  it("DTF example: cost 50, price 100, qty 1 gives profit 50", () => {
    const rev = f.dtfSalesRevenue(1, 100);
    const cogs = f.dtfCogs(1, 50);
    expect(f.dtfProfit(rev, cogs)).toBe(50);
  });
  it("current quantity is per size/type and never converted from meters", () => {
    expect(f.dtfCurrentQty({ opening: 5, purchased: 20, productionUsage: 8, directSales: 3 })).toBe(14);
    expect(f.dtfUsageCost(2, 50)).toBe(100);
  });
});

describe("V2 cash, dues and transfers", () => {
  it("courier accounts do not count as available cash", () => {
    expect(
      f.availableCash([
        { kind: "cash", balance: 1000 },
        { kind: "bank", balance: 2000 },
        { kind: "wallet", balance: 500 },
        { kind: "courier", balance: 3000 },
      ]),
    ).toBe(3500);
  });
  it("wallet transfer keeps total cash unchanged", () => {
    const t = f.walletTransfer(1000, 200, 300);
    expect(t).toEqual({ source: 700, destination: 500 });
    expect(t.source + t.destination).toBe(1200);
  });
  it("loan outstanding excludes interest and supplier payable nets payments", () => {
    expect(f.loanOutstanding(10000, 4000)).toBe(6000);
    expect(f.supplierPayable(5000, 2000)).toBe(3000);
  });
});

describe("V2 commission", () => {
  it("three methods and outstanding", () => {
    expect(f.commissionByProfit(620, 10)).toBe(62);
    expect(f.commissionBySales(1500, 5)).toBe(75);
    expect(f.commissionFixed(3, 100)).toBe(300);
    expect(f.commissionOutstanding(300, 120)).toBe(180);
  });
});

describe("V2 valuation and shares", () => {
  it("valuation includes cash, uses NBV, and subtracts liabilities", () => {
    const assets = f.totalAssets({
      cashBankWallet: 10000,
      productInventory: 4000,
      dtfInventory: 500,
      supplies: 300,
      fixedAssetsNbv: 15000,
      receivables: 1000,
    });
    expect(assets).toBe(30800);
    const liabilities = f.totalLiabilities({ supplierPayables: 2000, loans: 3000 });
    const valuation = f.businessValuation(assets, liabilities);
    expect(valuation).toBe(25800);
    expect(f.pricePerShare(valuation, 4)).toBe(6450);
  });

  it("four equal owners own 25% each (4 shares and 8 shares)", () => {
    expect(f.ownershipPct(1, 4)).toBe(25);
    expect(f.ownershipPct(2, 8)).toBe(25);
  });

  it("no shares configured gives no price instead of dividing by zero", () => {
    expect(f.pricePerShare(1000, 0)).toBeNull();
    expect(f.shareValue(2, null)).toBe(0);
  });

  it("opening balances reconcile", () => {
    expect(f.openingDifference(1000, 300, 700)).toBe(0);
    expect(f.openingDifference(1000, 300, 600)).toBe(100);
  });
});

describe("V2 journals balance and match the SQL chart", () => {
  it("delivered order example (Module Connection Map 3.2) balances", () => {
    const lines = j.deliveredOrderJournal({
      productSubtotal: 1550,
      discount: 50,
      deliveryCharge: 80,
      paidNow: 500,
      paidAccount: j.ACCOUNT.cash,
    });
    const dr = lines.reduce((s, l) => s + l.debit, 0);
    const cr = lines.reduce((s, l) => s + l.credit, 0);
    expect(dr).toBe(1630);
    expect(cr).toBe(1630);
    expect(lines.find((l) => l.accountCode === j.ACCOUNT.receivable)?.debit).toBe(1080);
  });

  it("every builder output is balanced", () => {
    const all = [
      j.cogsJournal(750),
      j.customerPaymentJournal(1000, j.ACCOUNT.bkash),
      j.inventoryPurchaseJournal(2000, j.ACCOUNT.supplierPayable),
      j.expenseJournal(500, j.ACCOUNT.cash),
      j.assetPurchaseJournal(30000, j.ACCOUNT.bank),
      j.depreciationJournal(2000),
      j.loanReceivedJournal(10000, j.ACCOUNT.bank),
      j.loanRepaymentJournal(4000, 200, j.ACCOUNT.bank),
      j.walletTransferJournal(1000, j.ACCOUNT.bank, j.ACCOUNT.bkash),
      j.externalCommissionAccrualJournal(300),
      j.externalCommissionPaymentJournal(300, j.ACCOUNT.cash),
      j.dtfUsageJournal(50),
      j.dtfDirectSaleJournal({ revenue: 100, cogs: 50, paidAccount: j.ACCOUNT.cash }),
      j.assetDisposalJournal({ cost: 20000, accumulatedDepreciation: 4000, proceeds: 17000, proceedsAccount: j.ACCOUNT.cash }),
      j.assetDisposalJournal({ cost: 20000, accumulatedDepreciation: 4000, proceeds: 10000, proceedsAccount: j.ACCOUNT.cash }),
    ];
    for (const lines of all) {
      expect(f.isBalanced(lines)).toBe(true);
    }
  });

  it("refuses an unbalanced build (nothing unbalanced can reach the ledger)", () => {
    expect(() => j.dtfDirectSaleJournal({ revenue: 100, cogs: 50, paidAccount: j.ACCOUNT.cash, paid: true })).not.toThrow();
    expect(() => j.walletTransferJournal(0, j.ACCOUNT.bank, j.ACCOUNT.bkash)).toThrow(/does not balance/);
  });

  it("chart in TypeScript matches the seed rows in deploy/v2-ledger-setup.sql", () => {
    const sql = readFileSync(resolve(process.cwd(), "deploy/v2-ledger-setup.sql"), "utf8");
    const seeded = [...sql.matchAll(/\('(\d{4})', '([^']+)', '([a-z_]+)'\)/g)].map((m) => `${m[1]}|${m[2]}|${m[3]}`);
    const ts = j.CHART_OF_ACCOUNTS.map((a) => `${a.code}|${a.name}|${a.type}`);
    expect(seeded.sort()).toEqual(ts.sort());
  });

  it("every account the builders use exists in the chart", () => {
    const codes = new Set(j.CHART_OF_ACCOUNTS.map((a) => a.code));
    for (const code of Object.values(j.ACCOUNT)) expect(codes.has(code)).toBe(true);
  });
});

describe("V2 monthly asset charge", () => {
  it("straight line monthly, capped at salvage", () => {
    const base = { method: "straight_line" as const, cost: 120000, salvage: 0, usefulLifeYears: 5, rate: null };
    expect(f.assetMonthlyCharge({ ...base, accumulated: 0 })).toBe(2000);
    expect(f.assetMonthlyCharge({ ...base, accumulated: 119000 })).toBe(1000);
    expect(f.assetMonthlyCharge({ ...base, accumulated: 120000 })).toBe(0);
  });
  it("reducing balance never goes below salvage", () => {
    const a = { method: "reducing_balance" as const, cost: 1000, salvage: 900, usefulLifeYears: null, rate: 0.5, accumulated: 0 };
    // Annual rate 50% ÷ 12 per month on NBV 1000.
    expect(f.assetMonthlyCharge(a)).toBe(41.67);
    // A very high rate is capped so NBV never drops below salvage (headroom 100).
    expect(f.assetMonthlyCharge({ ...a, rate: 12 })).toBe(100);
    expect(f.assetMonthlyCharge({ ...a, rate: 12, accumulated: 100 })).toBe(0);
  });
});
