// Picks a colour for a status word so the same word looks the same on every page.
export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const SUCCESS = [
  "delivered",
  "settled",
  "paid",
  "received",
  "break-even achieved",
  "achieved",
  "done",
  "active",
  "completed",
  "in stock",
];
const WARNING = [
  "pending",
  "open",
  "partial",
  "partly",
  "processing",
  "low stock",
  "unpaid",
  "not paid",
];
const DANGER = [
  "returned",
  "cancelled",
  "canceled",
  "overdue",
  "failed",
  "out of stock",
  "oversold",
  "rejected",
];
const INFO = ["receivable", "payable", "monthly", "yearly"];

export function toneFor(value: unknown): Tone {
  if (value === true) return "success";
  if (value === false || value === null || value === undefined) return "neutral";
  const v = String(value).trim().toLowerCase();
  if (!v) return "neutral";
  if (v === "yes") return "success";
  if (v === "no") return "neutral";
  // Check danger and warning first so "not paid" is never read as "paid".
  if (DANGER.some((w) => v.includes(w))) return "danger";
  if (WARNING.some((w) => v.includes(w))) return "warning";
  if (SUCCESS.some((w) => v.includes(w))) return "success";
  if (INFO.some((w) => v.includes(w))) return "info";
  return "neutral";
}

export const TONE_CLASSES: Record<Tone, string> = {
  success: "border-success/40 bg-success/15 text-success",
  warning: "border-warning/40 bg-warning/15 text-warning",
  danger: "border-destructive/40 bg-destructive/15 text-destructive",
  info: "border-primary/40 bg-primary/10 text-primary",
  neutral: "border-border bg-secondary text-muted-foreground",
};

/** Start and end (YYYY-MM-DD) of a quick date range, relative to today. */
export type DatePreset = "all" | "month" | "30d" | "year";
export function presetRange(preset: DatePreset, now = new Date()): { from: string; to: string } {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (preset === "month")
    return { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(new Date(Date.UTC(y, m + 1, 0))) };
  if (preset === "year") return { from: `${y}-01-01`, to: `${y}-12-31` };
  if (preset === "30d") return { from: iso(new Date(now.getTime() - 29 * 86400000)), to: iso(now) };
  return { from: "", to: "" };
}
