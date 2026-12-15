import { useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useTable } from "@/lib/data";
import { assetMonthlyCharge, round2 } from "@/lib/v2/formulas";

/**
 * Posts one month's depreciation for every active asset. Runs only when the person presses the button,
 * never on page load. The database refuses a second posting for the same asset and month.
 */
export function AssetDepreciation() {
  const assets = useTable("fixed_assets");
  const qc = useQueryClient();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);

  async function run() {
    const period = `${month}-01`;
    const active = (assets.data ?? []).filter((a) => a.status === "active");
    if (!active.length) {
      toast.error("No active assets to depreciate.");
      return;
    }
    setBusy(true);
    let posted = 0;
    let failed = 0;
    for (const a of active) {
      const amount = assetMonthlyCharge({
        method: a.depreciation_method as "straight_line" | "reducing_balance",
        cost: Number(a.original_cost),
        salvage: Number(a.salvage_value),
        usefulLifeYears: a.useful_life_years === null ? null : Number(a.useful_life_years),
        rate: a.depreciation_rate === null ? null : Number(a.depreciation_rate),
        accumulated: Number(a.accumulated_depreciation),
      });
      if (amount <= 0) continue;
      const { error } = await supabase.rpc("post_asset_depreciation", {
        _asset_id: a.id,
        _period: period,
        _amount: round2(amount),
      });
      if (error) failed += 1;
      else posted += 1;
    }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["table"] });
    if (failed) toast.error(`${failed} asset(s) could not be depreciated. Check the Activity log.`);
    toast.success(`Depreciation posted for ${posted} asset(s) for ${month}.`);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" aria-label="Depreciation month" />
      <Button type="button" onClick={run} disabled={busy || assets.isLoading}>
        {busy ? "Posting…" : "Post depreciation for month"}
      </Button>
    </div>
  );
}
