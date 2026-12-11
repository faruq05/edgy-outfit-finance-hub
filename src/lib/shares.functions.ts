import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { priceNeedsConfirmation, roundMoney, roundShares, transferProblem } from "./shares";
import { loadSharePosition, requireAdmin, writeSnapshot } from "./shares.server";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");
const text = (max: number) => z.string().trim().max(max).optional();

export type ShareTxInput = z.input<typeof txSchema>;
const txSchema = z.object({
  tx_type: z.enum(["issuance", "transfer"]),
  tx_date: date,
  request_id: z.string().uuid(),
  to_shareholder_id: z.string().uuid().optional(),
  new_name: text(120),
  new_phone: text(40),
  new_email: text(160),
  from_shareholder_id: z.string().uuid().optional(),
  amount: z.number().positive().max(1e12).optional(),
  price_per_share: z.number().min(0).max(1e12).optional(),
  shares: z.number().positive().max(1e12).optional(),
  wallet: text(80),
  investment_type: text(80),
  reference: text(200),
  note: text(1000),
  confirm_price_difference: z.boolean().optional(),
});

async function snapshotAfter(sb: Parameters<typeof writeSnapshot>[0], userId: string, source: string, ref: string | null, note: string | null) {
  try {
    await writeSnapshot(sb, userId, source, ref, note);
    return true;
  } catch (error) {
    console.error("Valuation snapshot failed", error);
    return false;
  }
}

/** Scenario A (new shares, money to the business) or scenario B (transfer, money to the seller). */
export const recordShareTransactionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => txSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    if (!data.to_shareholder_id && !data.new_name) throw new Error("Choose a shareholder or enter the new investor's name.");
    const pos = await loadSharePosition(context.supabase);
    const payload: Record<string, string | number | null> = {
      tx_type: data.tx_type,
      tx_date: data.tx_date,
      request_id: data.request_id,
      to_shareholder_id: data.to_shareholder_id ?? null,
      new_name: data.to_shareholder_id ? null : (data.new_name ?? null),
      new_phone: data.new_phone ?? null,
      new_email: data.new_email ?? null,
      reference: data.reference ?? null,
      note: data.note ?? null,
    };
    if (data.tx_type === "issuance") {
      if (pos.totalShares <= 0) throw new Error("Set up the opening share structure before issuing new shares.");
      if (!data.amount || !data.price_per_share) throw new Error("Enter the investment amount and the issue price.");
      if (priceNeedsConfirmation(data.price_per_share, pos.vps) && !data.confirm_price_difference)
        throw new Error("The issue price differs from the current value per share. Confirm the difference to continue.");
      // Shares are always recalculated here; the browser's figure is only a preview.
      Object.assign(payload, {
        amount: roundMoney(data.amount),
        price_per_share: data.price_per_share,
        shares: roundShares(data.amount / data.price_per_share),
        wallet: data.wallet ?? null,
        investment_type: data.investment_type ?? null,
        pre_money_valuation: roundMoney(pos.valuation.net),
      });
    } else {
      if (!data.from_shareholder_id || !data.shares) throw new Error("Choose the seller and the number of shares.");
      const problem = transferProblem(pos.balances.get(data.from_shareholder_id) ?? 0, data.shares, data.from_shareholder_id === data.to_shareholder_id);
      if (problem) throw new Error(problem);
      Object.assign(payload, {
        from_shareholder_id: data.from_shareholder_id,
        shares: roundShares(data.shares),
        price_per_share: data.price_per_share ?? null,
        pre_money_valuation: roundMoney(pos.valuation.net),
      });
    }
    const { data: id, error } = await context.supabase.rpc("record_share_transaction", { _p: payload });
    if (error) throw new Error(error.message);
    const snapshotSaved = await snapshotAfter(context.supabase, context.userId, data.tx_type, id, null);
    return { id, snapshotSaved };
  });

export const setupOpeningSharesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      tx_date: date,
      rows: z.array(z.object({ shareholder_id: z.string().uuid(), shares: z.number().min(0).max(1e12) })).min(1).max(500),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const rows = data.rows.map((r) => ({ shareholder_id: r.shareholder_id, shares: roundShares(r.shares) }));
    const { data: count, error } = await context.supabase.rpc("setup_opening_shares", { _rows: rows, _date: data.tx_date });
    if (error) throw new Error(error.message);
    const snapshotSaved = await snapshotAfter(context.supabase, context.userId, "opening", null, "Opening share structure");
    return { count, snapshotSaved };
  });

export const reverseShareTransactionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { data: id, error } = await context.supabase.rpc("reverse_share_transaction", { _id: data.id, _reason: data.reason });
    if (error) throw new Error(error.message);
    const snapshotSaved = await snapshotAfter(context.supabase, context.userId, "reversal", id, data.reason);
    return { id, snapshotSaved };
  });

export const saveValuationSnapshotFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ note: z.string().trim().max(500).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    await writeSnapshot(context.supabase, context.userId, "manual", null, data.note || null);
    return { saved: true };
  });
