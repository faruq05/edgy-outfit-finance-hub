#!/usr/bin/env bash
# Exports the app's Supabase data to backup/restorev1/db/ (run on a machine that has the DB URL).
#
#   DATABASE_URL='postgresql://postgres.<ref>:<db-password>@aws-0-<region>.pooler.supabase.com:5432/postgres' \
#     bash scripts/backup-db.sh
#
# Writes:
#   db/schema-<stamp>.sql   schema of the public schema (for reference; restore uses deploy/new-supabase-setup.sql)
#   db/data-<stamp>.dump    data of the public schema, pg custom format (restore with pg_restore or restorev1.sh)
#   db/auth-users-<stamp>.csv  login accounts (email, id, role metadata). Passwords are NOT exported.
#
# The dumps contain personal and financial data. They are git-ignored; keep them encrypted and off-site.
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to the Supabase Postgres connection string (never commit it)}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/backup/restorev1/db"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"

pg_dump "$DATABASE_URL" --schema=public --schema-only --no-owner --no-privileges \
  --file "$OUT/schema-$STAMP.sql"

pg_dump "$DATABASE_URL" --schema=public --data-only --no-owner --no-privileges \
  --format=custom --file "$OUT/data-$STAMP.dump"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "\copy (select id, email, created_at, last_sign_in_at, raw_app_meta_data, raw_user_meta_data from auth.users order by created_at) to '$OUT/auth-users-$STAMP.csv' csv header"

echo "Backup written to $OUT (stamp $STAMP)"
echo "Encrypt before storing off-site, e.g.: gpg -c $OUT/data-$STAMP.dump"
