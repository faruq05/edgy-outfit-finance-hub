import { useQueryClient } from "@tanstack/react-query";
import { Archive } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { archiveBlockReason } from "@/lib/archive";
import type { TableName } from "@/lib/data";

export type ArchiveTable = "orders" | "inventory_purchases" | "accessory_purchases" | "asset_purchases";
type Row = Record<string, unknown> & { id: string };

const reasonFor = (row: Row, dateKey: string) =>
  archiveBlockReason({ date: row[dateKey] as string | null, status: row["status"] as string | null | undefined, archived_at: row["archived_at"] as string | null });

async function setArchived(table: ArchiveTable, ids: string[], value: string | null) {
  // The database enforces the one-month rule too, so a stale screen cannot bypass it.
  const { error } = await supabase.from(table as TableName).update({ archived_at: value } as never).in("id" as never, ids as never);
  if (error) throw new Error(error.message);
}

export function ArchiveRowButton({ table, row, dateKey }: { table: ArchiveTable; row: Row; dateKey: string }) {
  const qc = useQueryClient();
  if (reasonFor(row, dateKey)) return null;
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label="Archive"
      title="Archive this record. It stays in all totals and can be restored from the Archive page."
      onClick={async () => {
        try {
          await setArchived(table, [row.id], new Date().toISOString());
          await qc.invalidateQueries({ queryKey: ["table"] });
          toast.success("Archived");
        } catch (e) {
          toast.error((e as Error).message);
        }
      }}
    >
      <Archive className="size-4" />
    </Button>
  );
}

/** Archives every record that is old enough, in one go. */
export function ArchiveOldButton({ table, rows, dateKey, label }: { table: ArchiveTable; rows: Row[]; dateKey: string; label: string }) {
  const qc = useQueryClient();
  const eligible = rows.filter((r) => !reasonFor(r, dateKey));
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        size="sm"
        variant="secondary"
        disabled={eligible.length === 0}
        onClick={async () => {
          if (!confirm(`Archive ${eligible.length} ${label} older than a month? They stay in all totals and can be restored from the Archive page.`)) return;
          try {
            await setArchived(table, eligible.map((r) => r.id), new Date().toISOString());
            await qc.invalidateQueries({ queryKey: ["table"] });
            toast.success(`Archived ${eligible.length}`);
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}
      >
        <Archive className="size-4" /> Archive old {label}{eligible.length ? ` (${eligible.length})` : ""}
      </Button>
      <span className="text-xs text-muted-foreground">Only records more than 30 days old can be archived.</span>
    </div>
  );
}

export { setArchived };
