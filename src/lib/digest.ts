// The daily reminder email: what is due soon or overdue, and what is running low on stock.
import { addDays, expandReminders, type Reminder } from "./calendar";
import { lowStockProducts, productLedger } from "./breakeven";
import { fmt, type FinanceData } from "./finance";

export interface DigestItem {
  date: string;
  title: string;
  detail: string;
  overdue: boolean;
}

export interface Digest {
  items: DigestItem[];
  lowStock: { name: string; left: number }[];
  subject: string;
  text: string;
  html: string;
}

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** Returns null when there is nothing to tell anyone today, so no empty email is sent. */
export function buildDigest(
  d: Pick<FinanceData, "products" | "inventory" | "orders" | "dues">,
  reminders: Reminder[],
  today: string,
  daysAhead: number,
): Digest | null {
  const end = addDays(today, Math.max(0, daysAhead));
  const items: DigestItem[] = [];

  for (const e of expandReminders(reminders.filter((r) => !r.done), { start: today, end })) {
    items.push({ date: e.date, title: e.title, detail: `Reminder · ${e.category}`, overdue: false });
  }
  for (const r of reminders) {
    if (!r.done && r.recurrence === "none" && r.remind_date < today) items.push({ date: r.remind_date, title: r.title, detail: `Reminder · ${r.category}`, overdue: true });
  }
  for (const due of d.dues) {
    const left = Number(due.amount ?? 0) - Number(due.settled ?? 0);
    if (left <= 0 || !due.due_date || due.due_date > end) continue;
    items.push({
      date: due.due_date,
      title: due.person,
      detail: `${due.due_type === "Receivable" ? "To receive" : "To pay"} ${fmt(left)}`,
      overdue: due.due_date < today,
    });
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

  const lowStock = lowStockProducts(productLedger(d)).map((l) => ({ name: l.product.name, left: Math.max(0, l.remainingStock) }));
  if (!items.length && !lowStock.length) return null;

  const overdue = items.filter((i) => i.overdue).length;
  const subject = overdue
    ? `Edgy Outfit: ${overdue} overdue, ${items.length - overdue} coming up`
    : items.length
      ? `Edgy Outfit: ${items.length} reminder${items.length === 1 ? "" : "s"} in the next ${daysAhead} days`
      : "Edgy Outfit: low stock";

  const lines = [
    ...(items.length ? ["Reminders and dues", ...items.map((i) => `- ${i.overdue ? "OVERDUE " : ""}${i.date}  ${i.title} (${i.detail})`)] : []),
    ...(lowStock.length ? ["", "Low stock", ...lowStock.map((s) => `- ${s.name}: ${s.left === 0 ? "out of stock" : `${s.left} left`}`)] : []),
  ];
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">
<h2 style="margin:0 0 12px">Edgy Outfit daily summary</h2>
${items.length ? `<h3>Reminders and dues</h3><ul>${items.map((i) => `<li>${i.overdue ? '<b style="color:#c0392b">OVERDUE</b> ' : ""}${esc(i.date)} · <b>${esc(i.title)}</b> <span style="color:#666">(${esc(i.detail)})</span></li>`).join("")}</ul>` : ""}
${lowStock.length ? `<h3>Low stock</h3><ul>${lowStock.map((s) => `<li><b>${esc(s.name)}</b>: ${s.left === 0 ? "out of stock" : `${s.left} left`}</li>`).join("")}</ul>` : ""}
<p style="color:#888;font-size:12px">Sent automatically by the Edgy Outfit Finance Hub.</p></div>`;
  return { items, lowStock, subject, text: lines.join("\n"), html };
}
