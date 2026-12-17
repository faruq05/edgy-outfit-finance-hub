import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type TableName = keyof Database["public"]["Tables"];

async function fetchAll(table: TableName) {
  const out: Record<string, unknown>[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase.from(table).select("*").range(from, from + page - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < page) break;
  }
  return out;
}

export function useTable<T extends TableName>(table: T, enabled = true) {
  return useQuery({
    queryKey: ["table", table],
    enabled,
    queryFn: async () => (await fetchAll(table)) as unknown as Database["public"]["Tables"][T]["Row"][],
  });
}

const NOT_ALLOWED = "Only administrators can make this change.";

/** Turns database refusals into plain messages. */
export function saveErrorMessage(error: { code?: string; message: string }) {
  if (error.code === "23505") return "A record with the same key already exists (duplicate).";
  if (error.code === "42501") return NOT_ALLOWED;
  return error.message;
}

export function useSave(table: TableName) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string | undefined; values: Record<string, unknown> }) => {
      if (id) {
        // Row security hides rows a person may not edit, so an update can "succeed" on nothing; check it landed.
        const { data, error } = await supabase.from(table).update(values as never).eq("id" as never, id as never).select("id");
        if (error) throw new Error(saveErrorMessage(error));
        if (!data?.length) throw new Error(`${NOT_ALLOWED} Nothing was saved.`);
        return;
      }
      const { error } = await supabase.from(table).insert(values as never);
      if (error) throw new Error(saveErrorMessage(error));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["table"] }),
  });
}

export function useRemove(table: TableName) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase.from(table).delete().in("id" as never, ids as never).select("id");
      if (error) throw new Error(saveErrorMessage(error));
      if (ids.length && !data?.length) throw new Error(`${NOT_ALLOWED} Nothing was deleted.`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["table"] }),
  });
}

export function useMyRoles() {
  return useQuery({
    queryKey: ["my-roles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_roles").select("role, user_id");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}
