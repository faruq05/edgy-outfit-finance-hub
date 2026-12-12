# Deployment and hosting

## Recommended: publish from Lovable

The current application is configured for Lovable's managed preview, Cloud database, Auth, storage, and scheduler.

1. Run the unit tests and signed-in browser checks in [TESTING.md](TESTING.md).
2. Commit and push the connected GitHub branch.
3. Choose **Publish** in the Lovable project.
4. Confirm the published sign-in, workbook import, document upload/download, report save, and sign-out flows.
5. Add a custom domain in the project's domain settings and use the DNS records shown there. HTTPS is managed by the hosting platform.

Database schema changes are applied through Lovable Cloud migrations before publishing the code that uses them. The preview and published app share the project's Cloud instance, so treat imports and deletions in preview as real data changes.

## Own Supabase project (needed for Hostinger or any non-Lovable host)

Lovable Cloud's Users page controls Lovable's own login service, and its backend has Supabase's email sign-in
turned off (the error is "Email logins are disabled"). Its secrets (`LOVABLE_AUTH_*`, the service key) can't be
read out of Lovable. So the app runs off Lovable against its own free Supabase project.

Sign-in is email + password (`src/lib/auth.ts`). Nobody can sign themselves up and no email is ever sent:
an admin creates each account in **Settings → Team** (role, email, password) and shares the email and
password on WhatsApp. The server function that does this (`src/lib/team.functions.ts`) needs
`SUPABASE_SERVICE_ROLE_KEY` and checks that the caller is an admin.

1. Create a project at supabase.com (free plan). Note the database password.
2. **SQL Editor → New query**: paste all of `deploy/new-supabase-setup.sql` and Run, once. It builds every table,
   policy and the private `documents` bucket, and invites `infoedgyoutfit@gmail.com` as admin.
3. **Authentication → Sign In / Providers**: keep **Email** enabled and turn **OFF** "Allow new users to sign up"
   (admin-created accounts still work). No SMTP or email template is needed.
4. **Authentication → Users → Add user → Create new user**: email `infoedgyoutfit@gmail.com`, a password you
   choose, and tick **Auto Confirm User**. That account becomes admin the first time it signs in
   (`claim_my_invitations`). Change the password afterwards with the key icon in the app.
5. **Project Settings → API**: copy the Project URL, the anon (publishable) key, the service_role key and the
   project reference (the id in the URL).
6. Hostinger **Environment variables** (set them before the build, then redeploy):
   `VITE_SUPABASE_URL` and `SUPABASE_URL` = Project URL; `VITE_SUPABASE_PUBLISHABLE_KEY` and
   `SUPABASE_PUBLISHABLE_KEY` = anon key; `VITE_SUPABASE_PROJECT_ID` and `SUPABASE_PROJECT_ID` = project
   reference; `SUPABASE_SERVICE_ROLE_KEY` = service_role key (server only, never `VITE_`). Optional for
   emails: `JOBS_CRON_SECRET`, `RESEND_API_KEY`, `REMINDER_EMAIL_FROM`, `REMINDER_EMAIL_TO`.
7. Hostinger Node.js app: build `npm run build`, entry file `.output/server/index.mjs`, Node 22 or newer.
8. Open the site, press **Sign in**, use the email and password from step 4. Then add the team in Settings → Team.
9. Reminder emails and the monthly snapshot: replace the two placeholders in
   `deploy/new-supabase-scheduled-jobs.sql` and run it in the SQL Editor.

Never put a real password in the repository, a pull request or an SQL file; type it only in Supabase or the app.

The build targets a Node server outside Lovable (`nitro.preset: "node-server"` in `vite.config.ts`);
Lovable's own builds still use their Cloudflare target. Existing records in Lovable Cloud are not copied;
move them with the Excel export and import, or start fresh.

## GitHub setup

1. Create a private GitHub repository.
2. Connect it from the Lovable project's GitHub settings, or add it as the local Git remote.
3. Commit source, migrations, tests, and documentation. Do not commit `.env`, credentials, uploaded private documents, dependencies, or generated build output.
4. Push the connected branch. Subsequent Lovable commits synchronize with GitHub.

```sh
git remote add origin <your-private-repository-url>
git push -u origin <connected-branch>
```

## Hosting comparison

| Option | Fit for this project | Notes |
| --- | --- | --- |
| Lovable publishing | Best fit | Uses the existing Auth, Cloud, scheduled jobs, preview, and deployment workflow with the least configuration. |
| Vercel | Possible with additional setup | TanStack Start is supported, but the current Worker-oriented build, Auth callbacks, environment variables, and scheduled callback target must be configured and tested separately. |
| Hostinger Node.js web app | Works | Needs your own Supabase project (section above). |
| Hostinger shared PHP hosting | Not supported | Shared PHP hosting does not provide the required full-stack React server runtime. |
| Hostinger VPS | Possible but higher maintenance | Requires a compatible server adapter, process supervision, HTTPS, deployment automation, environment secrets, monitoring, and backup operations. |

Changing hosting providers is a deployment migration, not only a file upload. Keep Lovable Cloud and Auth configuration consistent, update callback URLs, and verify scheduled jobs at the new stable URL.

## External configuration checklist

- Supabase Authentication: email enabled, public sign-ups off, first admin created by hand.
- Initial administrator invitation and subsequent team invitations.
- Production custom domain and Auth callback URLs.
- Cloud database migrations and private storage policies.
- Daily report schedule and selected frequency in **Settings → Business**.
- Regular database backup/export and an off-site copy.

No WordPress or XML-RPC service is required or supported.
