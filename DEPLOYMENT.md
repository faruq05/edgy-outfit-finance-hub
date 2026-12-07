# Deployment and hosting

## Recommended: publish from Lovable

The current application is configured for Lovable's managed preview, Cloud database, Auth, storage, and scheduler.

1. Run the unit tests and signed-in browser checks in [TESTING.md](TESTING.md).
2. Commit and push the connected GitHub branch.
3. Choose **Publish** in the Lovable project.
4. Confirm the published sign-in, workbook import, document upload/download, report save, and sign-out flows.
5. Add a custom domain in the project's domain settings and use the DNS records shown there. HTTPS is managed by the hosting platform.

Database schema changes are applied through Lovable Cloud migrations before publishing the code that uses them. The preview and published app share the project's Cloud instance, so treat imports and deletions in preview as real data changes.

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
| Hostinger shared hosting | Not recommended | Shared PHP hosting does not provide the required full-stack React server runtime and background job model. |
| Hostinger VPS | Possible but higher maintenance | Requires a compatible server adapter, process supervision, HTTPS, deployment automation, environment secrets, monitoring, and backup operations. |

Changing hosting providers is a deployment migration, not only a file upload. Keep Lovable Cloud and Auth configuration consistent, update callback URLs, and verify scheduled jobs at the new stable URL.

## External configuration checklist

- Managed Auth sign-in methods and hosted-page settings.
- Initial administrator invitation and subsequent team invitations.
- Production custom domain and Auth callback URLs.
- Cloud database migrations and private storage policies.
- Daily report schedule and selected frequency in **Settings → Business**.
- Regular database backup/export and an off-site copy.

No WordPress or XML-RPC service is required or supported.
