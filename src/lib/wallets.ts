import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface WalletAccount {
  name: string;
  code: string;
}

/** Used when no wallet row names its ledger account yet. */
export const DEFAULT_WALLETS: WalletAccount[] = [
  { name: "Cash in Hand", code: "1000" },
  { name: "Bank", code: "1010" },
  { name: "bKash", code: "1020" },
  { name: "Nagad", code: "1030" },
  { name: "Rocket", code: "1040" },
];
const SETTLED = new Set(["1000", "1010", "1020", "1030", "1040"]);

/** Wallets that hold settled money, with the ledger account each one posts to (courier COD is not settled). */
export function useWalletAccounts() {
  return useQuery({
    queryKey: ["table", "__wallet_accounts"],
    queryFn: async (): Promise<WalletAccount[]> => {
      const r = await supabase.from("wallets" as never).select("name, ledger_code, sort" as never);
      if (r.error) throw new Error(r.error.message);
      const rows = (
        (r.data ?? []) as unknown as { name: string; ledger_code: string | null; sort: number }[]
      )
        .filter((w) => w.ledger_code && SETTLED.has(w.ledger_code))
        .sort((a, b) => a.sort - b.sort)
        .map((w) => ({ name: w.name, code: w.ledger_code as string }));
      return rows.length ? rows : DEFAULT_WALLETS;
    },
  });
}
