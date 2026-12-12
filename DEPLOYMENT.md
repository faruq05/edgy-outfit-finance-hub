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
read out of Lovable. So the app runs off Lovable against its own free Supabase project. Sign-in is an emailed
6-digit code (`src/lib/auth.ts`); access still needs an invitation.

1. Create a project at supabase.com (free plan). Note the database password.
2. **SQL Editor → New query**: paste all of `deploy/new-supabase-setup.sql` and Run, once. It builds every table,
   policy, the private `documents` bucket, and invites `infoedgyoutfit@gmail.com` as the only admin.
3. **Authentication → Emails → SMTP Settings → Set up SMTP** (Supabase's built-in email only reaches your own
   team and sends very few per hour, and templates stay locked until SMTP is set). Easiest: Gmail. In the Google
   account of the sending address turn on 2-Step Verification, then create an **App password** (Google Account →
   Security → App passwords). In Supabase use host `smtp.gmail.com`, port `465`, username the Gmail address,
   password the App password, sender email the same Gmail address, sender name `Edgy Outfit`. Save.
   Then in **Authentication → Emails → Templates**, edit **Magic Link** and **Confirm signup**: set the body to
   `<p>Your Edgy Outfit code is <b>{{ .Token }}</b></p><p><a href="{{ .ConfirmationURL }}">Or click here to sign in</a></p>`.
   Keep **Confirm email** on under Sign In / Providers → Email. The sign-in link also works without editing the template.
4. **Authentication → URL Configuration**: set **Site URL** to your Hostinger address.
5. **Project Settings → API**: copy the Project URL, the anon (publishable) key and the service_role key,
   and the project reference (the id in the URL).
6. Hostinger **Environment variables** (set them before the build, then redeploy):
   `VITE_SUPABASE_URL` and `SUPABASE_URL` = Project URL; `VITE_SUPABASE_PUBLISHABLE_KEY` and
   `SUPABASE_PUBLISHABLE_KEY` = anon key; `VITE_SUPABASE_PROJECT_ID` and `SUPABASE_PROJECT_ID` = project
   reference; `SUPABASE_SERVICE_ROLE_KEY` = service_role key (server only, never `VITE_`). Optional for
   emails: `JOBS_CRON_SECRET`, `RESEND_API_KEY`, `REMINDER_EMAIL_FROM`, `REMINDER_EMAIL_TO`.
7. Hostinger Node.js app: build `npm run build`, entry file `.output/server/index.mjs`, Node 22 or newer.
8. Open the site, **Sign in**, enter `infoedgyoutfit@gmail.com`, type the emailed code. That account becomes admin.
9. Reminder emails and the monthly snapshot: replace the two placeholders in
   `deploy/new-supabase-scheduled-jobs.sql` and run it in the SQL Editor.

The Supabase free plan sends few auth emails per hour; add custom SMTP (Authentication → SMTP, e.g. Resend)
once the team grows.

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

- Supabase Authentication: email enabled, Confirm email on, code email template, Site URL for the domain.
- Initial administrator invitation and subsequent team invitations.
- Production custom domain and Auth callback URLs.
- Cloud database migrations and private storage policies.
- Daily report schedule and selected frequency in **Settings → Business**.
- Regular database backup/export and an off-site copy.

No WordPress or XML-RPC service is required or supported.
