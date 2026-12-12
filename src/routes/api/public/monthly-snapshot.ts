import { createFileRoute } from "@tanstack/react-router";

/** Saves one valuation snapshot per month. Called by the database scheduler; safe to call repeatedly. */
async function run(request: Request) {
  const { authenticateJob, json } = await import("@/lib/jobs.server");
  const refused = await authenticateJob(request);
  if (refused) return refused;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { writeSnapshot } = await import("@/lib/shares.server");

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const { data: existing, error } = await supabaseAdmin
    .from("valuation_snapshots")
    .select("id")
    .eq("source", "scheduled")
    .gte("snapshot_at", monthStart)
    .limit(1);
  if (error) return json({ ok: false, error: error.message }, 500);
  if (existing?.length) return json({ ok: true, skipped: "already saved this month" });
  try {
    await writeSnapshot(supabaseAdmin, null, "scheduled", null, "Automatic monthly snapshot");
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500);
  }
  return json({ ok: true, saved: true });
}

export const Route = createFileRoute("/api/public/monthly-snapshot")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
