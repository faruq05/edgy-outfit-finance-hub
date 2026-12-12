import { createFileRoute } from "@tanstack/react-router";

/**
 * Emails a daily summary (reminders, dues, low stock) to the administrators. Called by the database
 * scheduler. Needs RESEND_API_KEY; optional REMINDER_EMAIL_FROM and REMINDER_EMAIL_TO (comma separated).
 */
async function run(request: Request) {
  const { authenticateJob, json } = await import("@/lib/jobs.server");
  const refused = await authenticateJob(request);
  if (refused) return refused;
  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) return json({ ok: false, error: "RESEND_API_KEY is not set." }, 500);

  const { supabaseAdmin: sb } = await import("@/integrations/supabase/client.server");
  const { buildDigest } = await import("@/lib/digest");
  const get = async (table: "orders" | "products" | "inventory_purchases" | "dues" | "reminders" | "business_settings" | "invitations") => {
    const { data, error } = await sb.from(table).select("*");
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []) as never[];
  };
  try {
    const [orders, products, inventory, dues, reminders, settings, invitations] = await Promise.all([
      get("orders"), get("products"), get("inventory_purchases"), get("dues"), get("reminders"), get("business_settings"), get("invitations"),
    ]);
    const daysAhead = Number((settings[0] as { reminder_days_ahead?: number } | undefined)?.reminder_days_ahead ?? 7);
    // Dhaka is UTC+6, so "today" is worked out there, not in UTC.
    const today = new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
    const digest = buildDigest({ orders, products, inventory, dues }, reminders, today, daysAhead);
    if (!digest) return json({ ok: true, sent: false, reason: "nothing to report today" });

    const override = (process.env["REMINDER_EMAIL_TO"] ?? "").split(",").map((v) => v.trim()).filter(Boolean);
    const admins = (invitations as { email: string; role: string }[]).filter((i) => i.role === "admin").map((i) => i.email);
    const to = [...new Set(override.length ? override : admins)];
    if (!to.length) return json({ ok: false, error: "No administrator email found." }, 500);

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env["REMINDER_EMAIL_FROM"] ?? "Edgy Outfit <onboarding@resend.dev>", to, subject: digest.subject, text: digest.text, html: digest.html }),
    });
    if (!res.ok) return json({ ok: false, error: `Email service said ${res.status}: ${(await res.text()).slice(0, 300)}` }, 502);
    return json({ ok: true, sent: true, recipients: to.length, items: digest.items.length, lowStock: digest.lowStock.length });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 500);
  }
}

export const Route = createFileRoute("/api/public/send-reminders")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
