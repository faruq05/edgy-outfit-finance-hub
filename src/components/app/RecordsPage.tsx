import type { ReactNode } from "react";
import { useTable, type TableName } from "@/lib/data";
import { CrudPage, type Computed, type Field, type Total } from "./CrudPage";

/** Lists configured elsewhere in the app that a field can pick from. */
export type OptionSource = "wallets" | "expense_categories" | "products" | "shareholders";

type Row = Record<string, unknown> & { id: string };

export function RecordsPage({
  table,
  title,
  subtitle,
  warnings,
  fields,
  defaults = {},
  computed,
  filterKey,
  dateKey,
  optionSources = {},
  validate,
  defaultSort,
  beforeSave,
  rowActions,
  totals,
  extra,
  archive,
  rowFilter,
}: {
  table: TableName;
  title: string;
  subtitle?: string;
  warnings?: import("./WarningPill").WarningKind[];
  fields: Field[];
  defaults?: Record<string, unknown>;
  computed?: Computed<Row>[];
  filterKey?: string;
  dateKey?: string;
  /** Turns a text field into a dropdown of wallets, expense categories or products. */
  optionSources?: Record<string, OptionSource>;
  validate?:
    ((values: Record<string, unknown>, editingId: string | undefined) => string | null) | undefined;
  defaultSort?: { col: string; dir: 1 | -1 } | undefined;
  beforeSave?: ((values: Record<string, unknown>) => Promise<Record<string, unknown>>) | undefined;
  rowActions?: ((row: Row) => ReactNode) | undefined;
  /** Figures added up over the shown records, e.g. total sales. */
  totals?: Total[];
  extra?: ReactNode;
  /** Hides archived records and offers to archive old ones. `dateKey` is the record's date field. */
  archive?: { dateKey: string; label: string } | undefined;
  /** Shows only the records that pass, e.g. real purchases without opening stock rows. */
  rowFilter?: ((row: Record<string, unknown>) => boolean) | undefined;
}) {
  const query = useTable(table);
  const sources = new Set(Object.values(optionSources));
  const wallets = useTable("wallets", sources.has("wallets"));
  const categories = useTable("expense_categories", sources.has("expense_categories"));
  const products = useTable("products", sources.has("products"));
  const holders = useTable("shareholders", sources.has("shareholders"));
  if (query.isPending)
    return <p className="text-muted-foreground">Loading {title.toLowerCase()}…</p>;
  if (query.error)
    return (
      <p className="text-destructive">
        Could not load {title.toLowerCase()}: {query.error.message}
      </p>
    );
  const names: Record<OptionSource, string[]> = {
    wallets: [...(wallets.data ?? [])].sort((a, b) => a.sort - b.sort).map((w) => w.name),
    expense_categories: [...(categories.data ?? [])]
      .sort((a, b) => a.sort - b.sort)
      .map((c) => c.name),
    shareholders: (holders.data ?? []).map((h) => h.name).sort((a, b) => a.localeCompare(b)),
    products: (products.data ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b)),
  };
  const resolved = fields.map((f) => {
    const source = optionSources[f.key];
    if (!source) return f;
    // Products are listed by name first, with the SKU alongside, so either can be used to find one.
    const optionLabels =
      source === "products"
        ? Object.fromEntries((products.data ?? []).filter((p) => p.sku).map((p) => [p.name, `${p.name} (${p.sku})`]))
        : undefined;
    return { ...f, type: "select" as const, options: names[source], ...(optionLabels ? { optionLabels } : {}) };
  });
  // All editable record tables use UUID primary keys; settings have a separate screen.
  const all = query.data.filter(
    (r): r is typeof r & { id: string } => typeof r.id === "string",
  ) as unknown as Row[];
  const unarchived = archive ? all.filter((r) => !r["archived_at"]) : all;
  const rows = rowFilter ? unarchived.filter(rowFilter) : unarchived;
  return (
    <CrudPage
      title={title}
      subtitle={subtitle}
      warnings={warnings}
      table={table}
      rows={rows}
      fields={resolved}
      defaults={defaults}
      computed={computed}
      filterKey={filterKey}
      dateKey={dateKey}
      validate={validate}
      defaultSort={defaultSort}
      beforeSave={beforeSave}
      rowActions={rowActions}
      totals={totals}
      extra={extra}
    />
  );
}

export function HistoryPage({
  table,
  title,
  columns,
}: {
  table: TableName;
  title: string;
  columns: { key: string; label: string }[];
}) {
  const query = useTable(table);
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {query.isPending ? (
        <p>Loading…</p>
      ) : query.error ? (
        <p className="text-destructive">{query.error.message}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    className="border-b border-border p-3 font-medium text-muted-foreground"
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data?.map((row) => (
                <tr key={row.id}>
                  {columns.map((c) => {
                    const value = (row as Record<string, unknown>)[c.key];
                    return (
                      <td key={c.key} className="border-b border-border p-3">
                        {typeof value === "object" && value !== null
                          ? JSON.stringify(value)
                          : String(value ?? "—")}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!query.data?.length && (
            <p className="py-8 text-center text-muted-foreground">No records yet.</p>
          )}
        </div>
      )}
    </section>
  );
}
