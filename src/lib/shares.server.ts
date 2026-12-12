// Server-side source of truth for valuation and share figures. Never trust figures sent by the browser.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type { FinanceData } from "./finance";
import { businessValuation } from "./valuation";
import { ownership, roundMoney, shareBalances, totalIssuedShares, valuePerShare, type ShareTx } from "./shares";

type Client = SupabaseClient<Database>;
type Table = keyof Database["public"]["Tables"];

async function all(sb: Client, table: Table) {
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select("*").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out as never[];
}

export async function loadSharePosition(sb: Client) {
  const tables = ["orders", "products", "inventory_purchases", "accessory_purchases", "asset_purchases", "expenses", "dues", "shareholders", "capital_log", "wallets", "business_settings", "valuation_items", "share_transactions"] as const;
  const r = await Promise.all(tables.map((t) => all(sb, t)));
  const finance: FinanceData = {
    orders: r[0]!, products: r[1]!, inventory: r[2]!, accessories: r[3]!, assets: r[4]!, expenses: r[5]!, dues: r[6]!,
    shareholders: r[7]!, capital: r[8]!, wallets: r[9]!, settings: (r[10]![0] ?? null) as FinanceData["settings"], valuationItems: r[11]!,
  };
  const txs = r[12] as ShareTx[];
  const valuation = businessValuation(finance);
  const totalShares = totalIssuedShares(txs);
  const vps = valuePerShare(valuation.net, totalShares);
  return { finance, txs, valuation, totalShares, vps, balances: shareBalances(txs), ownership: ownership(finance.shareholders, txs, vps) };
}

/** Saves one history row. Called after a verified administrator action or by the monthly scheduled job (userId null), never on page load. */
export async function writeSnapshot(sb: Client, userId: string | null, source: string, sourceRef: string | null, note: string | null) {
  const p = await loadSharePosition(sb);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("valuation_snapshots").insert({
    method: p.valuation.method,
    total_assets: roundMoney(p.valuation.totalAssets),
    total_liabilities: roundMoney(p.valuation.totalLiabilities),
    net_valuation: roundMoney(p.valuation.net),
    total_shares: p.totalShares,
    value_per_share: p.vps === null ? null : Math.round(p.vps * 1e4) / 1e4,
    breakdown: p.valuation.lines as unknown as NonNullable<Json>,
    ownership: p.ownership.filter((o) => o.shares > 0) as unknown as NonNullable<Json>,
    source,
    source_ref: sourceRef,
    note,
    created_by: userId,
  });
  if (error) throw new Error(error.message);
}

export async function requireAdmin(sb: Client, userId: string) {
  const { data, error } = await sb.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || !data) throw new Error("Only administrators can do this.");
}
