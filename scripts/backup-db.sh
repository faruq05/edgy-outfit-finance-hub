#!/usr/bin/env bash
# Take a full backup of the production Supabase database before any V2 SQL or deploy.
# Usage (run on your own computer, not in the repo):
#   DATABASE_URL='postgresql://...' ./scripts/backup-db.sh ~/edgy-backups
# DATABASE_URL is the connection string from Supabase: Project settings, Database. Never commit it.
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL to the Supabase connection string}"
dest="${1:-./edgy-backups}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dir="$dest/$stamp"
mkdir -p "$dir"
pg_dump "$DATABASE_URL" --no-owner --no-privileges --format=custom --file "$dir/full.dump"
pg_dump "$DATABASE_URL" --no-owner --no-privileges --schema-only --file "$dir/schema.sql"
( cd "$dir" && (sha256sum full.dump schema.sql 2>/dev/null || shasum -a 256 full.dump schema.sql) > SHA256SUMS )
echo "Backup written to $dir at $stamp (UTC)."
echo "Record this time in docs/GO-LIVE-V2.md before running any V2 SQL."
