#!/bin/bash
# V2 ledger and import checks on a THROWAWAY Postgres database. Never point this at live.
# Usage: PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/v2-tests/run.sh
# Builds the schema from deploy/ (in the live order), then checks the import, purchases,
# expenses, capital and balance rules. Exits non-zero on the first failed check.
set -u
cd "$(dirname "$0")/../.."
DB=${TEST_DB:-edgy_v2_test}
P="psql -X -q -v ON_ERROR_STOP=0 -h ${PGHOST:-localhost} -p ${PGPORT:-5432} -U ${PGUSER:-postgres}"
ADMIN=11111111-1111-1111-1111-111111111111
fail=0
check() { # check "<name>" "<sql returning one value>" "<expected>"
  local got; got=$($P -d "$DB" -tA -c "$2" 2>/dev/null | tr -d '[:space:]')
  if awk -v a="$got" -v b="$3" 'BEGIN{exit !(a+0==b+0)}'; then echo "PASS $1"; else echo "FAIL $1: got '$got', expected '$3'"; fail=1; fi
}
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
$P -d postgres -c "create database $DB" >/dev/null
$P -d "$DB" -f scripts/v2-tests/shim.sql >/dev/null 2>&1
sed -e '/pg_cron/d' deploy/new-supabase-setup.sql > /tmp/v2-setup.sql
$P -d "$DB" -f /tmp/v2-setup.sql >/dev/null 2>&1
for f in v2-ledger-setup v2-assets-setup v2-dtf-setup v2-formulas-setup v2-expense-ledger-setup v2-dues-ledger-setup \
         v2-purchases-ledger-setup v2-orders-upgrade-setup v2-reports-setup v2-commission-shareholders-setup \
         v2-import-setup v2-capital-ledger-setup; do
  $P -d "$DB" -f "deploy/$f.sql" >/tmp/v2-$f.log 2>&1
  if grep -qi error /tmp/v2-$f.log; then echo "FAIL install $f"; grep -i error /tmp/v2-$f.log | head -3; fail=1; fi
done
S="select set_config('request.jwt.claim.sub','$ADMIN',false);"
$P -d "$DB" -c "$S insert into user_roles(user_id, role) values ('$ADMIN','admin') on conflict do nothing;" >/dev/null 2>&1
$P -d "$DB" -c "insert into wallets(name, sort, starting_balance, ledger_code) values ('Cash in Hand',1,0,'1000'),('bKash',2,0,'1020'),('Nagad',3,0,'1030');" >/dev/null 2>&1

# 1. Import: orders go to the V2 tables and a second import creates nothing.
J=$(tr -d '\n' < scripts/v2-tests/dm-orders.json | sed "s/'/''/g")
$P -d "$DB" -tA -c "$S select import_workbook('$J'::jsonb,'t.xlsx');" >/dev/null 2>&1
check "import creates 6 sales orders" "select count(*) from sales_orders" 6
check "import creates 6 customers" "select count(*) from customers" 6
check "import creates 6 order lines" "select count(*) from sales_order_items" 6
check "import records 2 payments" "select count(*) from sales_order_payments" 2
$P -d "$DB" -tA -c "$S select import_workbook('$J'::jsonb,'t.xlsx');" >/dev/null 2>&1
check "re-import creates no orders" "select count(*) from sales_orders" 6
check "re-import creates no customers" "select count(*) from customers" 6
check "re-import creates no payments" "select count(*) from sales_order_payments" 2
check "re-import creates no lines" "select count(*) from sales_order_items" 6

# 2. Sales and COGS match the workbook Answers sheet.
check "product sales 3000" "select coalesce(sum(l.credit-l.debit),0) from ledger_lines l where l.account_code='4000'" 3000
check "delivery income 260" "select coalesce(sum(l.credit-l.debit),0) from ledger_lines l where l.account_code='4010'" 260
check "receivable 960 (unpaid DM-1003)" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='1100'" 960

# 3. Purchases: inventory, supplies and fixed assets go to their own accounts.
$P -d "$DB" -c "$S insert into inventory_purchases(purchase_date, product_name, pieces, amount, paid_from, note) values ('2027-01-03','DM Classic Tee',100,25000,'Cash in Hand','t'),('2027-01-10','DM Hoodie',40,36000,null,'t');" >/dev/null 2>&1
$P -d "$DB" -c "$S insert into asset_purchases(purchase_date, item, qty, rate, paid_from, note) values ('2027-01-02','DM sewing machine',1,45000,'Nagad','t');" >/dev/null 2>&1
check "inventory purchases post to 1200 (61,000 for two rows)" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='1200'" 61000
check "asset purchase posts to 1300, not inventory" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='1300'" 45000
check "unpaid hoodie posts to 2000 supplier payable" "select -coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='2000'" 36000

# 4. Expenses: an unpaid expense is a payable (2050), never an asset (1400).
$P -d "$DB" -c "$S insert into expenses(expense_date, category, description, amount, paid_from) values ('2027-01-25','Utilities','DM electricity (unpaid)',2500,null);" >/dev/null 2>&1
check "unpaid expense credits 2050" "select -coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='2050'" 2770
check "no net balance on 1400 Other Assets" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='1400'" 0

# 5. Capital: investments post to 3000 and to the wallet they went into.
$P -d "$DB" -c "$S insert into capital_log(entry_date, shareholder, entry_type, amount, wallet, note, fingerprint) values ('2027-01-02','DM Investor','Investment',50000,'Cash in Hand','t','c1'),('2027-01-02','DM Investor','Investment',40000,'bKash','t','c2'),('2027-01-02','DM Investor','Investment',60000,'Nagad','t','c3');" >/dev/null 2>&1
check "capital credits 3000 with 150,000" "select -coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='3000'" 150000
check "capital debits 1000 by 50,000" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l where l.account_code='1000' and l.entry_id in (select entry_id from capital_ledger)" 50000

# 6. The whole ledger balances.
check "ledger balances to zero" "select coalesce(sum(debit-credit),0) from ledger_lines" 0
check "no journal without lines" "select count(*) from ledger_entries e where not exists (select 1 from ledger_lines l where l.entry_id=e.id)" 0

echo; if [ $fail = 0 ]; then echo "ALL CHECKS PASSED"; else echo "SOME CHECKS FAILED"; fi
exit $fail
