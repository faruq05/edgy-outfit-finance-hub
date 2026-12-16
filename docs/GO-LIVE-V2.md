# V2 go-live report and rollback plan

Status: NOT READY TO GO LIVE. V1 stays live until the live checks below pass and Omor approves.

## Shared database: read this first

The 01 Jan 2027 reset was run on Omor's Supabase project. If the live V1 site uses that same project, V1 has
shown no transactions since the reset. Its data is safe in the backup schema `reset_backup_20261215`.
Decide one of these before anything else:
- Restore now, with `deploy/v2-reset-rollback.sql`. V1 shows its old data again. The reset is undone.
- Keep the reset, and take V2 live soon, so the empty state is short-lived.

## Checks done (not on live data)

- SQL, on a local Postgres copy (PGlite): orders 33, reports 5, commission and shareholders 12, reset 8,
  reset rollback 2 (all pass).
- Application: type check clean, 143 unit tests pass, production build and lint pass for the new files.
- Browser (Chromium, Supabase calls answered by fixture data): Commission, Shareholders, Orders, Reports,
  Dashboard, Add person, owner and period accruals, payments and voids. All pass after one fix (new order starts
  with a product line). These show the screens and what they send. They do not show what the live database returns.

## Live checks still needed (Omor, on the live project, after deploy)

1. Dashboard figures show with no errors.
2. Reports: profit and loss and balance sheet say "Balanced", and the trial balance is balanced.
3. Orders: multi-product order, partial payment, delivery, then paid, due and advance are right.
4. Commission: add a person, accrue against that order, pay part of it out.
5. Shareholders: record one investment, save a valuation.
6. Dues and expenses: add one of each and check they show in the reports.

## Verified state (read-only checks, 15 Dec 2026, evening)

- V2 target project: Supabase project `kxidhggmwpnazyhtgsit` ("acounts edgyoutfit", created 12 Dec 2026).
  It is not the V1 backend: the app's `.env` points at Lovable Cloud project `nftolfcpqnalvaqznquo`, and
  that is V1. Do not run anything against that one for V2.
- Supabase MCP tools: they can run SQL and migrations, and list projects, but they have no full database dump.
  A dump of schema, data, roles and auth users needs `pg_dump` on Omor's computer.
- The container cannot reach the project's database or its API host (network policy). So the dump, the schema
  dump and the checksums cannot be made from here, and nothing was written to disk outside the repo.
- Reset state, read-only SELECTs: backup schema `reset_backup_20261215` exists; ledger_entries, ledger_lines,
  expenses, sales_orders, orders: 0 rows; wallets: 6; shareholders: 4; products: 0; customers: 0.
- The reset backup holds ZERO rows in every table. Nothing transactional existed before the reset, and products
  were never in the copy list. So the backup schema is not a recovery point for data. The real recovery point is
  the full Supabase backup and pg_dump below.

## Production backup (before any V2 SQL or deploy)

Status: NOT YET TAKEN. The container cannot reach the database. Omor runs this on his own computer:

```
DATABASE_URL='<connection string from Supabase: Project settings > Database>' ./scripts/backup-db.sh ~/edgy-backups
```

It writes a full dump, a schema dump and checksums to a timestamped folder. Keep the folder outside the repo.
Then record the UTC time printed here: BACKUP TIME = ________ (NOT TAKEN YET; do not fill this in until the files exist).

Also keep the Supabase dashboard backup (Database, then Backups) as a second copy, and note its time.

## SQL order for V2

Run in the Supabase SQL editor, in order (each file is safe to re-run):
1 v2-ledger-setup, 2 v2-assets-setup, 3 v2-dtf-setup, 4 v2-formulas-setup, 5 v2-expense-ledger-setup,
6 v2-dues-ledger-setup, 7 v2-purchases-ledger-setup, 8 v2-orders-ledger-setup, 9 v2-orders-upgrade-setup,
10 v2-reports-setup, 11 v2-commission-shareholders-setup.
The reset (`v2-reset-2027`) has already run. Do not run it again: it refuses to, and the backup schema marks it done.

## Rollback

- App code: redeploy the V1 code. V1 is on the default branch (commit 150aa61, the last commit before V2 work).
  Keep that deployment ready until V2 has passed its live checks.
- Data: if the reset must be undone, run `deploy/v2-reset-rollback.sql` once. It restores transaction rows from
  `reset_backup_20261215`. Tested on a local copy: restored ledger entries match the pre-reset count, and the
  trial balance holds.
- The V2 SQL tables are new and do not change V1 tables, except the reset and the old orders trigger removal
  (orders stay readable). A V1 rollback therefore does not need the V2 tables dropped.

## Known gaps (not blocking go-live)

- Old one-line orders are not copied into the new order tables. They stay visible, read only.
- Formula version is not recorded on each posting.
- WordPress write endpoints are not built. Read endpoints stay closed until the owner adds the key.

## Merge and restore plan (prepared, NOT executed)

Facts checked on 16 Dec 2026:
- Repository: faruq05/edgy-outfit-finance-hub (the only repo for this work).
- V1 restore point: `main` at commit 150aa61 (the V1 source and its deployment configuration).
- V2 branch: `claude/project-thread-j5g5qn` at 6ebd7dc. It is 26 commits ahead of `main`, and `main` has none
  that the V2 branch lacks. So V2 is a fast-forward of `main`.
- A dry-run merge of V2 into main has no conflicts. Local tests (143) and the production build pass on V2.
- Nothing has been pushed to `main`, and nothing has been deployed.

Steps, in order, once Omor gives explicit go-ahead:
1. Back up V1's production database with `scripts/backup-db.sh`. Verify the dump with `pg_restore --list`.
   Record the UTC time as BACKUP TIME in this file. Keep the backup outside the repo.
2. Keep the V1 restore point: tag `v1-restore` on 150aa61 and push the tag. Do not delete it.
3. Products: Omor confirms whether products should exist. Restore them first if they should.
4. Merge: fast-forward `main` to 6ebd7dc. Do not force-push. Keep `claude/project-thread-j5g5qn`.
5. Deploy `main` to the production host. Set the V2 Supabase variables there. The service-role key stays
   server-side only.
6. Verify the live site: sign in, dashboard, reports balance, one order with a payment, commission, shareholders.
7. If V2 fails: redeploy commit 150aa61 (the `v1-restore` tag) on the host. The V1 database is restored from
   the backup in step 1. The V2 reset is reversed with `deploy/v2-reset-rollback.sql` only if needed.
