// Calculated columns for the record pages. All figures come from src/lib/finance.ts,
// so the pages, dashboard and reports always agree.
import { useMemo } from "react";
import { useFinance } from "@/lib/data";
import { productLedger } from "@/lib/breakeven";
import { dueRows, fmt, orderCalcs, productStats, walletCalcs } from "@/lib/finance";
import type { Computed } from "./CrudPage";

type Row = Record<string, unknown> & { id: string };

const money = (label: string, get: (row: Row) => number | null | undefined): Computed<Row> => ({
  label,
  value: (row) => get(row) ?? null,
  render: (row) => {
    const v = get(row);
    return v === null || v === undefined ? "—" : fmt(v);
  },
});

const plain = (
  label: string,
  get: (row: Row) => string | number | null | undefined,
): Computed<Row> => ({
  label,
  value: (row) => get(row) ?? null,
});

export function useOrderColumns(): Computed<Row>[] {
  const { data } = useFinance();
  return useMemo(() => {
    if (!data) return [];
    const byId = new Map(orderCalcs(data).map((r) => [r.order.id, r.calc]));
    return [
      money("Sale", (r) => byId.get(r.id)?.totalSale),
      money("Product cost", (r) => byId.get(r.id)?.productCost),
      money("Profit", (r) => byId.get(r.id)?.profit),
      plain("Profit %", (r) => {
        const c = byId.get(r.id);
        return c ? Math.round(c.profitPct * 1000) / 10 : null;
      }),
      money("Cash received", (r) => byId.get(r.id)?.cashReceived),
      money("Pending cash", (r) => byId.get(r.id)?.pending),
    ];
  }, [data]);
}

export function useProductColumns(): Computed<Row>[] {
  const { data } = useFinance();
  return useMemo(() => {
    if (!data) return [];
    const ledger = new Map(productLedger(data).map((l) => [l.product.id, l]));
    const stats = new Map(productStats(data).map((s) => [s.product.id, s]));
    return [
      plain("Purchased qty", (r) => ledger.get(r.id)?.purchaseQty),
      money("Purchase cost", (r) => ledger.get(r.id)?.purchaseCost),
      money("Avg cost / piece", (r) => ledger.get(r.id)?.avgCost),
      plain("Sold qty", (r) => ledger.get(r.id)?.soldQty),
      money("Sales amount", (r) => ledger.get(r.id)?.salesAmount),
      {
        label: "Remaining stock",
        value: (r) => ledger.get(r.id)?.remainingStock ?? null,
        render: (r) => {
          const l = ledger.get(r.id);
          if (!l) return "—";
          return l.oversold ? (
            <span
              className="text-destructive"
              title="More sold than purchased. Check for a missing purchase."
            >
              {l.remainingStock}
            </span>
          ) : (
            l.remainingStock
          );
        },
      },
      money("Remaining stock cost", (r) => ledger.get(r.id)?.remainingStockCost),
      money("Break-even recovery", (r) => ledger.get(r.id)?.recovery),
      money("Break-even remaining", (r) => ledger.get(r.id)?.breakEvenRemaining),
      {
        label: "Break-even status",
        value: (r) => ledger.get(r.id)?.status ?? null,
        render: (r) => {
          const status = ledger.get(r.id)?.status;
          return (
            <span
              className={
                status === "Break-even Achieved"
                  ? "text-success"
                  : status === "Pending"
                    ? "text-primary"
                    : "text-muted-foreground"
              }
            >
              {status ?? "—"}
            </span>
          );
        },
      },
      money("Profit after break-even", (r) => ledger.get(r.id)?.profit),
      plain("Break-even pieces", (r) => stats.get(r.id)?.breakEvenPieces),
    ];
  }, [data]);
}

export function useWalletColumns(): Computed<Row>[] {
  const { data } = useFinance();
  return useMemo(() => {
    if (!data) return [];
    const byId = new Map(walletCalcs(data).map((w) => [w.wallet.id, w]));
    return [
      money("Money in", (r) => {
        const w = byId.get(r.id);
        return w ? w.salesIn + w.duesIn + w.shareholderIn : null;
      }),
      money("Money out", (r) => {
        const w = byId.get(r.id);
        return w
          ? w.inventoryOut +
              w.accessoriesOut +
              w.assetsOut +
              w.expensesOut +
              w.duesOut +
              w.withdrawals
          : null;
      }),
      money("Balance", (r) => byId.get(r.id)?.balance),
    ];
  }, [data]);
}

export function useDueColumns(): Computed<Row>[] {
  const { data } = useFinance();
  return useMemo(() => {
    if (!data) return [];
    const byId = new Map(dueRows(data.dues, data.settings).map((d) => [d.id, d]));
    return [
      money("Balance", (r) => byId.get(r.id)?.balance),
      plain("Status", (r) => byId.get(r.id)?.status),
    ];
  }, [data]);
}
