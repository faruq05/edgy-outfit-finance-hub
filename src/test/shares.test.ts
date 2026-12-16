import { describe, expect, it } from "vitest";
import type { BusinessSettings, FinanceData, ValuationItem, Wallet } from "@/lib/finance";
import { summary } from "@/lib/finance";
import { businessValuation, netValuation } from "@/lib/valuation";
import { displayPercentages, issuancePreview, ownership, priceNeedsConfirmation, shareBalances, totalIssuedShares, transferProblem, valuePerShare, type LedgerRow } from "@/lib/shares";

const tx = (tx_type: string, to: string | null, shares: number, from: string | null = null, extra: Partial<LedgerRow> = {}): LedgerRow => ({
  tx_type, tx_date: "2027-01-01", from_shareholder_id: from, to_shareholder_id: to, shares, status: "confirmed", reversed_at: null, ...extra,
});
const holders = ["A", "B", "C", "D"].map((id) => ({ id, name: `Shareholder ${id}` }));
const opening = [tx("opening", "A", 400), tx("opening", "B", 300), tx("opening", "C", 200), tx("opening", "D", 100)];

const wallet = (name: string, starting_balance: number): Wallet => ({ id: name, name, sort: 0, starting_balance, correction: 0, created_at: "2027-01-01T00:00:00Z" });
const item = (kind: string, amount: number, extra: Partial<ValuationItem> = {}): ValuationItem => ({
  id: `${kind}-${amount}`, kind, category: kind === "asset" ? "Other business assets" : "Business loans", description: "Item", amount, currency: "BDT",
  effective_date: "2027-01-01", valuation_basis: "Book value", reference: null, note: null, status: "active", created_by: null, updated_by: null,
  created_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z", ...extra,
});
const base = (over: Partial<FinanceData> = {}): FinanceData => ({
  orders: [], products: [], inventory: [], accessories: [], assets: [], expenses: [], dues: [], shareholders: [], capital: [],
  wallets: [wallet("Cash", 100000), wallet("Bank", 200000)],
  settings: { start_month: "2027-01-01", inventory_opening: 0, accessories_opening: 0, assets_opening: 0, receivable_opening: 0, payable_opening: 0, prior_net_profit: 0 } as BusinessSettings,
  valuationItems: [item("asset", 105000)],
  ...over,
});
const on = new Date("2027-06-01T00:00:00Z");

describe("business valuation", () => {
  it("is total assets minus total liabilities (cash 300,000 + asset 105,000 = 405,000)", () => {
    expect(netValuation(705000, 100000)).toBe(605000);
    const v = businessValuation(base(), on);
    expect(v.totalAssets).toBe(405000);
    expect(v.totalLiabilities).toBe(0);
    expect(v.net).toBe(405000);
  });
  it("matches the business value used on the dashboard", () => {
    expect(summary(base(), on).businessValue).toBe(businessValuation(base(), on).net);
  });
  it("ignores void items and items not yet effective, and counts loans as liabilities", () => {
    const d = base({ valuationItems: [item("asset", 105000), item("asset", 9999, { status: "void" }), item("asset", 5000, { effective_date: "2027-12-31" }), item("liability", 20000)] });
    const v = businessValuation(d, on);
    expect(v.totalAssets).toBe(405000);
    expect(v.totalLiabilities).toBe(20000);
    expect(v.net).toBe(385000);
  });
});

describe("share valuation", () => {
  it("divides net valuation by issued shares (605,000 / 1,000 = 605)", () => {
    expect(valuePerShare(605000, totalIssuedShares(opening))).toBe(605);
  });
  it("gives no value per share when no shares are issued", () => {
    expect(valuePerShare(605000, 0)).toBeNull();
  });
  it("a valuation change moves value per share but not shares or ownership", () => {
    const before = ownership(holders, opening, valuePerShare(605000, 1000));
    const after = ownership(holders, opening, valuePerShare(800000, 1000));
    expect(after.map((r) => r.shares)).toEqual(before.map((r) => r.shares));
    expect(after.map((r) => r.pct)).toEqual(before.map((r) => r.pct));
    expect(after[0]!.value).toBe(320000);
  });
});

describe("ownership", () => {
  it("comes from share balances: 400/300/200/100 of 1,000 is 40/30/20/10%", () => {
    const rows = ownership(holders, opening, 605);
    expect(rows.map((r) => r.pct)).toEqual([40, 30, 20, 10]);
    expect(rows.map((r) => r.value)).toEqual([242000, 181500, 121000, 60500]);
  });
  it("displayed percentages always add up to 100", () => {
    const shown = displayPercentages([1, 1, 1]);
    expect(shown).toEqual([33.34, 33.33, 33.33]);
    expect(Math.round(shown.reduce((a, b) => a + b, 0) * 100) / 100).toBe(100);
  });
});

describe("new shares issued (money enters the business)", () => {
  it("25,000 at 100 per share issues 250 shares and keeps the share value at 100", () => {
    const p = issuancePreview({ amount: 25000, price: 100, totalShares: 1000, preMoney: 100000 })!;
    expect(p.newShares).toBe(250);
    expect(p.newTotal).toBe(1250);
    expect(p.postMoney).toBe(125000);
    expect(p.postVps).toBe(100);
    expect(p.investorPct).toBe(20);
    expect(p.priceDifference).toBe(0);
  });
  it("dilutes existing shareholders to 32/24/16/8% with the investor at 20%", () => {
    const rows = ownership([...holders, { id: "N", name: "New investor" }], [...opening, tx("issuance", "N", 250)], 100);
    expect(rows.map((r) => r.pct)).toEqual([32, 24, 16, 8, 20]);
    expect(rows.reduce((a, r) => a + r.displayPct, 0)).toBe(100);
  });
  it("needs confirmation only when the issue price differs from the current value per share", () => {
    expect(priceNeedsConfirmation(100, 100)).toBe(false);
    expect(priceNeedsConfirmation(120, 100)).toBe(true);
    expect(issuancePreview({ amount: 24000, price: 120, totalShares: 1000, preMoney: 100000 })!.priceDifference).toBe(20);
  });
  it("rejects a zero amount or price", () => {
    expect(issuancePreview({ amount: 0, price: 100, totalShares: 1000, preMoney: 100000 })).toBeNull();
    expect(issuancePreview({ amount: 100, price: 0, totalShares: 1000, preMoney: 100000 })).toBeNull();
  });
});

describe("transfer of existing shares (money goes to the seller)", () => {
  const after = [...opening, tx("transfer", "B2", 100, "A")];
  it("moves 100 shares from A without changing issued shares", () => {
    const b = shareBalances(after);
    expect(b.get("A")).toBe(300);
    expect(b.get("B2")).toBe(100);
    expect(totalIssuedShares(after)).toBe(1000);
  });
  it("blocks selling more than the seller owns, and selling to oneself", () => {
    expect(transferProblem(400, 401, false)).toMatch(/enough shares/);
    expect(transferProblem(400, 100, true)).toMatch(/different/);
    expect(transferProblem(400, 400, false)).toBeNull();
  });
});

describe("history", () => {
  it("leaves reversed transactions out today but keeps them for dates before the reversal", () => {
    const rows = [...opening, tx("issuance", "N", 250, null, { tx_date: "2027-02-01", status: "reversed", reversed_at: "2027-03-10T10:00:00Z" }), tx("reversal", null, 250, "N", { tx_date: "2027-03-10" })];
    expect(totalIssuedShares(rows)).toBe(1000);
    expect(totalIssuedShares(rows, "2027-02-15")).toBe(1250);
    expect(totalIssuedShares(rows, "2027-01-15")).toBe(1000);
  });
});
