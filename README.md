# Edgy Outfit Finance Hub

A browser-based financial management application for Edgy Outfit. It preserves the supplied 2027 workbook's calculations while adding secure team access, imports, documents, reminders, dashboards, and saved reports.

## Included

- Dashboard with business value, cash, receivables, payables, charts, deadlines, and quick actions.
- Orders, products, purchases, expenses, wallets, dues, and capital records.
- Shareholders: asset-based business valuation, share records (opening shares, new shares, transfers, reversals), value per share, investor workflows, valuation history, and eight PDF/Excel reports.
- Validated Excel import with preview, duplicate handling, transactional updates, and import history.
- Monthly, weekly, and daily calendar views with virtual recurring reminders.
- Private PDF, image, and workbook uploads with record linking, previews, downloads, search, and administrator-only deletion.
- Monthly and yearly reports, account and expense-category summaries, CSV/PDF exports, saved snapshots, and automatic report history.
- Business, wallet, expense-category, team invitation, and report-schedule settings.
- Lovable Auth sign-in and administrator/staff roles.

## Technology

- **TanStack Start and React 19:** one full-stack TypeScript application with server-side rendering and authenticated server functions.
- **Lovable Cloud:** managed PostgreSQL database, row-level security, private file storage, and scheduled jobs.
- **Lovable Auth:** hosted account, sign-in, and sign-up pages.
- **Tailwind CSS and shadcn/ui:** responsive implementation of the supplied dark streetwear design.
- **SheetJS:** workbook parsing and validation.
- **Recharts and jsPDF:** charts and PDF reports.

Server functions are used instead of a separate API server. Database policies enforce team membership and administrator permissions; interface checks are never the only access control.

## Run locally

1. Install [Bun](https://bun.sh/).
2. Connect the project to its Lovable Cloud and Auth development environment.
3. Copy `.env.example` to `.env` only when working outside the managed editor, then fill values from the development environment. Never commit real keys.
4. Install and start:

```sh
bun install
bun run dev
```

The managed preview normally provides these values automatically.

## First administrator

An administrator creates invitations in **Settings → Team**. The invited email receives its selected role on its first successful sign-in. The initial administrator invitation is already configured through the sign-in hook; no password or role is stored in browser storage.

## Workbook import

1. Open **Excel Import**.
2. Select the supplied `.xlsx` tracker (maximum 5 MB).
3. Review section counts and validation issues.
4. Confirm the import. Supported records are inserted or updated in one database transaction, and an import-history entry is written.

Order numbers, names, and record fingerprints prevent duplicates. Calculated workbook columns are recalculated by `src/lib/finance.ts`, not imported as independent financial truth.

## Automatic reports

**Settings → Business → Automatic report schedule** supports monthly, yearly, or off. The existing scheduler checks at **00:05 UTC daily** and saves the previous completed period on the configured day (1–28). Monthly reports run every month; yearly reports run in January. Saving the same period and report type replaces its snapshot rather than duplicating it.

Recurring reminders are expanded virtually from their original date. Do not re-enable the retired duplicate-creating reminder job.

## Tests

```sh
bunx vitest run --maxWorkers=2
```

See [TESTING.md](TESTING.md) for coverage and signed-in end-to-end checks.

## Deployment and operations

- [DEPLOYMENT.md](DEPLOYMENT.md): publishing, GitHub, hosting choices, custom domains, and external configuration.
- [MAINTENANCE.md](MAINTENANCE.md): backups, recovery, monitoring, troubleshooting, and free-tier limitations.
- [TESTING.md](TESTING.md): unit, integration, security, and browser verification.

## Security notes

- Keep service credentials and cron secrets server-side. Lovable Cloud does not expose the service-role key or database password for copying.
- Documents use a private bucket, validated file signatures, bounded file sizes, and authenticated server functions.
- Only administrators can delete documents or manage invitations and roles.
- Do not add WordPress, XML-RPC, or WordPress API integration; these are outside the product requirements.
