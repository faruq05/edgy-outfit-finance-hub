import { useMemo, useState } from "react";
import { lovable } from "@/integrations/lovable-client";
import { Input } from "@/components/ui/input";
import { useMyRoles, useTable } from "@/lib/data";
import { NativeSelect } from "./CrudPage";

const LABEL: Record<string, string> = { INSERT: "Added", UPDATE: "Changed", DELETE: "Deleted" };

/** Who changed what and when. Filled by database triggers, so every change is recorded however it was made. */
export function ActivityPage() {
  const roles = useMyRoles();
  const { data: session } = lovable.auth.useSession();
  const admin = Boolean(roles.data?.some((r) => r.user_id === session?.user.id && r.role === "admin"));
  const log = useTable("activity_log", admin);
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...(log.data ?? [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .filter((r) => (!action || r.action === action) && (!needle || `${r.actor_email ?? ""} ${r.table_name} ${r.record_id ?? ""}`.toLowerCase().includes(needle)))
      .slice(0, 500);
  }, [log.data, q, action]);
  if (roles.isPending) return <p className="text-muted-foreground">Loading…</p>;
  if (!admin) return <p className="text-sm text-muted-foreground">Only administrators can view the activity log.</p>;
  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity log</h1>
        <p className="text-sm text-muted-foreground">The latest 500 changes to business records, with who made them. Open a row to see the values.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Search person, table or record…" value={q} onChange={(e) => setQ(e.target.value)} />
        <NativeSelect value={action} onChange={(e) => setAction(e.target.value)} aria-label="Filter by action">
          <option value="">All actions</option>
          {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </NativeSelect>
      </div>
      {log.error ? (
        <p className="text-destructive">Could not load the activity log: {log.error.message}. The activity log tables may not be set up yet.</p>
      ) : log.isPending ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {rows.map((r) => (
            <details key={r.id} className="p-3 text-sm">
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1">
                <span className="w-40 text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
                <span className="font-medium">{LABEL[r.action] ?? r.action}</span>
                <span>{r.table_name.replace(/_/g, " ")}</span>
                <span className="text-muted-foreground">{r.actor_email ?? "system"}</span>
              </summary>
              <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-secondary p-3 text-xs">{JSON.stringify({ before: r.old_data, after: r.new_data }, null, 2)}</pre>
            </details>
          ))}
          {rows.length === 0 && <p className="p-10 text-center text-muted-foreground">No activity recorded yet.</p>}
        </div>
      )}
    </section>
  );
}
