// Shared checks for the scheduled-job endpoints (daily reminders, monthly valuation snapshot).
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/**
 * Accepts either the platform's own cron secret or a JOBS_CRON_SECRET that you set yourself, so the
 * database scheduler can call these endpoints. Returns a Response to send back when access is refused.
 */
export async function authenticateJob(request: Request): Promise<Response | null> {
  const refused = await checkJobSecret(request);
  if (refused) return refused;
  // These jobs read every record, which needs the service key. Lovable hosting has it; other hosts
  // usually do not, so point the database scheduler at the Lovable address (see DEPLOYMENT.md).
  if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return json({ ok: false, error: "This host has no SUPABASE_SERVICE_ROLE_KEY; run scheduled jobs on the Lovable-hosted address." }, 503);
  }
  return null;
}

async function checkJobSecret(request: Request): Promise<Response | null> {
  const own = process.env["JOBS_CRON_SECRET"];
  const token = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (own && token) {
    const { createHash, timingSafeEqual } = await import("node:crypto");
    const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
    if (timingSafeEqual(digest(token), digest(own))) return null;
  }
  return authenticateCronRequest(request);
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
