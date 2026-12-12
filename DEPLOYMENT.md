# Deployment and hosting

## Recommended: publish from Lovable

The current application is configured for Lovable's managed preview, Cloud database, Auth, storage, and scheduler.

1. Run the unit tests and signed-in browser checks in [TESTING.md](TESTING.md).
2. Commit and push the connected GitHub branch.
3. Choose **Publish** in the Lovable project.
4. Confirm the published sign-in, workbook import, document upload/download, report save, and sign-out flows.
5. Add a custom domain in the project's domain settings and use the DNS records shown there. HTTPS is managed by the hosting platform.

Database schema changes are applied through Lovable Cloud migrations before publishing the code that uses them. The preview and published app share the project's Cloud instance, so treat imports and deletions in preview as real data changes.

## Sign-in

Sign-in is email and password through the project's Cloud user accounts (Supabase Auth), so it works on
Lovable hosting and on any other host. It does not use Lovable's managed sign-in service, whose secrets
(`LOVABLE_AUTH_*`) cannot be read out of Lovable and only work on Lovable hosting.

- In Lovable: **More → Users → Settings → Sign in methods → Email: Enabled**. Keep email confirmation on;
  an invitation is claimed only after the invited address is confirmed from its inbox
  (`claim_my_invitations`, from `phase7-supabase-auth.sql`).
- **More → Users → Settings → Advanced**: set **Site URL** to the main address people use, and add every
  address the app is served from to **Redirect URLs** as `https://your-domain/**`.
- New teammates: admin invites the email in **Settings → Team**; the teammate chooses **Sign in → Create an
  account** with that email and opens the confirmation link.

## Hostinger (Node.js web app)

The build targets a Node server outside Lovable (`nitro.preset: "node-server"` in `vite.config.ts`;
Lovable's own builds still use their Cloudflare target).

- Build command `npm run build`, entry file `.output/server/index.mjs`, Node 22 or newer.
- Environment variables (all public values from the repository's `.env`; `VITE_` ones are baked in at build,
  so redeploy after changing them): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
  `VITE_SUPABASE_PROJECT_ID`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PROJECT_ID`.
- Leave out `LOVABLE_AUTH_*`, `LOVABLE_API_KEY`, `LOVABLE_CRON_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`:
  Lovable never shows their values and the app no longer needs them for sign-in or pages.
- Scheduled jobs (reminder emails, monthly snapshot) need the service key, so keep the database scheduler
  (`phase5-scheduled-jobs.sql`) pointed at the Lovable-hosted address. On a host without the key these
  endpoints answer 503.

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
| Hostinger Node.js web app | Works | See the Hostinger section above. Scheduled jobs stay on the Lovable address. |
| Hostinger shared PHP hosting | Not supported | Shared PHP hosting does not provide the required full-stack React server runtime. |
| Hostinger VPS | Possible but higher maintenance | Requires a compatible server adapter, process supervision, HTTPS, deployment automation, environment secrets, monitoring, and backup operations. |

Changing hosting providers is a deployment migration, not only a file upload. Keep Lovable Cloud and Auth configuration consistent, update callback URLs, and verify scheduled jobs at the new stable URL.

## External configuration checklist

- Cloud user sign-in settings: Email enabled, email confirmation on, Site URL and Redirect URLs for every domain.
- Initial administrator invitation and subsequent team invitations.
- Production custom domain and Auth callback URLs.
- Cloud database migrations and private storage policies.
- Daily report schedule and selected frequency in **Settings → Business**.
- Regular database backup/export and an off-site copy.

No WordPress or XML-RPC service is required or supported.
