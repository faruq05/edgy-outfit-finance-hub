#!/usr/bin/env bash
# restorev1: rebuilds the site from the restorev1 snapshot and, optionally, restores the data.
#
# Usage:
#   bash scripts/restorev1.sh <target-dir>                       # code only: unpack, install, build
#   RESTORE_DATABASE_URL='postgresql://...' \
#   DATA_DUMP=backup/restorev1/db/data-<stamp>.dump \
#     bash scripts/restorev1.sh <target-dir> --with-db           # also apply schema and data
#
# Target DB must be a NEW, empty Supabase project. The script stops if public tables already exist.
# Auth users are not restored: recreate them in Supabase Authentication (see README.md, step 4).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUNDLE="$ROOT/backup/restorev1/edgy-finance-restorev1.bundle"
TARGET="${1:?Usage: restorev1.sh <target-dir> [--with-db]}"
WITH_DB="${2:-}"

test -f "$BUNDLE" || { echo "Missing $BUNDLE"; exit 1; }

# 1. Code: clone from the bundle at the snapshot commit.
rm -rf "$TARGET"
git clone "$BUNDLE" "$TARGET"
cd "$TARGET"
echo "Restored code at $(git rev-parse --short HEAD)"

# 2. Build. Hostinger/Node env vars must be set before this step (see README.md, step 3).
bun install --frozen-lockfile
bun run build
echo "Build OK. Start with: node .output/server/index.mjs"

# 3. Database (optional).
if [ "$WITH_DB" = "--with-db" ]; then
  : "${RESTORE_DATABASE_URL:?Set RESTORE_DATABASE_URL to the new project connection string}"
  : "${DATA_DUMP:?Set DATA_DUMP to the data-<stamp>.dump file}"

  existing=$(psql "$RESTORE_DATABASE_URL" -tAc "select count(*) from information_schema.tables where table_schema='public'")
  if [ "$existing" != "0" ]; then
    echo "Target already has $existing public tables. Use an empty project. Stopping."
    exit 1
  fi

  psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -f deploy/new-supabase-setup.sql
  pg_restore --data-only --no-owner --disable-triggers --dbname="$RESTORE_DATABASE_URL" "$DATA_DUMP"
  echo "Schema and data restored. Next: recreate auth users and run deploy/new-supabase-scheduled-jobs.sql if used."
fi
