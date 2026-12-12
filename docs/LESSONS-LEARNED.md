# Lessons learned: sign-in, hosting and Supabase (12 Dec 2026)

A plain record of what broke, why, and what fixed it. Read this before touching sign-in, team accounts,
hosting or Supabase.

## Problems and fixes

### 1. Sign-in failed on Hostinger
- **Cause:** the app used Lovable's managed sign-in. It needs secrets (`LOVABLE_AUTH_CLIENT_SECRET`,
  `LOVABLE_AUTH_SECRET`) that Lovable never shows, so they can't be copied to another host.
- **Fix:** sign-in now uses the project's own Supabase Auth (PR 9). The `@lovable.dev/lovable-auth-js`
  package and `src/integrations/lovable-client.ts` were removed.

### 2. "Email logins are disabled"
- **Cause:** Lovable Cloud's backend has Supabase email sign-in switched off. The Users page in Lovable
  controls Lovable's own login service, not that backend, so toggling its switches did nothing.
- **Fix:** run the app on the owner's own free Supabase project (`deploy/new-supabase-setup.sql`).

### 3. Email codes and invitations needed email delivery
- **Cause:** Supabase's built-in email is slow, limited and locked until SMTP is set up. Invited people
  could not get a code.
- **Fix:** removed. Sign-in is email and password, and admins create accounts in Settings → Team and share
  the details on WhatsApp. No email is sent.

### 4. Wrong Supabase URL → "Invalid path" / HTTP 404
- **Cause:** the URL contained `/rest/v1/`. Code and checks add that path themselves.
- **Fix:** use only `https://<project-ref>.supabase.co`, with no path and no trailing slash.

### 5. HTTP 401 from the keep-alive workflow
- **Cause:** the key was not a valid key for the request: the wrong key type, or a key with spaces or a
  cut-off at the end.
- **Fix:** use the publishable key (`sb_publishable_…`) from **Project Settings → API Keys → Publishable key**.
  The secret name `SUPABASE_ANON_KEY` can keep its name; only the value matters.

### 6. Legacy API keys
- Supabase is retiring legacy keys. Use publishable and secret keys in new setup. Do not disable legacy
  keys until every place (GitHub secret, Hostinger variables) has the new keys and sign-in works.

### 7. Admin role not granted to the owner account
- **Cause:** the invitation claim only trusted emails confirmed in a particular way. The owner's existing
  account did not qualify.
- **Fix:** the setup SQL makes `infoedgyoutfit@gmail.com` the admin directly, and creates its account
  with an admin-chosen password.

### 8. Lovable's Users page confused the setup
- Email code, password and sign-up toggles in Lovable's Users page do not control the Supabase project.

## Dos

- Do keep secrets out of the repo, PRs, SQL files and chat. Type them only into Supabase, GitHub secrets
  or Hostinger variables.
- Do rotate any password that was typed into chat.
- Do test each step in the platform itself, because the sandbox cannot reach Supabase or Lovable.
- Do check the Supabase URL is the bare project URL before anything else.
- Do use `publishable` keys for the browser and keep the `service_role` key on the server only.
- Do read the GitHub Actions log: the `HTTP <code>` line says which step failed (404 = URL, 401 = key).
- Do change one thing at a time and rerun the same check after each change.

## Don'ts

- Don't put a real password, service_role key or any secret in code, docs, tests, SQL files or PRs.
- Don't add `/rest/v1` or any path to `SUPABASE_URL`.
- Don't use the service_role key in the browser or in `VITE_` variables.
- Don't re-add `@lovable.dev/lovable-auth-js` or `src/integrations/lovable-client.ts`.
- Don't rely on Lovable's Users page to fix Supabase sign-in.
- Don't disable legacy keys until the new keys are proven.
- Don't assume a check passed without reading its output.
