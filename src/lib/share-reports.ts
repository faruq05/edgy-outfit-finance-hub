// Builds the tables for every shareholder report; PDF and Excel exports share the same output.
import type { Tables } from "@/integrations/supabase/types";
import type { CapitalEntry, Shareholder } from "./finance";
import type { ReportSection } from "./export";
import { TX_LABEL, roundMoney, type OwnershipRow, type ShareTx } from "./shares";
import { VALUATION_METHODS, type Valuation, type ValuationGroup } from "./valuation";

export type Snapshot = Tables<"valuation_snapshots">;

export interface ReportCtx {
  today: string;
  valuation: Valuation;
  holders: Shareholder[];
  own: OwnershipRow[];
  totalShares: number;
  vps: number | null;
  capital: CapitalEntry[];
  txs: ShareTx[];
  snapshots: Snapshot[];
}

export const SHARE_REPORTS = [
  { id: "valuation", title: "Business valuation report", note: "Every asset and liability line behind the current estimate." },
  { id: "assets", title: "Asset and liability summary", note: "Totals by group and category." },
  { id: "ownership", title: "Shareholder ownership report", note: "Shares, ownership and estimated holding value." },
  { id: "statement", title: "Individual shareholder statement", note: "One shareholder's investments and share history." },
  { id: "contributions", title: "Investor contribution report", note: "Money put into and taken out of the business." },
  { id: "issuances", title: "Share issuance report", note: "Opening shares and new shares issued." },
  { id: "transfers", title: "Share transfer report", note: "Existing shares sold between shareholders." },
  { id: "history", title: "Historical valuation report", note: "Saved valuation snapshots over time." },
] as const;
export type ShareReportId = (typeof SHARE_REPORTS)[number]["id"];

const m = (v: number | null | undefined) => (v === null || v === undefined ? "—" : roundMoney(Number(v)));

function details(ctx: ReportCtx, historical: boolean): ReportSection {
  return {
    heading: "Report details",
    headers: ["Item", "Value"],
    rows: [
      ["Reporting date", ctx.today],
      ["Currency", "BDT (Bangladeshi taka)"],
      ["Valuation method", VALUATION_METHODS[ctx.valuation.method]],
      ["Figures", historical ? "Historical snapshots, as saved on the dates shown" : "Current estimates as of the reporting date"],
      ["Note", "An asset-based estimate, not a guaranteed market value."],
    ],
  };
}

export function buildShareReport(id: ShareReportId, ctx: ReportCtx, shareholderId?: string): { title: string; sections: ReportSection[] } {
  const name = (sid: string | null) => ctx.holders.find((h) => h.id === sid)?.name ?? "—";
  const title = SHARE_REPORTS.find((r) => r.id === id)!.title;
  const txRow = (t: ShareTx) => [t.tx_date, TX_LABEL[t.tx_type] ?? t.tx_type, name(t.from_shareholder_id), name(t.to_shareholder_id), Number(t.shares), m(t.price_per_share), m(t.amount), t.status === "reversed" ? "Reversed" : "Confirmed", t.reference ?? "", t.note ?? ""];
  const txHead = ["Date", "Type", "From", "To", "Shares", "Price per share", "Amount", "Status", "Reference", "Note"];
  const byDate = [...ctx.txs].sort((a, b) => a.tx_date.localeCompare(b.tx_date) || a.created_at.localeCompare(b.created_at));
  const summary: ReportSection = {
    heading: "Summary",
    headers: ["Item", "Value"],
    rows: [["Total assets", m(ctx.valuation.totalAssets)], ["Total liabilities", m(ctx.valuation.totalLiabilities)], ["Net business valuation", m(ctx.valuation.net)], ["Total issued shares", ctx.totalShares], ["Value per share", ctx.vps === null ? "No shares issued" : Math.round(ctx.vps * 100) / 100]],
  };

  switch (id) {
    case "valuation":
      return { title, sections: [details(ctx, false), summary, { heading: "Valuation lines", headers: ["Group", "Category", "Description", "Basis", "Source", "Amount"], rows: ctx.valuation.lines.map((l) => [l.group, l.category, l.label, l.basis, l.source, m(l.amount)]) }] };
    case "assets": {
      const groups: ValuationGroup[] = ["Current assets", "Fixed and other assets", "Liabilities"];
      const rows: (string | number)[][] = [];
      for (const g of groups) {
        const cats = new Map<string, number>();
        for (const l of ctx.valuation.lines.filter((x) => x.group === g)) cats.set(l.category, (cats.get(l.category) ?? 0) + l.amount);
        for (const [c, v] of cats) rows.push([g, c, m(v)]);
      }
      return { title, sections: [details(ctx, false), summary, { heading: "By category", headers: ["Group", "Category", "Amount"], rows }] };
    }
    case "ownership":
      return { title, sections: [details(ctx, false), summary, { heading: "Ownership", headers: ["Shareholder", "Shares", "Ownership %", "Estimated holding value"], rows: [...ctx.own.map((o) => [o.name, o.shares, o.displayPct, m(o.value)]), ["Total", ctx.totalShares, ctx.totalShares > 0 ? 100 : 0, ctx.vps === null ? "—" : m(ctx.valuation.net)]] }] };
    case "statement": {
      const h = ctx.holders.find((x) => x.id === shareholderId);
      if (!h) throw new Error("Choose a shareholder for the statement.");
      const o = ctx.own.find((x) => x.id === h.id);
      const cap = ctx.capital.filter((c) => c.shareholder === h.name).sort((a, b) => a.entry_date.localeCompare(b.entry_date));
      const invested = Number(h.initial_investment) + cap.filter((c) => c.entry_type === "Investment").reduce((a, c) => a + Number(c.amount), 0);
      return {
        title: `${title} - ${h.name}`,
        sections: [
          details(ctx, false),
          { heading: "Profile", headers: ["Item", "Value"], rows: [["Name", h.name], ["Phone", h.phone ?? "—"], ["Email", h.email ?? "—"], ["Joined", h.joined_on ?? "—"], ["Status", h.active ? "Active" : "Inactive"], ["Total recorded investment", m(invested)], ["Shares owned", o?.shares ?? 0], ["Ownership %", o?.displayPct ?? 0], ["Estimated holding value", m(o?.value)]] },
          { heading: "Investment history", headers: ["Date", "Type", "Amount", "Wallet", "Note"], rows: [[h.joined_on ?? "—", "Initial investment", m(h.initial_investment), "", ""], ...cap.map((c) => [c.entry_date, c.entry_type, m(c.amount), c.wallet ?? "", c.note ?? ""])] },
          { heading: "Share history", headers: txHead, rows: byDate.filter((t) => t.to_shareholder_id === h.id || t.from_shareholder_id === h.id).map(txRow) },
        ],
      };
    }
    case "contributions":
      return {
        title,
        sections: [
          details(ctx, false),
          { heading: "Initial investments", headers: ["Shareholder", "Joined", "Initial investment"], rows: ctx.holders.map((h) => [h.name, h.joined_on ?? "—", m(h.initial_investment)]) },
          { heading: "Later contributions", headers: ["Date", "Shareholder", "Type", "Amount", "Wallet", "Note"], rows: [...ctx.capital].sort((a, b) => a.entry_date.localeCompare(b.entry_date)).map((c) => [c.entry_date, c.shareholder, c.entry_type, m(c.amount), c.wallet ?? "", c.note ?? ""]) },
        ],
      };
    case "issuances":
      return { title, sections: [details(ctx, false), { heading: "Shares issued", headers: txHead, rows: byDate.filter((t) => t.tx_type === "opening" || t.tx_type === "issuance").map(txRow) }] };
    case "transfers":
      return { title, sections: [details(ctx, false), { heading: "Shares transferred", headers: txHead, rows: byDate.filter((t) => t.tx_type === "transfer").map(txRow) }] };
    case "history":
      return { title, sections: [details(ctx, true), { heading: "Saved snapshots", headers: ["Saved at", "Reason", "Total assets", "Total liabilities", "Net valuation", "Issued shares", "Value per share", "Note"], rows: [...ctx.snapshots].sort((a, b) => a.snapshot_at.localeCompare(b.snapshot_at)).map((s) => [s.snapshot_at.slice(0, 16).replace("T", " "), SNAPSHOT_SOURCE[s.source] ?? s.source, m(s.total_assets), m(s.total_liabilities), m(s.net_valuation), Number(s.total_shares), m(s.value_per_share), s.note ?? ""]) }] };
  }
}

export const SNAPSHOT_SOURCE: Record<string, string> = {
  manual: "Saved by an administrator",
  scheduled: "Automatic monthly snapshot",
  opening: "Opening share structure",
  issuance: "New shares issued",
  transfer: "Share transfer",
  reversal: "Reversal",
};
