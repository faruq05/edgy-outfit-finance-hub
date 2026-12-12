<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Keep each navigation destination as a named child of the protected layout; a childless pathless layout conflicts with the public home route.
- Reuse RecordsPage for existing table editors and HistoryPage for read-only histories; this keeps missing upload workflows from becoming simulated controls.
- Calendar recurrence is expanded virtually from original reminder dates; never insert occurrences from the UI, to avoid month-end drift and duplicate records.
- Document uploads use an authenticated server function with file-signature validation and private storage; only administrators may delete documents.
- Automatic reports use the existing daily database scheduler and business settings; keep one snapshot per period and report type and never revive duplicate-creating reminder recurrence.
- A scheduled job (`/api/public/monthly-snapshot`, once per month, `source=scheduled`) may write the monthly valuation snapshot; pages must still never write snapshots on load. Archived rows (`archived_at`) stay in all totals and are read-only; only admins delete them.
- Share and valuation figures are recalculated on the server and written only through the admin-only database functions; the ledger is append-only (reversals, never edits), so ownership history stays auditable.
- Every UPDATE or DELETE inside a database function needs a WHERE clause; the database rejects statements without one at run time.
- Only admins write business_settings, wallets, shareholders and capital_log; staff may add expenses and purchases but must name a real wallet, and only admins edit saved expenses and accessory/asset purchases (`enforce_staff_money_rules`). Keep import_workbook's per-sheet access list in step with these rules.
- has_role/is_member only answer for the signed-in user. Open private files through the session (`storage.download`), never with shareable signed URLs. Admin-only guide text lives server-side in `src/lib/guide-content.server.ts`.
- Invitations are claimed only by a verified email that exactly matches the invite; never use pattern matching (ilike) on emails.
- Sign-in is Supabase Auth email + password (`src/lib/auth.ts`); accounts are created only by admins (`src/lib/team.functions.ts`, no sign-up, no email), not Lovable's managed sign-in, so the app runs off Lovable (Hostinger) against the owner's own Supabase project (`DEPLOYMENT.md`, `deploy/`). Lovable Cloud's own backend has Supabase email auth switched off, so password login only works on a normal Supabase project. Never commit real passwords. Do not re-add `@lovable.dev/lovable-auth-js` or `src/integrations/lovable-client.ts`. The first admin is claimed by the `claim_my_invitations` database function from the seeded invitation, never from client-side email checks.
- Signed-in pages render in the browser (`ssr: false` on `_authenticated`) because the session lives in browser storage.
- Before changing sign-in, team accounts, hosting or Supabase, read `docs/LESSONS-LEARNED.md`.
