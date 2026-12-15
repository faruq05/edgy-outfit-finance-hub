import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { FORMULA_DEFAULTS, effectiveSettings, formulaByKey, previewFormula, type FormulaDef } from "@/lib/v2/formula-registry";
import { useAuthRole } from "./formula-role";

type History = { version: number; reason: string; changed_at: string; params: Record<string, unknown> };

export function FormulaChamber() {
  const { isAdmin } = useAuthRole();
  const [key, setKey] = useState(FORMULA_DEFAULTS[0]!.key);
  const def = formulaByKey(key) as FormulaDef;
  const [saved, setSaved] = useState<Record<string, unknown> | null>(null);
  const [draft, setDraft] = useState<Record<string, number | boolean>>({});
  const [sample, setSample] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [history, setHistory] = useState<History[]>([]);
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data } = await supabase.rpc("current_formula", { _key: key });
    const params = (data ?? null) as Record<string, unknown> | null;
    setSaved(params);
    setDraft(effectiveSettings(key, params) as Record<string, number | boolean>);
    const { data: rows } = await supabase
      .from("formula_versions")
      .select("version,reason,changed_at,params")
      .eq("formula_key", key)
      .order("version", { ascending: false });
    setHistory((rows ?? []) as History[]);
    setReason("");
  }

  useEffect(() => {
    setSample({});
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const preview = previewFormula(key, draft, sample);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("save_formula_version", { _key: key, _params: draft, _reason: reason });
    setBusy(false);
    if (error) toast.error(error.message);
    else { toast.success("New formula version saved. Older records keep their values."); await load(); }
  }

  async function restore() {
    if (!reason.trim()) {
      toast.error("Write a short reason before restoring the default.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("restore_formula_default", { _key: key, _reason: reason });
    setBusy(false);
    if (error) toast.error(error.message);
    else { toast.success("Default restored as a new version."); await load(); }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border bg-card p-4 space-y-3">
        <h2 className="text-base font-semibold">Formulas</h2>
        <select className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={key} onChange={(e) => setKey(e.target.value)}>
          {FORMULA_DEFAULTS.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
        </select>
        <p className="text-sm text-muted-foreground">{def.description}</p>
        <p className="text-xs text-muted-foreground">Variables: {def.variables.map((v) => v.label).join(", ")}</p>
      </section>

      <section className="rounded-lg border bg-card p-4 space-y-4">
        <h2 className="text-base font-semibold">Settings {saved ? "(saved)" : "(defaults)"}</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {def.settings.map((s) => (
            <label key={s.key} className="flex flex-col gap-1 text-sm">
              {s.label}
              {s.type === "boolean" ? (
                <input type="checkbox" disabled={!isAdmin} checked={Boolean(draft[s.key])} onChange={(e) => setDraft({ ...draft, [s.key]: e.target.checked })} />
              ) : (
                <Input type="number" min={s.min} disabled={!isAdmin} value={String(draft[s.key] ?? "")} onChange={(e) => setDraft({ ...draft, [s.key]: Number(e.target.value) })} />
              )}
            </label>
          ))}
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {def.variables.map((v) => (
            <label key={v.name} className="flex flex-col gap-1 text-sm">
              Sample: {v.label}
              <Input type="number" value={sample[v.name] ?? ""} onChange={(e) => setSample({ ...sample, [v.name]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <p className="text-sm">Preview result: <strong>{preview === null ? "—" : preview.toFixed(2)}</strong> <span className="text-muted-foreground">(uses the settings above, not saved yet)</span></p>

        {isAdmin ? (
          <form onSubmit={save} className="flex flex-wrap items-center gap-3">
            <Input placeholder="Reason for the change (required)" value={reason} onChange={(e) => setReason(e.target.value)} className="max-w-md" required />
            <Button type="submit" disabled={busy}>Save as new version</Button>
            <Button type="button" variant="outline" onClick={restore} disabled={busy}>Restore default</Button>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">Only administrators can change formulas.</p>
        )}
        <p className="text-xs text-muted-foreground">Changes apply to new calculations only. Records already posted keep the values they were calculated with.</p>
      </section>

      <section className="rounded-lg border bg-card p-4 space-y-2">
        <h2 className="text-base font-semibold">History</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1">Version</th><th>When</th><th>Reason</th><th>Settings</th></tr></thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.version} className="border-t">
                <td className="py-1">{h.version}</td>
                <td>{new Date(h.changed_at).toLocaleString()}</td>
                <td>{h.reason}</td>
                <td className="font-mono text-xs">{JSON.stringify(h.params)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
