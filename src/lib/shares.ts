// Share ledger maths. Ownership always comes from share balances, never from a typed-in percentage.
import type { Tables } from "@/integrations/supabase/types";

export type ShareTx = Tables<"share_transactions">;
export type LedgerRow = Pick<ShareTx, "tx_type" | "tx_date" | "from_shareholder_id" | "to_shareholder_id" | "shares" | "status" | "reversed_at">;

/** Rounding rules: shares to 4 decimals, money to 2 decimals. */
export const roundShares = (v: number) => Math.round((v + Number.EPSILON) * 1e4) / 1e4;
export const roundMoney = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** A row counts when it is confirmed, or (for a past date) when it was only reversed after that date. */
function counts(t: LedgerRow, asOf?: string) {
  if (t.tx_type === "reversal") return false;
  if (asOf && t.tx_date > asOf) return false;
  if (t.status === "confirmed") return true;
  return Boolean(asOf && t.reversed_at && t.reversed_at.slice(0, 10) > asOf);
}

export function shareBalances(txs: LedgerRow[], asOf?: string) {
  const map = new Map<string, number>();
  const add = (id: string | null, v: number) => {
    if (id) map.set(id, roundShares((map.get(id) ?? 0) + v));
  };
  for (const t of txs) {
    if (!counts(t, asOf)) continue;
    add(t.to_shareholder_id, Number(t.shares));
    add(t.from_shareholder_id, -Number(t.shares));
  }
  return map;
}

export function totalIssuedShares(txs: LedgerRow[], asOf?: string) {
  return roundShares(
    txs.filter((t) => counts(t, asOf) && (t.tx_type === "opening" || t.tx_type === "issuance")).reduce((a, t) => a + Number(t.shares), 0),
  );
}

/** Null when no shares are issued: never divide by zero. */
export function valuePerShare(netValuation: number, totalShares: number): number | null {
  return totalShares > 0 ? netValuation / totalShares : null;
}

/** Percentages rounded to 2 decimals that still add up to exactly 100 (largest-remainder method). */
export function displayPercentages(shares: number[]): number[] {
  const total = shares.reduce((a, b) => a + b, 0);
  if (total <= 0) return shares.map(() => 0);
  const exact = shares.map((s) => (s / total) * 10000);
  const floors = exact.map(Math.floor);
  let left = 10000 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  for (const o of order) {
    if (left <= 0) break;
    if (shares[o.i]! > 0) {
      floors[o.i]! += 1;
      left -= 1;
    }
  }
  return floors.map((f) => f / 100);
}

export interface OwnershipRow {
  id: string;
  name: string;
  shares: number;
  /** Exact percentage for calculations. */
  pct: number;
  /** Rounded percentage for display; rows add up to 100. */
  displayPct: number;
  value: number | null;
}

export function ownership(holders: { id: string; name: string }[], txs: LedgerRow[], vps: number | null, asOf?: string): OwnershipRow[] {
  const bal = shareBalances(txs, asOf);
  const total = totalIssuedShares(txs, asOf);
  const shares = holders.map((h) => bal.get(h.id) ?? 0);
  const display = displayPercentages(shares);
  return holders.map((h, i) => ({
    id: h.id,
    name: h.name,
    shares: shares[i]!,
    pct: total > 0 ? (shares[i]! / total) * 100 : 0,
    displayPct: display[i]!,
    value: vps === null ? null : roundMoney(shares[i]! * vps),
  }));
}

/** Scenario A: money enters the business and new shares are issued. */
export function issuancePreview(input: { amount: number; price: number; totalShares: number; preMoney: number }) {
  if (!(input.amount > 0) || !(input.price > 0)) return null;
  const newShares = roundShares(input.amount / input.price);
  if (newShares <= 0) return null;
  const newTotal = roundShares(input.totalShares + newShares);
  const postMoney = input.preMoney + input.amount;
  const currentVps = valuePerShare(input.preMoney, input.totalShares);
  return {
    newShares,
    newTotal,
    postMoney,
    postVps: postMoney / newTotal,
    investorPct: (newShares / newTotal) * 100,
    currentVps,
    priceDifference: currentVps === null ? null : roundMoney(input.price - currentVps),
  };
}

/** True when the agreed issue price is not the current estimated value per share (needs explicit confirmation). */
export function priceNeedsConfirmation(price: number, currentVps: number | null) {
  return currentVps === null || Math.abs(price - currentVps) > 0.005;
}

/** Scenario B: returns a reason when a transfer is not allowed, otherwise null. */
export function transferProblem(sellerBalance: number, shares: number, sameParty: boolean): string | null {
  if (sameParty) return "Seller and buyer must be different.";
  if (!(shares > 0)) return "The number of shares must be greater than zero.";
  if (roundShares(shares) > sellerBalance) return "The seller does not own enough shares for this transfer.";
  return null;
}

export const TX_LABEL: Record<string, string> = {
  opening: "Opening shares",
  issuance: "New shares issued (money to the business)",
  transfer: "Transfer of existing shares (money to the seller)",
  reversal: "Reversal",
};
