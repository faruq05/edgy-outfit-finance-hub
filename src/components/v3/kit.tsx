import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { toneFor, TONE_CLASSES, type Tone } from "@/lib/tone";
import { money, useRows, type Row } from "@/lib/v3";

export { Input, Textarea, Button };

export function NativeSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={"h-9 rounded-md border border-input bg-secondary px-2 text-sm text-foreground " + (props.className ?? "")} />;
}

/** A small coloured label for a status, e.g. Delivered (green) or Unpaid (red). */
export function Pill({ children, tone, className }: { children: ReactNode; tone?: Tone; className?: string }) {
  const t = tone ?? toneFor(typeof children === "string" ? children : "");
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium", TONE_CLASSES[t], className)}>{children}</span>;
}

export function Page({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="max-w-3xl text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      {children}
    </div>
  );
}

export function Section({ title, hint, actions, children }: { title: string; hint?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-lg font-semibold">{title}</h2>{hint && <p className="text-sm text-muted-foreground">{hint}</p>}</div>
        <div className="flex gap-2">{actions}</div>
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone, icon: Icon, to, hash }: { label: string; value: ReactNode; hint?: string | undefined; tone?: "good" | "bad" | undefined; icon?: LucideIcon; to?: string; hash?: string | undefined }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
        {Icon && <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" /></span>}
      </div>
      <div className={cn("mt-1 text-xl font-semibold tabular-nums", tone === "good" && "text-success", tone === "bad" && "text-destructive")}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </>
  );
  const cls = "block rounded-xl border border-border bg-card/60 p-4";
  return to ? <Link to={to as never} {...(hash ? { hash } : {})} className={cn(cls, "transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg hover:shadow-primary/5")}>{body}</Link> : <div className={cls}>{body}</div>;
}
export const Stats = ({ children }: { children: ReactNode }) => <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;

export interface Col<T> { h: string; cell: (r: T) => ReactNode; right?: boolean; hide?: boolean }
export function DataTable<T extends { id?: string }>({ rows, cols, empty = "Nothing here yet.", onRow, loading }: { rows: T[]; cols: Col<T>[]; empty?: string; onRow?: (r: T) => void; loading?: boolean }) {
  const shown = cols.filter((c) => !c.hide);
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card/60">
      <Table>
        <TableHeader><TableRow>{shown.map((c) => <TableHead key={c.h} className={cn(c.right && "text-right")}>{c.h}</TableHead>)}</TableRow></TableHeader>
        <TableBody>
          {rows.length === 0 && <TableRow><TableCell colSpan={shown.length} className="py-8 text-center text-sm text-muted-foreground">{loading ? "Loading…" : empty}</TableCell></TableRow>}
          {rows.map((r, i) => (
            <TableRow key={r.id ?? i} className={onRow ? "cursor-pointer" : ""} onClick={() => onRow?.(r)}>
              {shown.map((c) => <TableCell key={c.h} className={cn(c.right && "text-right tabular-nums")}>{c.cell(r)}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function Modal({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn("max-h-[90vh] overflow-y-auto", wide && "sm:max-w-3xl")}>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description && <DialogDescription>{description}</DialogDescription>}</DialogHeader>
        <div className="space-y-3">{children}</div>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

export function F({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}
export const Grid = ({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) => <div className={cn("grid gap-3", cols === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>{children}</div>;

/** Text input bound to a string state value. */
export function TextIn({ value, set, ...p }: { value: string; set: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <Input {...p} value={value} onChange={(e) => set(e.target.value)} />;
}

export function WalletSelect({ value, set, allowNone, exclude }: { value: string; set: (v: string) => void; allowNone?: string; exclude?: string }) {
  const w = useRows<Row>("wallets", { order: "sort", asc: true });
  return (
    <NativeSelect className="w-full" value={value} onChange={(e) => set(e.target.value)}>
      <option value="">{allowNone ?? "Choose wallet…"}</option>
      {(w.data ?? []).filter((x) => x.is_active && x.id !== exclude).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </NativeSelect>
  );
}
export function SupplierSelect({ value, set }: { value: string; set: (v: string) => void }) {
  const s = useRows<Row>("suppliers", { order: "name", asc: true });
  return (
    <NativeSelect className="w-full" value={value} onChange={(e) => set(e.target.value)}>
      <option value="">No supplier / other person</option>
      {(s.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </NativeSelect>
  );
}

/** The OLD / NEW switch, the same on stock, assets, receivables, liabilities and shareholders. */
export function OldNew({ value, set, oldText, newText, disabled }: { value: "old" | "new"; set: (v: "old" | "new") => void; oldText: string; newText: string; disabled?: boolean }) {
  return <div className="flex flex-wrap gap-2">{(["old", "new"] as const).map((t) => <Button key={t} type="button" aria-pressed={value === t} variant={value === t ? "default" : "outline"} onClick={() => set(t)} disabled={disabled}>{t === "old" ? oldText : newText}</Button>)}</div>;
}

/** Who sold it, which wallet pays and how much now. Always shown; greyed out for OLD, which never moves cash. */
export function PaymentFields({ old, supplier, setSupplier, party, setParty, wallet, setWallet, paid, setPaid, total }: { old: boolean; supplier: string; setSupplier: (v: string) => void; party: string; setParty: (v: string) => void; wallet: string; setWallet: (v: string) => void; paid: string; setPaid: (v: string) => void; total: number }) {
  return (
    <fieldset disabled={old} className={cn("min-w-0", old && "opacity-60")}>
      <Grid>
        <F label="Bought from (supplier)"><SupplierSelect value={supplier} set={setSupplier} /></F>
        <F label="…or person's name" hint={supplier ? "Supplier chosen" : ""}><TextIn value={supplier ? "" : party} set={setParty} disabled={!!supplier} /></F>
        <F label="Paid from wallet" hint={old ? "OLD never moves cash" : ""}><WalletSelect value={wallet} set={setWallet} allowNone="No payment now" /></F>
        <F label={old ? "Amount paid now" : "Amount paid now *"} hint={old ? "OLD never moves cash" : "Default 0. The rest becomes payable"}><div className="flex gap-2"><TextIn type="number" value={old ? "" : paid} set={setPaid} /><Button type="button" variant="outline" onClick={(e) => { e.preventDefault(); setPaid(String(total)); }}>Full</Button></div></F>
      </Grid>
    </fieldset>
  );
}

export function statusTone(s: string) { return s; }
export function Money({ v }: { v: unknown }) { return <>{money(v)}</>; }

/** A button that opens a confirm-by-reason prompt before running an action. */
export function ConfirmButton({ label, onConfirm, variant = "outline", reason = false, children }: { label: string; onConfirm: (reason: string) => void | Promise<void>; variant?: "outline" | "destructive" | "ghost"; reason?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false); const [why, setWhy] = useState("");
  return (
    <>
      <Button size="sm" variant={variant} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>{label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={label} footer={<>
        <Button variant="ghost" onClick={() => setOpen(false)}>Back</Button>
        <Button variant={variant === "destructive" ? "destructive" : "default"} disabled={reason && why.trim().length < 3} onClick={async () => { await onConfirm(why); setOpen(false); setWhy(""); }}>{variant === "destructive" ? "Delete" : "Confirm"}</Button>
      </>}>
        {children}
        {reason && <F label="Reason (required)"><Input value={why} onChange={(e) => setWhy(e.target.value)} /></F>}
      </Modal>
    </>
  );
}
