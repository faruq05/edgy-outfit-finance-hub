-- Edgy Outfit V2: DUMMY data for testing every section, and its cleanup.
-- Every record created here is named or noted with "DUMMY". The ledger entries it creates are
-- logged in dummy_seed.entry_log so dummy_cleanup() can remove exactly those rows.
-- Run dummy_seed() once. Run dummy_cleanup() to remove the dummy data.

create schema if not exists dummy_seed;
create table if not exists dummy_seed.marks (id int primary key, max_before bigint not null, run_at timestamptz not null);
create table if not exists dummy_seed.entry_log (entry_id uuid primary key, run_at timestamptz not null default now());

create or replace function public.dummy_seed() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _mark bigint;
  _o1 uuid; _o2 uuid; _o3 uuid; _o4 uuid; _o5 uuid;
  _t1 uuid; _t2 uuid;
  _p1 uuid; _p2 uuid;
  _fa uuid;
  _batch uuid;
  _sh uuid;
  _counts jsonb;
begin
  if exists (select 1 from dummy_seed.marks where id = 1) then
    raise exception 'dummy data is already loaded; run dummy_cleanup() first';
  end if;
  select coalesce(max(entry_no), 0) into _mark from public.ledger_entries;
  insert into dummy_seed.marks (id, max_before, run_at) values (1, _mark, now());

  -- 5. Products and 1. Inventory purchases (3, 6)
  insert into public.products (name, sku, usual_price, old_cost, category) values
    ('DUMMY Classic Tee', 'DUMMY-TEE-001', 450, 0, 'T-shirts'),
    ('DUMMY Polo Tee', 'DUMMY-POLO-001', 550, 0, 'T-shirts'),
    ('DUMMY Hoodie', 'DUMMY-HOOD-001', 1200, 0, 'Hoodies'),
    ('DUMMY Cap', 'DUMMY-CAP-001', 300, 0, 'Accessories');
  insert into public.inventory_purchases (purchase_date, product_name, pieces, amount, paid_from, note) values
    ('2027-01-03', 'DUMMY Classic Tee', 100, 25000, 'Cash in Hand', 'DUMMY purchase, paid'),
    ('2027-01-05', 'DUMMY Polo Tee', 80, 32000, 'bKash', 'DUMMY purchase, paid'),
    ('2027-01-10', 'DUMMY Hoodie', 40, 36000, null, 'DUMMY purchase, on credit'),
    ('2027-01-12', 'DUMMY Cap', 60, 6000, 'Cash in Hand', 'DUMMY purchase, paid');

  -- 7. Supplies purchases
  insert into public.accessory_purchases (purchase_date, item, qty, rate, paid_from, note) values
    ('2027-01-04', 'DUMMY poly bag', 500, 3, 'Cash in Hand', 'DUMMY supplies'),
    ('2027-01-06', 'DUMMY sticker', 300, 2, 'bKash', 'DUMMY supplies');

  -- 8. Assets
  insert into public.asset_purchases (purchase_date, item, qty, rate, paid_from, note) values
    ('2027-01-02', 'DUMMY sewing machine', 1, 45000, 'Nagad', 'DUMMY asset');
  insert into public.fixed_assets (asset_code, name, category, purchase_date, original_cost, quantity,
    supplier, payment_account, depreciation_method, useful_life_years, salvage_value, status, note)
  values ('DUMMY-FA-001', 'DUMMY sewing machine', 'Machinery', '2027-01-02', 45000, 1,
    'DUMMY supplier', '1030', 'straight_line', 5, 4500, 'active', 'DUMMY asset')
  returning id into _fa;
  perform public.post_asset_depreciation(_fa, '2027-01-31', 680);

  -- 3. Orders
  -- O1: delivered, two products, paid 100 before delivery and 150 after.
  insert into public.sales_orders (order_no, order_date, channel, customer_name, phone, address, delivery_charge, cost_wallet, status, note)
    values ('DUMMY-SO-1', '2027-01-10', 'Facebook', 'DUMMY Rahim', '01700000001', 'Dhaka', 80, 'Cash in Hand', 'Pending', 'DUMMY order')
    returning id into _o1;
  insert into public.sales_order_items (order_id, product_name, qty, unit_price) values
    (_o1, 'DUMMY Classic Tee', 2, 450), (_o1, 'DUMMY Polo Tee', 1, 550);
  insert into public.sales_order_packaging (order_id, item, qty) values (_o1, 'DUMMY poly bag', 3);
  perform public.sales_record_payment(_o1, 100, '2027-01-10', '1020', 'DUMMY advance');
  update public.sales_orders set status = 'Delivered' where id = _o1;
  perform public.sales_record_payment(_o1, 150, '2027-01-14', '1000', 'DUMMY balance');

  -- O2: delivered, one product, paid in full before delivery.
  insert into public.sales_orders (order_no, order_date, channel, customer_name, phone, address, delivery_charge, cost_wallet, status, note)
    values ('DUMMY-SO-2', '2027-01-12', 'Instagram', 'DUMMY Karim', '01700000002', 'Chattogram', 120, 'Nagad', 'Pending', 'DUMMY order')
    returning id into _o2;
  insert into public.sales_order_items (order_id, product_name, qty, unit_price) values (_o2, 'DUMMY Hoodie', 1, 1200);
  perform public.sales_record_payment(_o2, 1320, '2027-01-12', '1030', 'DUMMY full payment');
  update public.sales_orders set status = 'Delivered' where id = _o2;

  -- O3: pending order, not yet delivered, nothing posted to revenue.
  insert into public.sales_orders (order_no, order_date, channel, customer_name, phone, address, delivery_charge, cost_wallet, status, note)
    values ('DUMMY-SO-3', '2027-01-15', 'WhatsApp', 'DUMMY Nasima', '01700000003', 'Sylhet', 60, 'Cash in Hand', 'Pending', 'DUMMY order')
    returning id into _o3;
  insert into public.sales_order_items (order_id, product_name, qty, unit_price) values (_o3, 'DUMMY Cap', 3, 300);

  -- O4: delivered, then returned, then refunded the 200 still held.
  insert into public.sales_orders (order_no, order_date, channel, customer_name, phone, address, delivery_charge, cost_wallet, status, note)
    values ('DUMMY-SO-4', '2027-01-16', 'Website', 'DUMMY Sabbir', '01700000004', 'Dhaka', 0, 'Cash in Hand', 'Pending', 'DUMMY order')
    returning id into _o4;
  insert into public.sales_order_items (order_id, product_name, qty, unit_price) values (_o4, 'DUMMY Polo Tee', 1, 550);
  perform public.sales_record_payment(_o4, 200, '2027-01-16', '1000', 'DUMMY advance');
  update public.sales_orders set status = 'Delivered' where id = _o4;
  update public.sales_orders set status = 'Returned' where id = _o4;
  perform public.sales_record_refund(_o4, 200, '2027-01-18', '1000', 'DUMMY return refund');

  -- O5: cancelled after a bKash advance, refunded in full.
  insert into public.sales_orders (order_no, order_date, channel, customer_name, phone, address, delivery_charge, cost_wallet, status, note)
    values ('DUMMY-SO-5', '2027-01-20', 'Direct Person', 'DUMMY Jamal', '01700000005', 'Dhaka', 0, 'Cash in Hand', 'Pending', 'DUMMY order')
    returning id into _o5;
  insert into public.sales_order_items (order_id, product_name, qty, unit_price) values (_o5, 'DUMMY Classic Tee', 1, 450);
  perform public.sales_record_payment(_o5, 450, '2027-01-20', '1020', 'DUMMY advance');
  update public.sales_orders set status = 'Cancelled' where id = _o5;
  perform public.sales_record_refund(_o5, 450, '2027-01-21', '1020', 'DUMMY cancelled refund');

  -- 9. DTF: sizes, one purchase batch, production usage, one direct sale
  insert into public.dtf_types (name, sort, is_active) values ('DUMMY DTF A4', 1, true) returning id into _t1;
  insert into public.dtf_types (name, sort, is_active) values ('DUMMY DTF A3', 2, true) returning id into _t2;
  select public.record_dtf_batch('DUMMY-BATCH-1', '2027-01-07', 40, 16000, '1000', false, 'DUMMY supplier', 'DUMMY batch',
    jsonb_build_array(
      jsonb_build_object('dtf_type_id', _t1, 'quantity', 60, 'unit_cost', 200),
      jsonb_build_object('dtf_type_id', _t2, 'quantity', 20, 'unit_cost', 400)))
    into _batch;
  perform public.post_dtf_usage(_t1, 10, 200, '2027-01-11', 'DUMMY production run 1');
  perform public.post_dtf_sale(_t2, 5, 400, 700, '2027-01-13', 'DUMMY direct customer', true, '1000');

  -- 10. Expenses
  insert into public.expenses (expense_date, category, description, amount, paid_from) values
    ('2027-01-05', 'Rent', 'DUMMY shop rent', 15000, 'Cash in Hand'),
    ('2027-01-09', 'Ads', 'DUMMY Facebook ads', 4000, 'bKash'),
    ('2027-01-17', 'Delivery', 'DUMMY courier pickup', 800, 'Nagad'),
    ('2027-01-25', 'Utilities', 'DUMMY electricity (unpaid)', 2500, null);

  -- 12. Dues: a receivable and a payable
  insert into public.dues (due_created, person, due_type, reason, amount, money_moved, wallet, settled, due_date) values
    ('2027-01-15', 'DUMMY Nasima', 'Receivable', 'DUMMY customer balance', 1000, false, null, 0, '2027-02-15'),
    ('2027-01-20', 'DUMMY lender', 'Payable', 'DUMMY loan received', 20000, true, 'Cash in Hand', 5000, '2027-03-20');

  -- 13. Shareholders: an investment and a valuation snapshot
  select public.shareholder_record('DUMMY investor', 'investment', '2027-01-02', 50000, '1000', 'DUMMY investment') into _sh;
  perform public.record_valuation('2027-01-31', 'DUMMY month-end valuation');

  -- 14. Commission: one person, accrual on a delivered order, one withdrawal
  insert into public.commission_people (name, kind, method, rate, active) values ('DUMMY agent', 'Salesman', 'profit', 10, true);
  perform public.commission_accrue((select id from public.commission_people where name = 'DUMMY agent'),
    '2027-01-14', 0, _o1, 'DUMMY commission on order 1');
  perform public.commission_withdraw((select id from public.commission_people where name = 'DUMMY agent'),
    '2027-01-31', 50, '1000', 'DUMMY withdrawal');

  insert into dummy_seed.entry_log (entry_id)
    select id from public.ledger_entries where entry_no > _mark
    on conflict do nothing;

  select jsonb_build_object(
    'products', (select count(*) from public.products where name like 'DUMMY%'),
    'orders', (select count(*) from public.sales_orders where order_no like 'DUMMY%'),
    'customers', (select count(*) from public.customers where name like 'DUMMY%'),
    'purchases', (select count(*) from public.inventory_purchases where note like 'DUMMY%'),
    'supplies', (select count(*) from public.accessory_purchases where note like 'DUMMY%'),
    'assets', (select count(*) from public.fixed_assets where name like 'DUMMY%'),
    'dtf_batches', (select count(*) from public.dtf_batches where batch_code like 'DUMMY%'),
    'expenses', (select count(*) from public.expenses where description like 'DUMMY%'),
    'dues', (select count(*) from public.dues where reason like 'DUMMY%'),
    'commission_people', (select count(*) from public.commission_people where name like 'DUMMY%'),
    'ledger_entries', (select count(*) from dummy_seed.entry_log)
  ) into _counts;
  return _counts;
end $$;

-- Removes every DUMMY record and every ledger entry logged by dummy_seed().
-- Triggers are switched off for this one transaction only, because the ledger is append-only.
create or replace function public.dummy_cleanup() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  _removed jsonb;
begin
  if not exists (select 1 from dummy_seed.marks where id = 1) then
    raise exception 'no dummy data is loaded';
  end if;
  set local session_replication_role = replica;

  create temporary table _dummy_orders on commit drop as select id from public.sales_orders where order_no like 'DUMMY%';
  create temporary table _dummy_people on commit drop as select id from public.commission_people where name like 'DUMMY%';
  create temporary table _dummy_expenses on commit drop as select id from public.expenses where description like 'DUMMY%';
  create temporary table _dummy_dues on commit drop as select id from public.dues where reason like 'DUMMY%';
  create temporary table _dummy_assets on commit drop as select id from public.fixed_assets where name like 'DUMMY%';
  create temporary table _dummy_batches on commit drop as select id from public.dtf_batches where batch_code like 'DUMMY%';

  delete from public.sales_order_ledger where order_id in (select id from _dummy_orders);
  delete from public.ledger_lines where entry_id in (select entry_id from dummy_seed.entry_log);
  delete from public.ledger_entries where id in (select entry_id from dummy_seed.entry_log);
  delete from public.sales_order_refunds where order_id in (select id from _dummy_orders);
  delete from public.sales_order_payments where order_id in (select id from _dummy_orders);
  delete from public.sales_order_packaging where order_id in (select id from _dummy_orders);
  delete from public.sales_order_items where order_id in (select id from _dummy_orders);
  delete from public.sales_order_state where order_id in (select id from _dummy_orders);
  delete from public.sales_orders where id in (select id from _dummy_orders);
  delete from public.customers where name like 'DUMMY%';
  delete from public.commission_entries where person_id in (select id from _dummy_people) or order_id in (select id from _dummy_orders);
  delete from public.commission_people where id in (select id from _dummy_people);
  delete from public.expense_ledger where expense_id in (select id from _dummy_expenses);
  delete from public.expenses where id in (select id from _dummy_expenses);
  delete from public.due_ledger_entries where due_id in (select id from _dummy_dues);
  delete from public.due_ledger_state where due_id in (select id from _dummy_dues);
  delete from public.dues where id in (select id from _dummy_dues);
  delete from public.shareholder_entries where shareholder like 'DUMMY%';
  delete from public.capital_log where shareholder like 'DUMMY%';
  delete from public.shareholders where name like 'DUMMY%';
  delete from public.valuation_snapshots where note like 'DUMMY%';
  delete from public.asset_depreciation where asset_id in (select id from _dummy_assets);
  delete from public.fixed_assets where id in (select id from _dummy_assets);
  delete from public.asset_purchases where note like 'DUMMY%';
  delete from public.accessory_purchases where note like 'DUMMY%';
  delete from public.inventory_purchases where note like 'DUMMY%';
  delete from public.dtf_usage where production_ref like 'DUMMY%';
  delete from public.dtf_sales where customer like 'DUMMY%';
  delete from public.dtf_batch_lines where batch_id in (select id from _dummy_batches);
  delete from public.dtf_batches where id in (select id from _dummy_batches);
  delete from public.dtf_types where name like 'DUMMY%';
  delete from public.products where name like 'DUMMY%';

  delete from dummy_seed.entry_log;
  delete from dummy_seed.marks where id = 1;
  _removed := jsonb_build_object('ledger_entries_removed', 0);
  return _removed;
end $$;

revoke execute on function public.dummy_seed() from public, anon;
revoke execute on function public.dummy_cleanup() from public, anon;
