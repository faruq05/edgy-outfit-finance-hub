import { createFileRoute } from "@tanstack/react-router";

// Read-only WordPress REST endpoints, all served from the ledger and module views.
// Every endpoint needs `Authorization: Bearer <WORDPRESS_API_KEY>`.
//   GET /api/wp/v1/status
//   GET /api/wp/v1/balances        account balances from the central ledger
//   GET /api/wp/v1/trial-balance   total debit vs total credit (must be balanced)
//   GET /api/wp/v1/dtf-stock       DTF pieces and value by size/type
//   GET /api/wp/v1/assets          fixed asset register with net book value

const RESOURCES = ["status", "balances", "trial-balance", "dtf-stock", "assets"] as const;
type Resource = (typeof RESOURCES)[number];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function handle(request: Request, resource: string) {
  const { authenticateWordPress } = await import("@/lib/wp-auth.server");
  const refused = await authenticateWordPress(request);
  if (refused) return refused;
  if (!RESOURCES.includes(resource as Resource)) return json({ ok: false, error: "Unknown resource" }, 404);

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin;
  const fail = (message: string) => json({ ok: false, error: message }, 500);

  switch (resource as Resource) {
    case "status":
      return json({ ok: true, service: "edgy-outfit", version: "v2" });
    case "balances": {
      const { data, error } = await db.from("ledger_account_balances").select("code,name,account_type,net_debit");
      if (error) return fail(error.message);
      return json({ ok: true, accounts: data });
    }
    case "trial-balance": {
      const { data, error } = await db.from("ledger_trial_balance").select("total_debit,total_credit,is_balanced").single();
      if (error) return fail(error.message);
      return json({ ok: true, ...data });
    }
    case "dtf-stock": {
      const { data, error } = await db.from("dtf_stock").select("name,quantity,value");
      if (error) return fail(error.message);
      return json({ ok: true, sizes: data });
    }
    case "assets": {
      const { data, error } = await db
        .from("fixed_assets")
        .select("asset_code,name,category,purchase_date,original_cost,accumulated_depreciation,salvage_value,status");
      if (error) return fail(error.message);
      const rows = (data ?? []).map((a) => ({ ...a, net_book_value: Number(a.original_cost) - Number(a.accumulated_depreciation) }));
      return json({ ok: true, assets: rows });
    }
  }
}

export const Route = createFileRoute("/api/wp/v1/$resource")({
  server: {
    handlers: {
      GET: ({ request, params }) => handle(request, params.resource),
    },
  },
});
