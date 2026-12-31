// V3 data layer: reads from tables/views, writes only through the database's posting functions (RPC).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMyRoles } from "@/lib/data";
import { useSession } from "@/lib/auth";

export const money = (v: unknown) => {
  const n = Number(v ?? 0);
  return (n < 0 ? "-৳" : "৳") + Math.abs(Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
};
export const num = (v: unknown) => Number(v ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Today in Dhaka, so the date changes at midnight there and not at 6 AM. */
export const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);
export type Row = any;

type Q = { order?: string; asc?: boolean; eq?: Record<string, unknown>; select?: string };

/** Reads every row of a table or view (paged), newest first by default. */
export function useRows<T = Row>(source: string, q: Q = {}) {
  return useQuery({
    queryKey: ["v3", source, q],
    queryFn: async () => {
      const out: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        let query: any = supabase.from(source as never).select(q.select ?? "*");
        for (const [k, v] of Object.entries(q.eq ?? {})) query = query.eq(k, v);
        if (q.order) query = query.order(q.order, { ascending: q.asc ?? false });
        const { data, error } = await query.range(from, from + 999);
        if (error) throw new Error(error.message);
        out.push(...((data ?? []) as unknown[]));
        if (!data || data.length < 1000) break;
      }
      return out as T[];
    },
  });
}

export function useRpcQuery<T = any>(name: string, args: Record<string, unknown> = {}) {
  return useQuery({
    queryKey: ["v3", "rpc", name, args],
    queryFn: async () => {
      const { data, error } = await supabase.rpc(name as never, args as never);
      if (error) throw new Error(error.message);
      return data as T;
    },
  });
}

/** Calls a posting function, refreshes every V3 query, and reports plain errors. */
export function useRpc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ fn, args }: { fn: string; args?: Record<string, unknown> }) => {
      const { data, error } = await supabase.rpc(fn as never, (args ?? {}) as never);
      if (error?.code === "PGRST202") throw new Error("The database update for this screen has not been run yet. Run deploy/v3/09-client-review.sql in the Supabase SQL editor.");
      if (error) throw new Error(error.message.replace(/^.*?(Not allowed|ERROR:)\s*/i, "$1"));
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["v3"] }),
  });
}

/** `run("post_transfer", {...}, "Transfer saved")` resolves true when saved, false after showing the error. */
export function useRun() {
  const m = useRpc();
  return async (fn: string, args: Record<string, unknown>, ok?: string) => {
    try {
      const r = await m.mutateAsync({ fn, args });
      if (ok) toast.success(ok);
      return { ok: true as const, data: r };
    } catch (e) {
      toast.error((e as Error).message);
      return { ok: false as const, data: null };
    }
  };
}

/** Saves a plain master-data row (customers, suppliers, items, wallets, settings...). */
export function useSaveRow(table: string) {
  const qc = useQueryClient();
  return async (id: string | undefined, values: Record<string, unknown>) => {
    const r: any = id
      ? await supabase.from(table as never).update(values as never).eq("id" as never, id as never).select("id")
      : await supabase.from(table as never).insert(values as never).select("id");
    if (r.error) { toast.error(r.error.code === "23505" ? "That name or SKU already exists." : r.error.code === "42501" ? "Only administrators can make this change." : r.error.message); return false; }
    if (id && !r.data?.length) { toast.error("Nothing was saved: you may not have permission."); return false; }
    await qc.invalidateQueries({ queryKey: ["v3"] });
    toast.success("Saved");
    return true;
  };
}

export function useIsAdmin() {
  const { data: session } = useSession();
  const roles = useMyRoles();
  return (roles.data ?? []).some((r) => r.user_id === session?.user.id && r.role === "admin");
}
