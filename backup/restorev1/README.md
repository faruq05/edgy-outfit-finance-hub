# restorev1 backup and restore

**restorev1** is the full backup of the Edgy Outfit Finance Hub site as it was on 15 Dec 2026.
It has two parts: the code (in this folder) and the data (a Supabase export made with `scripts/backup-db.sh`).

## What is in this folder

| File | What it is |
| --- | --- |
| `edgy-finance-restorev1.bundle` | Git bundle of the code at the snapshot commit (see `manifest.json`). Holds full history. |
| `manifest.json` | Commit, date, what the snapshot covers and what it does not. |
| `db/` | Database exports, created by `scripts/backup-db.sh`. Git-ignored: personal and financial data. |
| `README.md` | This runbook. |

Code restore path: `scripts/restorev1.sh`. Database export: `scripts/backup-db.sh`.
The database schema for a fresh Supabase project is `deploy/new-supabase-setup.sql` (run once).

## What is NOT in the backup

- **Secrets.** Hostinger environment variables and the Supabase service-role key are not in the repo. Keep them in a password manager. The variable names are listed in `DEPLOYMENT.md`, step 6.
- **Passwords.** Supabase never exports password hashes. Auth users are restored by re-creating them (step 4 below).
- **Uploaded documents.** Private documents live in the Supabase Storage bucket `documents`. Download them from the dashboard or with the Storage API and keep them with the data dump.
- **Lovable Cloud data.** The Lovable project has its own database. This backup covers the Supabase project the site runs on now (Hostinger). If Lovable data is needed, export it from Lovable's Cloud dashboard.

## Taking a fresh data backup (do this before any risky change)

Needs the Supabase connection string (Project Settings → Database). Type it in the shell only; never commit it.

```sh
DATABASE_URL='postgresql://...' bash scripts/backup-db.sh
gpg -c backup/restorev1/db/data-<stamp>.dump   # encrypt before storing off-site
```

Record the date and the commit hash in `manifest.json` or in the backup log.

## Restoring: "restorev1"

Run this on a machine with `git`, `bun` (or Node 22+), `psql` and `pg_restore`.

1. **Get a new, empty Supabase project** (free plan is fine). Keep the old project if it still exists.
2. **Unpack the code and build.**
   ```sh
   bash scripts/restorev1.sh /tmp/edgy-restorev1
   ```
   This clones from the bundle, installs with the lockfile and runs `bun run build`.
3. **Set Hostinger (or local) environment variables** from `DEPLOYMENT.md`, step 6, pointing at the new project. The service-role key is server-only. Then redeploy.
4. **Restore the data** (only into an empty project; the script refuses otherwise):
   ```sh
   RESTORE_DATABASE_URL='postgresql://...' DATA_DUMP=backup/restorev1/db/data-<stamp>.dump \
     bash scripts/restorev1.sh /tmp/edgy-restorev1 --with-db
   ```
   The first step applies `deploy/new-supabase-setup.sql`, then loads the data.
5. **Recreate the login accounts.** In Supabase Authentication → Users, add each person from `db/auth-users-<stamp>.csv` with a new password, tick Auto Confirm. Then turn off "Allow new users to sign up" (see `DEPLOYMENT.md`).
6. **Restore the documents** into the `documents` bucket, if they were exported.
7. **Scheduled jobs** (reminder emails, monthly snapshot): run `deploy/new-supabase-scheduled-jobs.sql` after replacing its placeholders.
8. **Check:** sign in, record counts and financial totals against the export, team roles, one document download, one report save.

## Notes

- The restore is not automatic on a live site. Restoring into the live project will fail on its first step, by design.
- Schema changes after this snapshot must go through Lovable migrations (`AGENTS.md`). A restore brings back the schema of commit `manifest.json.commit` only.
