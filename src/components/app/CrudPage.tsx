import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Plus, Download, Trash2, Pencil, Search, ArrowUpDown, LayoutGrid, Rows3, ChevronDown, Check, Inbox, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageInput, ImageThumb } from "./StoredImage";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useSave, useRemove, type TableName } from "@/lib/data";
import { toCSV, download } from "@/lib/export";
import { presetRange, toneFor, TONE_CLASSES, type DatePreset, type Tone } from "@/lib/tone";
import { cn } from "@/lib/utils";
import { WarningPills, type WarningKind } from "./WarningPill";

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
  /** Can be changed for many records at once, and with one click on its pill. */
  bulk?: boolean;
  /** Extra values to fill in when this field changes, e.g. a product's selling price. */
  autofill?: (value: unknown, row: Record<string, unknown>) => Record<string, unknown> | undefined;
  /** Shown but not typed into, e.g. a total worked out from other fields. */
  readOnly?: boolean;
  /** Fills a form-only value from a saved record when it is opened for editing. */
  derive?: (row: Record<string, unknown>) => unknown;
}
export interface Computed<R> {
  label: string;
  value: (row: R) => string | number | null;
  render?: (row: R) => ReactNode;
}
/** A figure added up over the records currently shown, e.g. total sales. */
export interface Total {
  /** A number field's key or a calculated column's label. */
  key: string;
  label?: string;
  money?: boolean;
}

type Row = Record<string, unknown> & { id: string };
type View = "table" | "cards";
const PAGE = 60;

export function NativeSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={"h-9 rounded-md border border-input bg-secondary px-2 text-sm text-foreground " + (props.className ?? "")}
    />
  );
}

/** A small coloured label for a status, e.g. Delivered (green) or Pending (amber). */
export function Pill({ children, tone, className }: { children: ReactNode; tone?: Tone; className?: string }) {
  const t = tone ?? toneFor(typeof children === "string" ? children : "");
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium", TONE_CLASSES[t], className)}>
      {children}
    </span>
  );
}

const money = (v: number) => "৳" + Math.round(v).toLocaleString("en-US");

export function CrudPage<R extends Row>({
  title,
  subtitle,
  warnings,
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
  totals = [],
}: {
  title: string;
  subtitle?: string | undefined;
  warnings?: WarningKind[] | undefined;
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
  /** Figures added up over the shown records and displayed above the list. */
  totals?: Total[] | undefined;
}) {
  const save = useSave(table);
  const remove = useRemove(table);
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  // Global search links here with ?q=… so the matching record is already filtered,
  // and the dashboard's quick-add buttons link with ?new=<table> to open the form.
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });
  useEffect(() => {
    const params = new URLSearchParams(searchStr);
    const initial = params.get("q");
    if (initial) setQ(initial);
    if (params.get("new") === table) setEditing({ ...defaults });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchStr]);
  const [filter, setFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 }>(defaultSort ?? { col: dateKey ?? fields[0]?.key ?? "", dir: -1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [bulkField, setBulkField] = useState("");
  const [bulkValue, setBulkValue] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [view, setViewState] = useState<View>("table");

  // Remember each page's view; phones start with cards because wide tables scroll sideways.
  useEffect(() => {
    const saved = window.localStorage.getItem(`view:${table}:${title}`);
    if (saved === "table" || saved === "cards") setViewState(saved);
    else if (window.innerWidth < 768) setViewState("cards");
  }, [table, title]);
  const setView = (v: View) => {
    setViewState(v);
    window.localStorage.setItem(`view:${table}:${title}`, v);
  };

  // "/" jumps to search and "n" adds a record, unless you are typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      if (document.querySelector("[role=dialog]")) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "n") {
        e.preventDefault();
        setEditing({ ...defaults });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tableFields = fields.filter((f) => !f.hidden && !f.transient && !f.hideInTable);
  const shownFields = fields.filter((f) => !f.hidden && !f.transient);
  const filterField = fields.find((f) => f.key === filterKey);
  const bulkFields = fields.filter((f) => f.bulk);
  const titleField = shownFields.find((f) => f.type === "text" || f.type === "select");

  const cell = (r: R, key: string): string | number | null => {
    const c = computed.find((x) => x.label === key);
    if (c) return c.value(r);
    const v = r[key];
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return (v as string | number | null) ?? null;
  };

  // Search and date range apply first, so the filter chips can show how many records each one has.
  const searched = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (needle && !fields.some((f) => String(r[f.key] ?? "").toLowerCase().includes(needle))) return false;
      if (dateKey && from && String(r[dateKey] ?? "") < from) return false;
      if (dateKey && to && String(r[dateKey] ?? "") > to) return false;
      return true;
    });
  }, [rows, q, from, to, fields, dateKey]);

  const visible = useMemo(() => {
    const out = searched.filter((r) => !(filter && filterKey && String(r[filterKey] ?? "") !== filter));
    return [...out].sort((a, b) => {
      const av = cell(a, sort.col);
      const bv = cell(b, sort.col);
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sort.dir;
      return String(av ?? "").localeCompare(String(bv ?? "")) * sort.dir;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searched, filter, sort]);

  const chips = useMemo(() => {
    if (!filterKey || !filterField) return [];
    const counts = new Map<string, number>();
    for (const o of filterField.options ?? []) counts.set(o, 0);
    for (const r of searched) {
      const v = String(r[filterKey] ?? "");
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [searched, filterKey, filterField]);

  const totalValues = totals.map((t) => {
    const field = fields.find((f) => f.key === t.key);
    const sum = visible.reduce((acc, r) => {
      const v = cell(r, t.key);
      return acc + (typeof v === "number" ? v : Number(v) || 0);
    }, 0);
    return { label: t.label ?? field?.label.replace(/\s*\(BDT\)/, "") ?? t.key, text: t.money ? money(sum) : sum.toLocaleString("en-US"), negative: sum < 0 };
  });

  const exportCsv = () => {
    // The CSV keeps every field, including ones hidden from the on-screen table.
    const csvHeaders = [...shownFields.filter((f) => f.type !== "image").map((f) => f.label), ...computed.map((c) => c.label)];
    const data = visible.map((r) => [...shownFields.filter((f) => f.type !== "image").map((f) => cell(r, f.key)), ...computed.map((c) => c.value(r))]);
    download(`${table}-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(csvHeaders, data));
  };

  const withDerived = (row: Record<string, unknown>) => {
    for (const f of fields) if (f.derive) row[f.key] = f.derive(row);
    return row;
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
      const out = beforeSave ? await beforeSave(values) : values;
      // Form-only values are never saved.
      for (const f of fields) if (f.transient) delete out[f.key];
      await save.mutateAsync({ id: editing["id"] as string | undefined, values: out });
      toast.success("Saved");
      setEditing(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  /** One-click change from a status pill; runs the page's own checks first (e.g. stock). */
  const quickSet = async (row: R, f: Field, value: unknown) => {
    const merged: Record<string, unknown> = {};
    for (const x of fields) if (!x.transient) merged[x.key] = row[x.key] ?? null;
    merged[f.key] = value;
    const problem = validate?.(merged, row.id);
    if (problem) return void toast.error(problem);
    try {
      await save.mutateAsync({ id: row.id, values: { [f.key]: value } });
      toast.success(`${f.label}: ${typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const del = async (ids: string[]) => {
    try {
      await remove.mutateAsync(ids);
      setSelected(new Set());
      if (openId && ids.includes(openId)) setOpenId(null);
      toast.success(`Deleted ${ids.length} record(s)`);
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

  const toggle = (id: string) => {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setSelected(s);
  };
  const toggleAll = () =>
    setSelected(selected.size === visible.length ? new Set() : new Set(visible.map((r) => r.id)));

  /** A select or yes/no value as a pill; bulk-editable ones open a menu or flip on click. */
  const fieldPill = (r: R, f: Field, withLabel = false) => {
    const raw = r[f.key];
    if (f.type === "bool") {
      const text = withLabel ? `${f.label}: ${raw ? "Yes" : "No"}` : raw ? "Yes" : "No";
      const tone: Tone = raw ? "success" : f.bulk ? "warning" : "neutral";
      if (!f.bulk) return <Pill tone={tone}>{text}</Pill>;
      return (
        <button
          type="button"
          title={`Click to set ${f.label} to ${raw ? "No" : "Yes"}`}
          onClick={(e) => {
            e.stopPropagation();
            void quickSet(r, f, !raw);
          }}
          className="transition-transform hover:scale-105 active:scale-95"
        >
          <Pill tone={tone}>{raw ? <Check className="size-3" /> : null}{text}</Pill>
        </button>
      );
    }
    const text = raw === null || raw === undefined || raw === "" ? "—" : String(raw);
    if (!f.bulk || !f.options?.length) return <Pill tone={toneFor(raw)}>{withLabel && text === "—" ? `${f.label}: —` : text}</Pill>;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
          <button type="button" title={`Change ${f.label}`} className="transition-transform hover:scale-105 active:scale-95">
            <Pill tone={toneFor(raw)}>{text}<ChevronDown className="size-3 opacity-70" /></Pill>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
          {f.options.map((o) => (
            <DropdownMenuItem key={o} onSelect={() => o !== raw && void quickSet(r, f, o)}>
              <span className={cn("size-2 rounded-full", { success: "bg-success", warning: "bg-warning", danger: "bg-destructive", info: "bg-primary", neutral: "bg-muted-foreground" }[toneFor(o)])} />
              {o}
              {o === raw && <Check className="ml-auto size-3" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const isPillField = (f: Field) => f.type === "bool" || (f.type === "select" && (f.bulk || f.key === filterKey));
  const isStatusComputed = (c: Computed<R>) => !c.render && /status/i.test(c.label);

  const fieldText = (r: R, f: Field) => {
    const v = r[f.key];
    if (f.type === "number" && typeof v === "number") return f.label.includes("BDT") ? money(v) : v.toLocaleString();
    if (f.type === "select" && typeof v === "string") return f.optionLabels?.[v] ?? v;
    return String(cell(r, f.key) ?? "—");
  };
  const computedNode = (r: R, c: Computed<R>) => {
    if (isStatusComputed(c)) {
      const v = c.value(r);
      return v === null ? "—" : <Pill>{String(v)}</Pill>;
    }
    return c.render ? c.render(r) : String(c.value(r) ?? "—");
  };

  const open = rows.find((r) => r.id === openId) ?? null;
  const preset = (Object.keys({ month: 1, "30d": 1, year: 1 }) as DatePreset[]).find((p) => {
    const range = presetRange(p);
    return range.from === from && range.to === to;
  }) ?? (from || to ? "custom" : "all");
  const filtersOn = Boolean(q || filter || from || to);
  const shown = visible.slice(0, limit);

  // Card layout: highlighted figures first (the page's totals), then other numbers.
  const cardFigures = (r: R) => {
    const keys = totals.map((t) => t.key);
    const fromTotals = keys
      .map((k) => {
        const c = computed.find((x) => x.label === k);
        if (c) return { label: k, node: computedNode(r, c) };
        const f = tableFields.find((x) => x.key === k);
        return f ? { label: f.label.replace(/\s*\(BDT\)/, ""), node: fieldText(r, f) } : null;
      })
      .filter((x): x is { label: string; node: ReactNode } => x !== null);
    const others = [
      ...tableFields.filter((f) => !keys.includes(f.key) && f.key !== dateKey && f !== titleField && !isPillField(f) && f.type !== "textarea")
        .map((f) => ({ label: f.label.replace(/\s*\(BDT\)/, ""), node: fieldText(r, f) as ReactNode })),
      ...computed.filter((c) => !keys.includes(c.label) && !isStatusComputed(c)).map((c) => ({ label: c.label, node: computedNode(r, c) })),
    ];
    return [...fromTotals, ...others].slice(0, 6);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="max-w-3xl text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-2"><WarningPills kinds={warnings} /></div>
        </div>
        <div className="flex gap-2">
          <div className="flex rounded-md border border-border bg-secondary p-0.5" role="group" aria-label="Layout">
            <button type="button" aria-pressed={view === "table"} title="Table view" onClick={() => setView("table")}
              className={cn("grid size-8 place-items-center rounded transition-colors", view === "table" ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground")}>
              <Rows3 className="size-4" />
            </button>
            <button type="button" aria-pressed={view === "cards"} title="Card view" onClick={() => setView("cards")}
              className={cn("grid size-8 place-items-center rounded transition-colors", view === "cards" ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground")}>
              <LayoutGrid className="size-4" />
            </button>
          </div>
          <Button variant="secondary" onClick={exportCsv} title="Download the records shown as a spreadsheet">
            <Download className="size-4" /> CSV
          </Button>
          <Button onClick={() => setEditing({ ...defaults })} title="Add a record (shortcut: N)">
            <Plus className="size-4" /> Add
          </Button>
        </div>
      </div>
      {extra}

      <div className="space-y-3 rounded-xl border border-border bg-card/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input ref={searchRef} className="pl-8 pr-8" placeholder="Search…  (press /)" value={q} onChange={(e) => setQ(e.target.value)} />
            {q && (
              <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground">
                <X className="size-4" />
              </button>
            )}
          </div>
          {view === "cards" && (
            <NativeSelect aria-label="Sort by" value={`${sort.col}|${sort.dir}`} onChange={(e) => {
              const [col, dir] = e.target.value.split("|");
              setSort({ col: col ?? "", dir: dir === "1" ? 1 : -1 });
            }}>
              {[...tableFields.map((f) => ({ k: f.key, l: f.label })), ...computed.map((c) => ({ k: c.label, l: c.label }))].flatMap((h) => [
                <option key={`${h.k}-d`} value={`${h.k}|-1`}>{h.l} ↓</option>,
                <option key={`${h.k}-a`} value={`${h.k}|1`}>{h.l} ↑</option>,
              ])}
            </NativeSelect>
          )}
        </div>
        {(dateKey || chips.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {chips.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Filter by ${filterField?.label}`}>
                <Chip active={!filter} onClick={() => setFilter("")}>All <span className="opacity-60">{searched.length}</span></Chip>
                {chips.map(([value, count]) => (
                  <Chip key={value} active={filter === value} tone={toneFor(value)} onClick={() => setFilter(filter === value ? "" : value)}>
                    {value} <span className="opacity-60">{count}</span>
                  </Chip>
                ))}
              </div>
            )}
            {dateKey && (
              <div className="flex flex-wrap items-center gap-1.5">
                {([["all", "All time"], ["month", "This month"], ["30d", "Last 30 days"], ["year", "This year"]] as [DatePreset, string][]).map(([p, label]) => (
                  <Chip key={p} active={preset === p} onClick={() => {
                    const range = presetRange(p);
                    setFrom(range.from);
                    setTo(range.to);
                  }}>{label}</Chip>
                ))}
                <Input type="date" className="h-8 w-36" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
                <span className="text-xs text-muted-foreground">to</span>
                <Input type="date" className="h-8 w-36" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
              </div>
            )}
            {filtersOn && (
              <button type="button" className="text-xs text-primary hover:underline" onClick={() => { setQ(""); setFilter(""); setFrom(""); setTo(""); }}>
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {(totalValues.length > 0 || rows.length > 0) && (
        <div className="flex flex-wrap gap-2">
          <TotalTile label="Showing" value={`${visible.length} of ${rows.length}`} />
          {totalValues.map((t) => <TotalTile key={t.label} label={t.label} value={t.text} negative={t.negative} />)}
        </div>
      )}

      {selected.size > 0 && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-card p-2 text-sm shadow-lg animate-in fade-in-0 slide-in-from-top-2">
          <span className="px-2 font-medium">{selected.size} selected</span>
          {bulkFields.length > 0 && (
            <>
              <NativeSelect value={bulkField} onChange={(e) => { setBulkField(e.target.value); setBulkValue(""); }}>
                <option value="">Change field…</option>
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
            <Button size="sm" variant="destructive" onClick={() => setConfirmIds([...selected])}>
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="grid place-items-center gap-3 rounded-xl border border-dashed border-border bg-card/40 p-12 text-center">
          <div className="grid size-12 place-items-center rounded-full bg-secondary"><Inbox className="size-6 text-muted-foreground" /></div>
          {rows.length === 0 ? (
            <>
              <p className="font-medium">No {title.toLowerCase()} yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">Add your first one, or bring in your old records from Excel Import.</p>
              <Button onClick={() => setEditing({ ...defaults })}><Plus className="size-4" /> Add {title.toLowerCase()}</Button>
            </>
          ) : (
            <>
              <p className="font-medium">Nothing matches these filters</p>
              <Button variant="secondary" onClick={() => { setQ(""); setFilter(""); setFrom(""); setTo(""); }}>Clear filters</Button>
            </>
          )}
        </div>
      ) : view === "cards" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((r, i) => (
            <article
              key={r.id}
              role="button"
              tabIndex={0}
              onClick={() => setOpenId(r.id)}
              onKeyDown={(e) => e.key === "Enter" && setOpenId(r.id)}
              style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}
              className={cn(
                "group relative cursor-pointer rounded-xl border bg-card p-4 transition-all duration-200 animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-both hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5",
                selected.has(r.id) ? "border-primary" : "border-border",
              )}
            >
              <div className="flex items-start gap-3">
                <input type="checkbox" aria-label="Select" className="mt-1 accent-primary" checked={selected.has(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.id)} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{titleField ? fieldText(r, titleField) : r.id.slice(0, 8)}</h3>
                  {dateKey && <p className="text-xs text-muted-foreground">{String(r[dateKey] ?? "")}</p>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {tableFields.filter(isPillField).map((f) => <span key={f.key}>{fieldPill(r, f, f.type === "bool")}</span>)}
                {computed.filter(isStatusComputed).map((c) => <span key={c.label}>{computedNode(r, c)}</span>)}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                {cardFigures(r).map((x) => (
                  <div key={x.label} className="min-w-0">
                    <dt className="truncate text-[11px] uppercase tracking-wide text-muted-foreground">{x.label}</dt>
                    <dd className="truncate font-medium">{x.node}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-card">
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="w-8 p-3">
                  <input type="checkbox" aria-label="Select all" checked={visible.length > 0 && selected.size === visible.length} onChange={toggleAll} className="accent-primary" />
                </th>
                {[...tableFields.map((f) => ({ k: f.key, l: f.label })), ...computed.map((c) => ({ k: c.label, l: c.label }))].map((h) => (
                  <th key={h.k} className="whitespace-nowrap p-3 font-medium">
                    <button className={cn("inline-flex items-center gap-1 hover:text-foreground", sort.col === h.k && "text-foreground")} onClick={() => setSort({ col: h.k, dir: sort.col === h.k ? (sort.dir === 1 ? -1 : 1) : 1 })}>
                      {h.l} <ArrowUpDown className={cn("size-3", sort.col === h.k ? "opacity-100" : "opacity-40")} />
                    </button>
                  </th>
                ))}
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} onClick={() => setOpenId(r.id)} className={cn("cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-accent/50", selected.has(r.id) && "bg-primary/5")}>
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label="Select row" className="accent-primary" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                  </td>
                  {tableFields.map((f) => (
                    <td key={f.key} className="max-w-56 truncate whitespace-nowrap p-3">
                      {f.type === "image" ? <ImageThumb path={r[f.key]} alt={String(r["name"] ?? f.label)} /> : isPillField(f) ? fieldPill(r, f) : fieldText(r, f)}
                    </td>
                  ))}
                  {computed.map((c) => (
                    <td key={c.label} className="whitespace-nowrap p-3">{computedNode(r, c)}</td>
                  ))}
                  <td className="whitespace-nowrap p-3 text-right" onClick={(e) => e.stopPropagation()}>
                    {rowActions?.(r)}
                    <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(withDerived({ ...r }))}>
                      <Pencil className="size-4" />
                    </Button>
                    {canDelete && (
                      <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setConfirmIds([r.id])}>
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visible.length > limit && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => setLimit(limit + PAGE)}>Show more ({visible.length - limit} left)</Button>
        </div>
      )}

      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md">
          {open && (
            <>
              <SheetHeader className="border-b border-border p-5 text-left">
                <SheetTitle className="pr-6 text-xl">{titleField ? fieldText(open, titleField) : title}</SheetTitle>
                <SheetDescription>{title}{dateKey && open[dateKey] ? ` · ${String(open[dateKey])}` : ""}</SheetDescription>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {shownFields.filter(isPillField).map((f) => <span key={f.key}>{fieldPill(open, f, true)}</span>)}
                  {computed.filter(isStatusComputed).map((c) => <span key={c.label}>{computedNode(open, c)}</span>)}
                </div>
              </SheetHeader>
              {computed.length > 0 && (
                <div className="grid grid-cols-2 gap-2 border-b border-border p-5">
                  {computed.filter((c) => !isStatusComputed(c)).map((c) => (
                    <div key={c.label} className="rounded-lg bg-secondary/60 p-3">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{c.label}</div>
                      <div className="mt-0.5 font-semibold">{computedNode(open, c)}</div>
                    </div>
                  ))}
                </div>
              )}
              <dl className="flex-1 divide-y divide-border/60 px-5">
                {shownFields.filter((f) => !isPillField(f) && f !== titleField && f.key !== dateKey).map((f) => (
                  <div key={f.key} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2.5 text-sm">
                    <dt className="text-muted-foreground">{f.label.replace(/\s*\(BDT\)/, "")}</dt>
                    <dd className="whitespace-pre-wrap break-words text-right font-medium">{f.type === "image" ? <ImageThumb path={open[f.key]} alt={String(open["name"] ?? f.label)} /> : open[f.key] === null || open[f.key] === undefined || open[f.key] === "" ? <span className="text-muted-foreground">—</span> : fieldText(open, f)}</dd>
                  </div>
                ))}
              </dl>
              <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-background p-4">
                {rowActions?.(open)}
                <Button className="ml-auto" onClick={() => setEditing(withDerived({ ...open }))}><Pencil className="size-4" /> Edit</Button>
                {canDelete && (
                  <Button variant="destructive" onClick={() => setConfirmIds([open.id])}><Trash2 className="size-4" /> Delete</Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmIds !== null} onOpenChange={(o) => !o && setConfirmIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirmIds?.length === 1 ? "this record" : `${confirmIds?.length ?? 0} records`}?</AlertDialogTitle>
            <AlertDialogDescription>This can't be undone. Totals, balances and reports will update straight away.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { if (confirmIds) void del(confirmIds); setConfirmIds(null); }}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.["id"] ? "Edit" : "Add"} {title.toLowerCase()}</DialogTitle>
          </DialogHeader>
          <form
            id={`form-${table}`}
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {fields.filter((f) => !f.hidden).map((f) => {
              const v = editing?.[f.key];
              const set = (val: unknown) => setEditing((e) => {
                const next = { ...(e ?? {}), [f.key]: val };
                return { ...next, ...(f.autofill?.(val, next) ?? {}) };
              });
              // Keep a saved value selectable even if it is no longer in the configured list.
              const options = [...(f.options ?? [])];
              if (f.type === "select" && typeof v === "string" && v !== "" && !options.includes(v)) options.push(v);
              const chipChoice = f.type === "select" && options.length > 0 && options.length <= 5 && (f.bulk || f.required);
              // Chip buttons cannot sit inside a label, or clicking the label text would press the first chip.
              const Wrap = chipChoice || f.type === "bool" || f.type === "image" ? "div" : "label";
              return (
                <Wrap key={f.key} className={"grid gap-1 text-sm " + (f.type === "textarea" || f.type === "image" ? "sm:col-span-2" : "")}>
                  <span className="text-muted-foreground">{f.label}{f.required && " *"}</span>
                  {f.type === "image" ? (
                    <ImageInput value={v} onChange={set} alt={String(editing?.["name"] ?? f.label)} />
                  ) : chipChoice ? (
                    <div className="flex flex-wrap gap-1.5">
                      {options.map((o) => (
                        <Chip key={o} active={v === o} tone={toneFor(o)} onClick={() => set(o)}>{f.optionLabels?.[o] ?? o}</Chip>
                      ))}
                    </div>
                  ) : f.type === "select" ? (
                    <NativeSelect value={String(v ?? "")} onChange={(e) => set(e.target.value)}>
                      <option value="">—</option>
                      {options.map((o) => (
                        <option key={o} value={o}>{f.optionLabels?.[o] ?? o}</option>
                      ))}
                    </NativeSelect>
                  ) : f.type === "bool" ? (
                    <div className="flex gap-1.5">
                      <Chip active={Boolean(v)} tone="success" onClick={() => set(true)}>Yes</Chip>
                      <Chip active={!v} onClick={() => set(false)}>No</Chip>
                    </div>
                  ) : f.type === "textarea" ? (
                    <textarea className="min-h-20 rounded-md border border-input bg-secondary p-2" value={String(v ?? "")} onChange={(e) => set(e.target.value)} />
                  ) : (
                    <Input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} step="any" readOnly={f.readOnly} className={f.readOnly ? "bg-muted" : undefined} value={v === null || v === undefined ? "" : String(v)} onChange={(e) => set(e.target.value)} />
                  )}
                </Wrap>
              );
            })}
          </form>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" form={`form-${table}`} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A round toggle button used for filters and quick choices. */
export function Chip({ active, tone = "info", onClick, children }: { active: boolean; tone?: Tone; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all active:scale-95",
        active ? (tone === "neutral" || tone === "info" ? "border-primary bg-primary text-primary-foreground" : TONE_CLASSES[tone] + " ring-1 ring-current") : "border-border bg-secondary text-muted-foreground hover:border-primary/40 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function TotalTile({ label, value, negative }: { label: string; value: string; negative?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("text-sm font-semibold tabular-nums transition-all", negative && "text-destructive")}>{value}</div>
    </div>
  );
}

export function Stat({ label, value, tone, icon: Icon, hint, onClick }: {
  label: string;
  value: string;
  tone?: "accent" | "danger" | "success";
  icon?: React.ComponentType<{ className?: string }>;
  hint?: string | undefined;
  onClick?: (() => void) | undefined;
}) {
  const color = tone === "accent" ? "text-primary" : tone === "danger" ? "text-destructive" : tone === "success" ? "text-success" : "text-foreground";
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
        {Icon && <Icon className="size-4 text-muted-foreground transition-colors group-hover:text-primary" />}
      </div>
      <div className={"mt-1 text-xl font-semibold tabular-nums " + color}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </>
  );
  if (!onClick) return <div className="group rounded-xl border border-border bg-card p-4">{body}</div>;
  return (
    <button type="button" onClick={onClick} className="group rounded-xl border border-border bg-card p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5">
      {body}
    </button>
  );
}

export const today = () => new Date().toISOString().slice(0, 10);
