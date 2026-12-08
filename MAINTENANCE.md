# Maintenance, backup, and recovery

## Routine maintenance

- Review failed sign-ins and application errors after releases.
- Review import history for skipped rows and validation issues.
- Check report history after each scheduled period.
- Test document preview/download and Auth sign-in monthly.
- Keep dependencies updated in small, tested changes.
- Review team invitations and remove access that is no longer needed.
- Keep the duplicate-creating recurring-reminder job retired; recurrence is virtual.

## Backups

Lovable Cloud is a managed service, but a managed database is not a substitute for a recovery plan. Free tiers can have limited retention, compute, storage, and transfer allowances.

1. Use the Cloud backup/export facilities available to the project.
2. Export a database backup before destructive migrations or large workbook imports.
3. Keep an encrypted off-site copy of critical exports and business documents.
4. Record the backup date, schema version, and the application commit that used it.
5. Test restoration periodically; an untested backup is not a verified recovery path.

The application does not claim automatic database backups. Scheduled report generation is not a backup because snapshots contain only report summaries.

## Recovery

1. Stop imports and administrative edits while assessing the issue.
2. Preserve current logs and identify the last known-good backup and application commit.
3. Restore to an isolated environment first when possible.
4. Apply only the migrations needed for that application version.
5. Verify record counts, financial totals, team roles, private documents, and sign-in.
6. Resume normal use only after reconciliation. Document any unavoidable data gap.

## Troubleshooting

- **Access pending:** confirm the account signed in with the invited email and that an administrator invitation exists in Settings → Team.
- **Import skipped rows:** open the validation issues in the preview, correct the workbook, and re-import. Supported duplicates are updated rather than duplicated.
- **Missing report:** check report frequency, report day, and report history. Monthly reports save the previous month; yearly reports save the previous year in January.
- **Document rejected:** use a genuine PDF, PNG, JPEG, or XLSX under 20 MB. Renaming an unsupported file does not make it valid.
- **No recurring duplicates:** this is intentional. The calendar derives occurrences from the original reminder.
- **Permission error:** verify team membership and role. Do not weaken row-level security to bypass an error.
- **Publish-only server error:** check Worker-compatible dependencies and server-only imports; local Node behavior alone is insufficient.

## Scheduled jobs

The report scheduler checks daily at 00:05 UTC. It writes at most one snapshot per period and report type and updates an existing snapshot on conflict. Changes to its timing or target must preserve caller authentication and be tested after deployment.
