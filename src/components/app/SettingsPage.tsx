import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable-client";
import { useMyRoles, useTable } from "@/lib/data";
import type { Tables } from "@/integrations/supabase/types";
import { NativeSelect } from "./CrudPage";
import { HistoryPage, RecordsPage } from "./RecordsPage";
import { GuidePage } from "./GuidePage";

const tabs = ["Business", "Wallets", "Expense categories", "Team", "Guide"] as const;
type Tab = (typeof tabs)[number];

export function SettingsPage() {
  const [selected, setTab] = useState<Tab>("Business");
  const roles = useMyRoles();
  const { data: session } = lovable.auth.useSession();
  const admin = Boolean(roles.data?.some((row) => row.user_id === session?.user.id && row.role === "admin"));
  // Opening figures, wallets and the guide are for administrators only (the database enforces it too).
  const adminOnly: Tab[] = ["Business", "Wallets", "Guide"];
  const visibleTabs = tabs.filter((item) => admin || !adminOnly.includes(item));
  const tab = visibleTabs.includes(selected) ? selected : (visibleTabs[0] ?? "Team");
  return <section className="space-y-6">
    <div>
      <h1 className="text-2xl font-semibold">Settings</h1>
      <p className="mt-1 text-sm text-muted-foreground">Opening figures, accounts, categories, team access, and report automation.</p>
    </div>
    <div className="flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Settings sections">
      {visibleTabs.map((item) => <Button key={item} type="button" role="tab" aria-selected={tab === item} variant={tab === item ? "default" : "ghost"} onClick={() => setTab(item)}>{item}</Button>)}
    </div>
    {!admin && !roles.isPending && <p className="text-sm text-muted-foreground">Opening figures and wallets can only be changed by an administrator.</p>}
    {tab === "Business" && admin && <BusinessSettings />}
    {tab === "Wallets" && admin && <RecordsPage table="wallets" title="Wallets" fields={[
      { key: "name", label: "Wallet", type: "text", required: true },
      { key: "sort", label: "Sort order", type: "number", required: true },
      { key: "starting_balance", label: "Starting balance (BDT)", type: "number", required: true },
      { key: "correction", label: "Correction (BDT)", type: "number", required: true },
    ]} defaults={{ sort: 0, starting_balance: 0, correction: 0 }} />}
    {tab === "Expense categories" && <RecordsPage table="expense_categories" title="Expense categories" fields={[
      { key: "name", label: "Category", type: "text", required: true },
      { key: "sort", label: "Sort order", type: "number", required: true },
    ]} defaults={{ sort: 0 }} />}
    {tab === "Team" && <TeamSettings />}
    {tab === "Guide" && admin && <GuidePage />}
  </section>;
}

function BusinessSettings() {
  const query = useTable("business_settings");
  if (query.isPending) return <p className="text-muted-foreground">Loading business settings…</p>;
  if (query.error) return <p className="text-destructive">{query.error.message}</p>;
  return <BusinessForm key={query.data[0]?.updated_at ?? "new"} settings={query.data[0] ?? null} />;
}

function BusinessForm({ settings }: { settings: Tables<"business_settings"> | null }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    start_month: settings?.start_month ?? "2027-01-01",
    inventory_opening: settings?.inventory_opening ?? 0,
    accessories_opening: settings?.accessories_opening ?? 0,
    assets_opening: settings?.assets_opening ?? 0,
    receivable_opening: settings?.receivable_opening ?? 0,
    payable_opening: settings?.payable_opening ?? 0,
    prior_net_profit: settings?.prior_net_profit ?? 0,
    reminder_days_ahead: settings?.reminder_days_ahead ?? 7,
    report_frequency: settings?.report_frequency ?? "monthly",
    report_day: settings?.report_day ?? 1,
  });
  const set = (key: keyof typeof form, value: string | number) => setForm((old) => ({ ...old, [key]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (form.reminder_days_ahead < 0 || form.reminder_days_ahead > 365) {
      toast.error("Reminder days must be between 0 and 365.");
      return;
    }
    if (form.report_day < 1 || form.report_day > 28) {
      toast.error("Report day must be between 1 and 28.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("business_settings").upsert({
      id: settings?.id ?? 1,
      ...form,
      updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["table"] });
    toast.success("Business and report settings saved.");
  }
  const money = (key: "inventory_opening" | "accessories_opening" | "assets_opening" | "receivable_opening" | "payable_opening" | "prior_net_profit", label: string) =>
    <label className="grid gap-1 text-sm"><span className="text-muted-foreground">{label}</span><Input type="number" step="any" value={form[key]} onChange={(e) => set(key, Number(e.target.value))} /></label>;
  return <form onSubmit={(e) => void submit(e)} className="space-y-8">
    <section className="space-y-4">
      <div><h2 className="text-lg font-semibold">Business and opening figures</h2><p className="text-sm text-muted-foreground">These values feed the workbook-based financial calculations.</p></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Tracker start month</span><Input required type="date" value={form.start_month} onChange={(e) => set("start_month", e.target.value)} /></label>
        {money("inventory_opening", "Opening inventory (BDT)")}
        {money("accessories_opening", "Opening accessories (BDT)")}
        {money("assets_opening", "Opening assets (BDT)")}
        {money("receivable_opening", "Opening receivables (BDT)")}
        {money("payable_opening", "Opening payables (BDT)")}
        {money("prior_net_profit", "Prior net profit (BDT)")}
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Reminder notice (days ahead)</span><Input type="number" min={0} max={365} value={form.reminder_days_ahead} onChange={(e) => set("reminder_days_ahead", Number(e.target.value))} /></label>
      </div>
    </section>
    <section className="space-y-4 border-t border-border pt-6">
      <div><h2 className="text-lg font-semibold">Automatic report schedule</h2><p className="text-sm text-muted-foreground">The previous month or year is saved on this day. Daily checks run at 00:05 UTC.</p></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Frequency</span><NativeSelect value={form.report_frequency} onChange={(e) => set("report_frequency", e.target.value)}><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="off">Off</option></NativeSelect></label>
        <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Day of month</span><Input disabled={form.report_frequency === "off"} type="number" min={1} max={28} value={form.report_day} onChange={(e) => set("report_day", Number(e.target.value))} /></label>
      </div>
    </section>
    <Button disabled={busy} type="submit">{busy ? "Saving…" : "Save settings"}</Button>
  </form>;
}

function TeamSettings() {
  const roles = useMyRoles();
  const { data: session } = lovable.auth.useSession();
  const admin = roles.data?.some((row) => row.user_id === session?.user.id && row.role === "admin");
  return <div className="space-y-8">
    <section className="rounded-xl border border-border bg-card p-5 text-sm">
      <h2 className="font-semibold">Your account</h2>
      <p className="mt-2 break-all text-muted-foreground">Account ID: {session?.user.id}</p>
      <p className="mt-2 text-muted-foreground">Invite a teammate by email. Their role is granted when they first sign in with that address.</p>
    </section>
    {admin ? <>
      <RecordsPage table="invitations" title="Team invitations" fields={[
        { key: "email", label: "Email", type: "text", required: true },
        { key: "role", label: "Role", type: "select", options: ["staff", "admin"], required: true },
      ]} defaults={{ role: "staff" }} />
      <HistoryPage table="user_roles" title="Current access" columns={[{ key: "user_id", label: "Account ID" }, { key: "role", label: "Role" }, { key: "created_at", label: "Granted" }]} />
    </> : <p className="text-sm text-muted-foreground">Only administrators can manage invitations and team access.</p>}
  </div>;
}
