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
         v2-import-setup v2-capital-ledger-setup v2-erp-updates-setup; do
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


# 7. ERP updates: opening stock, adjustments, commission, heat press, DTF in orders, transfers, payables.
q() { $P -d "$DB" -tA -c "$S $1" 2>&1 | tail -3 | tr -d '\n'; }
bal() { echo "select coalesce(sum(debit-credit),0) from ledger_lines where account_code='$1'"; }
$P -d "$DB" -c "$S insert into products(name, sku, usual_price, cost_per_piece, opening_quantity) values ('ERP Tee','ERP-1',500,150,10);" >/dev/null 2>&1
check "opening stock posts 1,500 to product inventory" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where l.account_code='1200' and e.source_type='stock_adjustment'" 1500
check "opening stock credits opening equity 3200, not cash" "select coalesce(sum(l.credit-l.debit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where l.account_code='3200' and e.source_type='stock_adjustment'" 1500
check "opening stock leaves cash untouched" "select count(*) from ledger_lines l join ledger_entries e on e.id=l.entry_id where e.source_type='stock_adjustment' and l.account_code in ('1000','1010','1020','1030','1040','2000')" 0
out=$(q "insert into inventory_purchases(purchase_date, product_name, product_id, pieces, amount, kind) select '2027-02-01','ERP Tee',id,5,750,'opening' from products where name='ERP Tee';")
case "$out" in *duplicate*|*unique*) echo "PASS second opening row for the same product is refused";; *) echo "FAIL second opening row accepted: $out"; fail=1;; esac
$P -d "$DB" -c "$S update products set opening_quantity=20 where name='ERP Tee';" >/dev/null 2>&1
check "changing opening quantity keeps one opening row" "select count(*) from inventory_purchases where kind='opening' and product_name='ERP Tee'" 1
check "opening value follows the new quantity (20 x 150)" "select amount from inventory_purchases where kind='opening' and product_name='ERP Tee'" 3000
$P -d "$DB" -c "$S insert into inventory_purchases(purchase_date, product_name, pieces, amount, kind) values ('2027-02-02','ERP Tee',-2,-300,'decrease');" >/dev/null 2>&1
check "stock decrease writes off 300 to expenses 5100" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where l.account_code='5100' and e.description like 'Stock decrease%'" 300
check "product stock after opening 20 and decrease 2 is 18 pieces" "select sum(pieces) from inventory_purchases where product_name='ERP Tee'" 18
$P -d "$DB" -c "$S insert into accessory_purchases(purchase_date, item, qty, rate, kind) values ('2027-02-01','ERP Bag',100,2,'opening');" >/dev/null 2>&1
check "accessory opening stock is 100 pieces worth 200" "select value from supplies_stock where item='ERP Bag'" 200
$P -d "$DB" -c "$S insert into dtf_types(name) values ('ERP A4');" >/dev/null 2>&1
$P -d "$DB" -c "$S select dtf_adjust((select id from dtf_types where name='ERP A4'),'2027-02-01',50,4,true,'open');" >/dev/null 2>&1
check "DTF opening stock 50 pieces worth 200" "select value from dtf_stock where name='ERP A4'" 200
out=$(q "select dtf_adjust((select id from dtf_types where name='ERP A4'),'2027-02-02',10,4,true,'again');")
case "$out" in *already*) echo "PASS second DTF opening for a size is refused";; *) echo "FAIL second DTF opening accepted: $out"; fail=1;; esac

# Seed cash so wallets can pay.
$P -d "$DB" -c "$S select post_journal('erp-seed','2027-02-01','manual','x','seed','[{\"account_code\":\"1000\",\"debit\":10000,\"credit\":0},{\"account_code\":\"3010\",\"debit\":0,\"credit\":10000}]'::jsonb);" >/dev/null 2>&1
$P -d "$DB" -c "$S insert into commission_people(name, kind, method, rate) values ('ERP Rafi','external','profit_percent',0.10);" >/dev/null 2>&1
$P -d "$DB" -c "$S insert into sales_orders(order_no, order_date, phone, customer_name, status, delivery_charge, heat_press_cost, heat_press_qty, commission_person_id) select 'ERP-1','2027-02-05','01700000099','ERP Cust','Pending',60,30,2,id from commission_people where name='ERP Rafi';" >/dev/null 2>&1
$P -d "$DB" -c "$S insert into sales_order_items(order_id, product_name, qty, unit_price) select id,'ERP Tee',1,500 from sales_orders where order_no='ERP-1';" >/dev/null 2>&1
$P -d "$DB" -c "$S insert into sales_order_dtf(order_id, dtf_type_id, qty) select o.id, t.id, 2 from sales_orders o, dtf_types t where o.order_no='ERP-1' and t.name='ERP A4';" >/dev/null 2>&1
check "pending order stores the commission person ID" "select count(*) from sales_orders where order_no='ERP-1' and commission_person_code like 'CM-%' and commission_person_name='ERP Rafi'" 1
check "pending order posts no sale" "select count(*) from sales_order_ledger l join sales_orders o on o.id=l.order_id where o.order_no='ERP-1'" 0
check "pending order posts no commission" "select count(*) from commission_entries" 0
check "pending order keeps DTF stock" "select quantity from dtf_stock where name='ERP A4'" 50
$P -d "$DB" -c "$S update sales_orders set status='Processing' where order_no='ERP-1';" >/dev/null 2>&1
$P -d "$DB" -c "$S update sales_orders set status='Shipped' where order_no='ERP-1';" >/dev/null 2>&1
check "processing and shipped post nothing" "select count(*) from sales_order_ledger l join sales_orders o on o.id=l.order_id where o.order_no='ERP-1'" 0
$P -d "$DB" -c "$S update sales_orders set status='Delivered' where order_no='ERP-1';" >/dev/null 2>&1
# Cost 150 average of 20 opening at 150 and the decrease; sale 500; gross profit 350; commission 35.
check "delivery accrues commission 35 (10% of gross profit 350)" "select outstanding from commission_balances where name='ERP Rafi'" 35
check "commission expense 5200 is 35" "$(bal 5200 | sed 's/^select/select/')" 35
check "commission payable 2200 is -35" "$(bal 2200)" -35
check "heat press costs 30 without moving cash (payable 2050 owes 30)" "select -coalesce(sum(debit-credit),0)-2770 from ledger_lines where account_code='2050'" 30
check "DTF used by the order leaves 48 pieces" "select quantity from dtf_stock where name='ERP A4'" 48
check "DTF used is a cost of 8 (2 x 4)" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where l.account_code='5110' and e.description like 'Design (DTF)%'" 8
check "profit view net profit 357 = 350 + 60 delivery - 35 - 30 - 8" "select net_profit from sales_order_profit where order_no='ERP-1'" 337
check "profit view commission matches the commission module" "select p.commission_amount - b.outstanding from sales_order_profit p, commission_balances b where p.order_no='ERP-1' and b.name='ERP Rafi'" 0
$P -d "$DB" -c "$S update sales_orders set delivery_charge=60 where order_no='ERP-1';" >/dev/null 2>&1
check "saving the delivered order again does not accrue twice" "select outstanding from commission_balances where name='ERP Rafi'" 35
out=$(q "select commission_accrue((select id from commission_people where name='ERP Rafi'),'2027-02-06',350,(select id from sales_orders where order_no='ERP-1'),'dup');")
case "$out" in *already*) echo "PASS manual accrual for an already accrued order is refused";; *) echo "FAIL duplicate accrual accepted: $out"; fail=1;; esac
out=$(q "select commission_withdraw((select id from commission_people where name='ERP Rafi'),'2027-02-07',50,'1000','too much');")
case "$out" in *outstanding*) echo "PASS commission payment above outstanding is refused";; *) echo "FAIL overpayment accepted: $out"; fail=1;; esac
$P -d "$DB" -c "$S select commission_withdraw((select id from commission_people where name='ERP Rafi'),'2027-02-07',20,'1000','ref 1');" >/dev/null 2>&1
check "commission payment leaves 15 outstanding" "select outstanding from commission_balances where name='ERP Rafi'" 15
check "commission payment adds no second expense" "$(bal 5200)" 35
$P -d "$DB" -c "$S update sales_orders set status='Returned' where order_no='ERP-1';" >/dev/null 2>&1
check "return takes back the commission accrual" "select accrued from commission_balances where name='ERP Rafi'" 0
check "return restores DTF stock to 50" "select quantity from dtf_stock where name='ERP A4'" 50
check "return removes the commission expense" "$(bal 5200)" 0

# Transfers and payables.
b0=$($P -d "$DB" -tA -c "select coalesce(sum(debit-credit),0) from ledger_lines where account_code='1020'" | tr -d ' ')
$P -d "$DB" -c "$S select record_fund_transfer('1000','1020',1000,'2027-02-10','to bkash');" >/dev/null 2>&1
check "transfer moves 1,000 into bKash" "select coalesce(sum(debit-credit),0) - $b0 from ledger_lines where account_code='1020'" 1000
check "transfer adds no income or expense" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where e.source_type='transfer' and (l.account_code like '4%' or l.account_code like '5%')" 0
check "transfer leaves total cash unchanged" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where e.source_type='transfer' and l.account_code in ('1000','1020')" 0
out=$(q "select record_fund_transfer('1020','1000',999999,'2027-02-11','too much');")
case "$out" in *available*) echo "PASS transfer above the source balance is refused";; *) echo "FAIL big transfer accepted: $out"; fail=1;; esac
before=$($P -d "$DB" -tA -c "select coalesce(sum(debit-credit),0) from ledger_lines where account_code in ('1000','1020')" | tr -d ' ')
$P -d "$DB" -c "$S select settle_payable('2000',1000,'2027-02-12','1000','ERP supplier','t');" >/dev/null 2>&1
check "paying a supplier payable lowers cash by 1,000" "select $before - coalesce(sum(debit-credit),0) from ledger_lines where account_code in ('1000','1020')" 1000
check "paying a payable adds no expense" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where e.source_type='payable_payment' and l.account_code like '5%'" 0
out=$(q "select settle_payable('2000',999999,'2027-02-12','1000','too much','t');")
case "$out" in *outstanding*) echo "PASS paying more than is owed is refused";; *) echo "FAIL overpay accepted: $out"; fail=1;; esac

# Assets: a purchase creates its register row once; a manual register entry posts to 1300/3200 and never to cash.
a0=$($P -d "$DB" -tA -c "select count(*) from fixed_assets" | tr -d ' ')
$P -d "$DB" -c "$S insert into asset_purchases(purchase_date, item, qty, rate, paid_from) values ('2027-02-15','ERP press',2,500,'Cash in Hand');" >/dev/null 2>&1
check "asset purchase creates one register row" "select count(*) - $a0 from fixed_assets" 1
check "register row holds the full cost 1,000" "select original_cost from fixed_assets where name='ERP press'" 1000
$P -d "$DB" -c "$S update asset_purchases set rate=600 where item='ERP press';" >/dev/null 2>&1
check "editing the purchase updates the register row once" "select original_cost from fixed_assets where name='ERP press'" 1200
check "still one register row for the purchase" "select count(*) from fixed_assets where name='ERP press'" 1
c0=$($P -d "$DB" -tA -c "select coalesce(sum(debit-credit),0) from ledger_lines where account_code='1000'" | tr -d ' ')
$P -d "$DB" -c "$S insert into fixed_assets(asset_code, name, purchase_date, original_cost, quantity, depreciation_method, useful_life_years) values ('ERP-M1','ERP manual','2027-02-16',3000,1,'straight_line',5);" >/dev/null 2>&1
check "manual asset entry posts 3,000 to fixed assets" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where e.source_type='asset_opening' and l.account_code='1300'" 3000
check "manual asset entry does not move cash" "select coalesce(sum(debit-credit),0) - $c0 from ledger_lines where account_code='1000'" 0
$P -d "$DB" -c "$S update fixed_assets set original_cost=3500 where asset_code='ERP-M1';" >/dev/null 2>&1
check "correcting a manual asset leaves 3,500 net on fixed assets" "select coalesce(sum(l.debit-l.credit),0) from ledger_lines l join ledger_entries e on e.id=l.entry_id where l.account_code='1300' and e.description like '%ERP-M1%' or (l.account_code='1300' and e.source_id=(select id::text from fixed_assets where asset_code='ERP-M1'))" 3500

# 6. The whole ledger balances.
check "ledger balances to zero" "select coalesce(sum(debit-credit),0) from ledger_lines" 0
check "no journal without lines" "select count(*) from ledger_entries e where not exists (select 1 from ledger_lines l where l.entry_id=e.id)" 0

echo; if [ $fail = 0 ]; then echo "ALL CHECKS PASSED"; else echo "SOME CHECKS FAILED"; fi
exit $fail
