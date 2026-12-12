import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { Plus, Download, Trash2, Pencil, Search, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useSave, useRemove, type TableName } from "@/lib/data";
import { toCSV, download } from "@/lib/export";
import { ImageInput, ImageThumb } from "./StoredImage";

export type FieldType = "text" | "number" | "date" | "select" | "bool" | "textarea" | "image";
export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  /** Text shown for an option when it differs from the saved value, e.g. "SKU · name". */
  optionLabels?: Record<string, string>;
  required?: boolean;
  hideInTable?: boolean;
  /** Saved with the record but never shown, e.g. the product id behind a chosen product name. */
  hidden?: boolean;
  /** Only used while filling in the form (not saved, not in the table or CSV). */
  transient?: boolean;
  bulk?: boolean;
  /** Extra values to fill in when this field changes, e.g. a product's selling price. */
  autofill?: (value: unknown, row: Record<string, unknown>) => Record<string, unknown> | undefined;
}
export interface Computed<R> {
  label: string;
  value: (row: R) => string | number | null;
  render?: (row: R) => ReactNode;
}

type Row = Record<string, unknown> & { id: string };

export function NativeSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={"h-9 rounded-md border border-input bg-secondary px-2 text-sm text-foreground " + (props.className ?? "")}
    />
  );
}

export function CrudPage<R extends Row>({
  title,
  subtitle,
  table,
  rows,
  fields,
  computed = [],
  dateKey,
  filterKey,
  defaults = {},
  canDelete = true,
  extra,
  validate,
  defaultSort,
  beforeSave,
  rowActions,
}: {
  title: string;
  subtitle?: string | undefined;
  table: TableName;
  rows: R[];
  fields: Field[];
  computed?: Computed<R>[] | undefined;
  dateKey?: string | undefined;
  filterKey?: string | undefined;
  defaults?: Record<string, unknown> | undefined;
  canDelete?: boolean;
  /** Return a message to block saving, or null to allow it. */
  validate?: ((values: Record<string, unknown>, editingId: string | undefined) => string | null) | undefined;
  defaultSort?: { col: string; dir: 1 | -1 } | undefined;
  /** Runs just before saving; may create related records and must return the values to store. */
  beforeSave?: ((values: Record<string, unknown>) => Promise<Record<string, unknown>>) | undefined;
  /** Extra buttons for each row, shown next to edit and delete. */
  rowActions?: ((row: R) => ReactNode) | undefined;
  extra?: ReactNode;
}) {
  const save = useSave(table);
  const remove = useRemove(table);
  const [q, setQ] = useState("");
  // Global search links here with ?q=… so the matching record is already filtered.
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  useEffect(() => {
    const initial = new URLSearchParams(searchStr).get("q");
    if (initial) setQ(initial);
  }, [searchStr]);
  const [filter, setFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 }>(defaultSort ?? { col: dateKey ?? fields[0]?.key ?? "", dir: -1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [bulkField, setBulkField] = useState("");
  const [bulkValue, setBulkValue] = useState("");

  const tableFields = fields.filter((f) => !f.hideInTable && !f.hidden && !f.transient);
  const filterField = fields.find((f) => f.key === filterKey);
  const bulkFields = fields.filter((f) => f.bulk);

  const cell = (r: R, key: string): string | number | null => {
    const c = computed.find((x) => x.label === key);
    if (c) return c.value(r);
    const v = r[key];
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return (v as string | number | null) ?? null;
  };

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (needle && !fields.some((f) => String(r[f.key] ?? "").toLowerCase().includes(needle))) return false;
      if (filter && filterKey && String(r[filterKey] ?? "") !== filter) return false;
      if (dateKey && from && String(r[dateKey] ?? "") < from) return false;
      if (dateKey && to && String(r[dateKey] ?? "") > to) return false;
      return true;
    });
    out = [...out].sort((a, b) => {
      const av = cell(a, sort.col);
      const bv = cell(b, sort.col);
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sort.dir;
      return String(av ?? "").localeCompare(String(bv ?? "")) * sort.dir;
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, filter, from, to, sort]);

  const headers = [...tableFields.map((f) => f.label), ...computed.map((c) => c.label)];
  const exportCsv = () => {
    // The CSV keeps every field, including ones hidden from the on-screen table.
    const csvHeaders = [...fields.filter((f) => !f.hidden && !f.transient && f.type !== "image").map((f) => f.label), ...computed.map((c) => c.label)];
    const data = visible.map((r) => [...fields.filter((f) => !f.hidden && !f.transient && f.type !== "image").map((f) => cell(r, f.key)), ...computed.map((c) => c.value(r))]);
    download(`${table}-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(csvHeaders, data));
  };

  const submit = async () => {
    if (!editing) return;
    const values: Record<string, unknown> = {};
    for (const f of fields) {
      let v = editing[f.key];
      if (f.type === "number") v = v === "" || v === undefined || v === null ? null : Number(v);
      else if (f.type === "bool") v = Boolean(v);
      else if (v === "" || v === undefined) v = null;
      if (f.required && (v === null || v === "")) {
        toast.error(`${f.label} is required`);
        return;
      }
      if (f.type === "number" && v !== null && Number.isNaN(v)) {
        toast.error(`${f.label} must be a number`);
        return;
      }
      values[f.key] = v;
    }
    const problem = validate?.(values, editing["id"] as string | undefined);
    if (problem) {
      toast.error(problem);
      return;
    }
    try {
      await save.mutateAsync({ id: editing["id"] as string | undefined, values: beforeSave ? await beforeSave(values) : values });
      toast.success("Saved");
      setEditing(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const del = async (ids: string[]) => {
    if (!confirm(`Delete ${ids.length} record(s)?`)) return;
    try {
      await remove.mutateAsync(ids);
      setSelected(new Set());
      toast.success("Deleted");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const applyBulk = async () => {
    const f = fields.find((x) => x.key === bulkField);
    if (!f) return;
    const value = f.type === "bool" ? bulkValue === "Yes" : bulkValue;
    try {
      for (const id of selected) await save.mutateAsync({ id, values: { [f.key]: value } });
      toast.success(`Updated ${selected.size} record(s)`);
      setSelected(new Set());
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const toggleAll = () =>
    setSelected(selected.size === visible.length ? new Set() : new Set(visible.map((r) => r.id)));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={exportCsv}>
            <Download className="size-4" /> CSV
          </Button>
          <Button onClick={() => setEditing({ ...defaults })}>
            <Plus className="size-4" /> Add
          </Button>
        </div>
      </div>
      {extra}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {filterField && (
          <NativeSelect value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={`Filter by ${filterField.label}`}>
            <option value="">All {filterField.label}</option>
            {(filterField.options ?? []).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </NativeSelect>
        )}
        {dateKey && (
          <>
            <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
            <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          </>
        )}
      </div>
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-card p-2 text-sm">
          <span className="px-2">{selected.size} selected</span>
          {bulkFields.length > 0 && (
            <>
              <NativeSelect value={bulkField} onChange={(e) => { setBulkField(e.target.value); setBulkValue(""); }}>
                <option value="">Bulk edit field…</option>
                {bulkFields.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
              </NativeSelect>
              {bulkField && (
                <NativeSelect value={bulkValue} onChange={(e) => setBulkValue(e.target.value)}>
                  <option value="">Choose…</option>
                  {(fields.find((f) => f.key === bulkField)?.type === "bool" ? ["Yes", "No"] : fields.find((f) => f.key === bulkField)?.options ?? []).map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </NativeSelect>
              )}
              <Button size="sm" disabled={!bulkField || !bulkValue} onClick={applyBulk}>Apply</Button>
            </>
          )}
          {canDelete && (
            <Button size="sm" variant="destructive" onClick={() => del([...selected])}>
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="w-8 p-3">
                <input type="checkbox" aria-label="Select all" checked={visible.length > 0 && selected.size === visible.length} onChange={toggleAll} className="accent-primary" />
              </th>
              {[...tableFields.map((f) => ({ k: f.key, l: f.label })), ...computed.map((c) => ({ k: c.label, l: c.label }))].map((h) => (
                <th key={h.k} className="whitespace-nowrap p-3 font-medium">
                  <button className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort({ col: h.k, dir: sort.col === h.k ? (sort.dir === 1 ? -1 : 1) : 1 })}>
                    {h.l} <ArrowUpDown className="size-3" />
                  </button>
                </th>
              ))}
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={headers.length + 2} className="p-10 text-center text-muted-foreground">
                  No records yet. Add one or import your Excel workbook.
                </td>
              </tr>
            )}
            {visible.map((r) => (
              <tr key={r.id} className="border-b border-border/60 last:border-0 hover:bg-accent/40">
                <td className="p-3">
                  <input type="checkbox" aria-label="Select row" className="accent-primary" checked={selected.has(r.id)} onChange={() => {
                    const s = new Set(selected);
                    if (s.has(r.id)) s.delete(r.id); else s.add(r.id);
                    setSelected(s);
                  }} />
                </td>
                {tableFields.map((f) => (
                  <td key={f.key} className="max-w-56 truncate whitespace-nowrap p-3">
                    {f.type === "image" ? <ImageThumb path={r[f.key]} alt={String(r["name"] ?? f.label)} /> : f.type === "number" && typeof r[f.key] === "number" ? Number(r[f.key]).toLocaleString() : String(cell(r, f.key) ?? "—")}
                  </td>
                ))}
                {computed.map((c) => (
                  <td key={c.label} className="whitespace-nowrap p-3">{c.render ? c.render(r) : String(c.value(r) ?? "—")}</td>
                ))}
                <td className="whitespace-nowrap p-3 text-right">
                  {rowActions?.(r)}
                  <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing({ ...r })}>
                    <Pencil className="size-4" />
                  </Button>
                  {canDelete && (
                    <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => del([r.id])}>
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{visible.length} of {rows.length} records</p>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.["id"] ? "Edit" : "Add"} {title.toLowerCase()}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.filter((f) => !f.hidden).map((f) => {
              const v = editing?.[f.key];
              const set = (val: unknown) => setEditing((e) => {
                const next = { ...(e ?? {}), [f.key]: val };
                return { ...next, ...(f.autofill?.(val, next) ?? {}) };
              });
              // Keep a saved value selectable even if it is no longer in the configured list.
              const options = [...(f.options ?? [])];
              if (f.type === "select" && typeof v === "string" && v !== "" && !options.includes(v)) options.push(v);
              // An image field holds buttons, so it cannot sit inside a label.
              const Wrap = f.type === "image" ? "div" : "label";
              return (
                <Wrap key={f.key} className={"grid gap-1 text-sm " + (f.type === "textarea" || f.type === "image" ? "sm:col-span-2" : "")}>
                  <span className="text-muted-foreground">{f.label}{f.required && " *"}</span>
                  {f.type === "image" ? (
                    <ImageInput value={v} onChange={set} alt={String(editing?.["name"] ?? f.label)} />
                  ) : f.type === "select" ? (
                    <NativeSelect value={String(v ?? "")} onChange={(e) => set(e.target.value)}>
                      <option value="">—</option>
                      {options.map((o) => (
                        <option key={o} value={o}>{f.optionLabels?.[o] ?? o}</option>
                      ))}
                    </NativeSelect>
                  ) : f.type === "bool" ? (
                    <NativeSelect value={v ? "Yes" : "No"} onChange={(e) => set(e.target.value === "Yes")}>
                      <option>Yes</option>
                      <option>No</option>
                    </NativeSelect>
                  ) : f.type === "textarea" ? (
                    <textarea className="min-h-20 rounded-md border border-input bg-secondary p-2" value={String(v ?? "")} onChange={(e) => set(e.target.value)} />
                  ) : (
                    <Input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} step="any" value={v === null || v === undefined ? "" : String(v)} onChange={(e) => set(e.target.value)} />
                  )}
                </Wrap>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={submit} disabled={save.isPending}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: "accent" | "danger" | "success" }) {
  const color = tone === "accent" ? "text-primary" : tone === "danger" ? "text-destructive" : tone === "success" ? "text-success" : "text-foreground";
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={"mt-1 text-xl font-semibold " + color}>{value}</div>
    </div>
  );
}

export const today = () => new Date().toISOString().slice(0, 10);
