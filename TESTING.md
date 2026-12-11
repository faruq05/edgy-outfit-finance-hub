# Testing

## Automated checks

Run:

```sh
bunx vitest run --maxWorkers=2
```

Current suites cover:

- Protected navigation destinations and global search rendering.
- Workbook column mapping, opening balances, required fields, unsupported statuses, and duplicate order handling.
- Calendar ranges, daylight-saving-safe date arithmetic, month-end recurrence, leap years, and reminder status.
- Share rules: net valuation, value per share, ownership percentages that total 100%, new-share dilution, transfers, reversals, and ownership on a past date.
- Monthly/yearly report periods, concrete financial totals, category summaries, account balances, and malformed saved reports.

Run tests after changing financial formulas, import mappings, access rules, recurrence, report periods, or limits. Add a focused test for every changed business rule.

## Signed-in browser checklist

Use the app test account, never an owner's credentials. Preview and published environments share the Cloud database; use identifiable test records and clean them up safely.

1. **Authentication:** sign in, reload, open account management, sign out, and confirm protected pages remain inaccessible after reload.
2. **Navigation/search:** open every sidebar destination and search for an existing order, product, document, and reminder.
3. **Records:** add and edit a record, filter and sort it, export CSV, then remove the test record where permitted.
4. **Excel import:** upload the supplied workbook, inspect preview counts and issues, confirm import, verify history, and spot-check orders and opening settings. Re-import to confirm updates do not create duplicates.
5. **Calendar:** create a reminder, verify it after reload, test monthly/weekly/daily views and recurrence, mark it done, and delete the test reminder.
6. **Documents:** upload a small valid PDF, search for it, preview and download it, confirm an invalid file is rejected, and delete it as an administrator.
7. **Dashboard/reports:** confirm charts and deadlines, create monthly and yearly reports, export CSV/PDF, save a snapshot, and reopen it from history.
8. **Settings:** save business/report settings, manage a wallet/category, invite a test email as staff, and confirm staff cannot manage team access or delete documents.
9. **Shareholders:** as an administrator set opening shares, add a manual asset, issue new shares to a new investor, record and reverse a transfer, save a snapshot, and download a PDF and an Excel report. Share records cannot be deleted in the app, so remove test rows through Lovable afterwards.
10. **Automation:** after the configured run, confirm one snapshot for the period and no duplicated recurring reminders.

Record any unchecked path explicitly in the delivery note.

## Security verification

- Signed-out users must not read protected pages, records, report snapshots, or private documents.
- Staff must not call administrator document deletion or team-management operations directly.
- Upload validation must check file content, not only extension.
- Public scheduled endpoints, if added, must authenticate the caller before any privileged read or write.
- Never expose service credentials in browser code, logs, route data, screenshots, or test output.

## Build verification

The managed preview runs build and TypeScript checks after edits. Check its latest build log before release. A successful unit-test run alone does not prove browser authentication, storage, scheduled jobs, or deployment configuration.
