import { useTable, type TableName } from "@/lib/data";
import { CrudPage, type Field } from "./CrudPage";

export function RecordsPage({ table, title, fields, defaults = {} }: {
  table: TableName;
  title: string;
  fields: Field[];
  defaults?: Record<string, unknown>;
}) {
  const query = useTable(table);
  if (query.isPending) return <p className="text-muted-foreground">Loading {title.toLowerCase()}…</p>;
  if (query.error) return <p className="text-destructive">Could not load {title.toLowerCase()}: {query.error.message}</p>;
  // All editable record tables use UUID primary keys; settings have a separate screen.
  const rows = query.data.filter((r): r is typeof r & { id: string } => typeof r.id === "string");
  return <CrudPage title={title} table={table} rows={rows} fields={fields} defaults={defaults} />;
}

export function HistoryPage({ table, title, columns }: { table: TableName; title: string; columns: { key: string; label: string }[] }) {
  const query = useTable(table);
  return <section className="space-y-5">
    <h1 className="text-2xl font-semibold">{title}</h1>
    {query.isPending ? <p>Loading…</p> : query.error ? <p className="text-destructive">{query.error.message}</p> : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>{columns.map((c) => <th key={c.key} className="border-b border-border p-3 font-medium text-muted-foreground">{c.label}</th>)}</tr></thead>
          <tbody>{query.data?.map((row) => <tr key={row.id}>{columns.map((c) => {
            const value = (row as Record<string, unknown>)[c.key];
            return <td key={c.key} className="border-b border-border p-3">{typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "—")}</td>;
          })}</tr>)}</tbody>
        </table>
        {!query.data?.length && <p className="py-8 text-center text-muted-foreground">No records yet.</p>}
      </div>
    )}
  </section>;
}
