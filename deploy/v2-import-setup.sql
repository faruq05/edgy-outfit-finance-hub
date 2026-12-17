-- Edgy Outfit V2: Excel import writes the Orders sheet to the V2 order tables, and an unpaid
-- cost is booked as a payable instead of an asset. Safe to re-run.
--
-- Run after deploy/new-supabase-setup.sql and the V2 setup files (ledger, expenses, orders upgrade).
--
-- 1. Adds 2050 Expenses Payable (liability), used when a cost or expense has no paid-from wallet.
-- 2. expense_account_code: no wallet -> 2050 (was 1400 Other Assets).
-- 3. Re-posts the existing journals that were credited to 1400 for unpaid expenses, as reversal + new journal.
-- 4. import_workbook: the Orders sheet writes customers, sales_orders, sales_order_items and payments.
--    Existing orders are never overwritten. Re-import creates nothing new.

insert into public.ledger_accounts (code, name, account_type, is_active)
values ('2050', 'Expenses Payable', 'liability', true)
on conflict (code) do nothing;

create or replace function public.expense_account_code(_paid_from text)
returns text language sql stable set search_path = public as $$
  select coalesce(
    (select w.ledger_code from public.wallets w where w.name = _paid_from and w.ledger_code is not null limit 1),
    '2050')
$$;

-- Repair: an expense or order cost that was posted to 1400 with no wallet is re-posted to 2050.
do $$
declare
  _e record;
  _entry uuid;
begin
  for _e in
    select distinct on (ex.id) ex.id, ex.expense_date, el.entry_id, el.version, ex.category, ex.amount
    from public.expenses ex
    join public.expense_ledger el on el.expense_id = ex.id
    where exists (select 1 from public.ledger_lines l where l.entry_id = el.entry_id and l.account_code = '1400')
  loop
    perform public.post_journal_internal(
      'expense-fix2050:' || _e.id::text || ':' || _e.version, current_date, 'reversal', _e.id::text,
      'Correction: unpaid expense moved from Other Assets to Expenses Payable',
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = _e.entry_id), _e.entry_id);
    _entry := public.post_journal_internal(
      'expense-fix2050-new:' || _e.id::text || ':' || (_e.version + 1), _e.expense_date, 'expense', _e.id::text,
      'Expense: ' || coalesce(_e.category, ''),
      jsonb_build_array(
        jsonb_build_object('account_code', '5100', 'debit', _e.amount, 'credit', 0),
        jsonb_build_object('account_code', '2050', 'debit', 0, 'credit', _e.amount)),
      null);
    update public.expense_ledger set version = _e.version + 1, entry_id = _entry, updated_at = now()
      where expense_id = _e.id;
  end loop;
end $$;

create or replace function public.import_workbook(_payload jsonb, _file_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _admin boolean;
  config record;
  _rows jsonb;
  _r record;
  _cust uuid;
  _ord uuid;
  _new_order_row record;
  _total numeric(14,2);
  _acct text;
  _n integer;
  columns_sql text;
  assignments_sql text;
  conflict_sql text;
  inserted_count integer;
  updated_count integer;
  total_inserted integer := 0;
  total_updated integer := 0;
  result_summary jsonb := '{}'::jsonb;
  admin_only_skipped text[] := '{}';
  _skipped integer;
  _orders_in integer := 0;
  _orders_new integer := 0;
  _orders_existing integer := 0;
  _customers_new integer := 0;
  _items_new integer := 0;
  _payments_new integer := 0;
  _no_wallet integer := 0;
  _packaging_rows integer := 0;
begin
  if _uid is null or not public.is_member(_uid) then
    raise exception 'Not authorized to import workbook data';
  end if;
  _admin := public.has_role(_uid, 'admin');
  if _file_name is null or length(_file_name) > 255 then
    raise exception 'Invalid file name';
  end if;
  if _payload is null or jsonb_typeof(_payload) <> 'object' then
    raise exception 'The workbook payload is invalid.';
  end if;
  _skipped := case when jsonb_typeof(_payload -> 'skipped') = 'number' then (_payload ->> 'skipped')::numeric::integer else 0 end;

  -- Orders sheet -> customers, sales_orders, sales_order_items, sales_order_payments.
  create temp table if not exists import_new_orders (
    order_no text primary key, id uuid not null, wallet text, paid boolean not null, order_date date not null,
    final_status text not null
  ) on commit drop;
  delete from import_new_orders;

  _rows := _payload -> 'orders';
  if _rows is not null and jsonb_typeof(_rows) = 'array' and jsonb_array_length(_rows) > 0 then
    _orders_in := jsonb_array_length(_rows);
    for _r in
      select * from jsonb_to_recordset(_rows) as x(
        order_no text, order_date date, customer_name text, phone text, address text,
        product_name text, qty integer, unit_price numeric, delivery_charge numeric, status text,
        payment_received boolean, wallet text, courier_cost numeric, design_cost numeric,
        packaging_cost numeric, boosting_cost numeric, other_cost numeric)
    loop
      -- Workbook packaging has no Supplies item, so it is kept as a direct order cost (other cost).
      if coalesce(_r.packaging_cost, 0) <> 0 then
        _packaging_rows := _packaging_rows + 1;
      end if;

      -- The same order_no on several rows is one order with several product lines.
      select * into _new_order_row from import_new_orders where order_no = _r.order_no;
      if found then
        insert into sales_order_items (order_id, product_name, qty, unit_price)
        values (_new_order_row.id, _r.product_name, _r.qty, _r.unit_price);
        _items_new := _items_new + 1;
        continue;
      end if;

      -- Customer, keyed by phone. An existing customer is never changed.
      _cust := null;
      if nullif(btrim(coalesce(_r.phone, '')), '') is not null then
        insert into customers (phone, name, default_address)
        values (btrim(_r.phone), nullif(btrim(coalesce(_r.customer_name, '')), ''), nullif(btrim(coalesce(_r.address, '')), ''))
        on conflict (phone) do nothing;
        get diagnostics _n = row_count;
        _customers_new := _customers_new + _n;
        select id into _cust from customers where phone = btrim(_r.phone);
      end if;

      -- Order header, keyed by order_no. An order that already exists is left as it is.
      -- Created as Pending, then moved to its final status once its lines exist (see below).
      insert into sales_orders (order_no, order_date, customer_id, customer_name, phone, address, status,
        delivery_charge, courier_cost, design_cost, boosting_cost, other_cost)
      values (_r.order_no, _r.order_date, _cust, nullif(btrim(coalesce(_r.customer_name, '')), ''),
        nullif(btrim(coalesce(_r.phone, '')), ''), nullif(btrim(coalesce(_r.address, '')), ''),
        'Pending', coalesce(_r.delivery_charge, 0), coalesce(_r.courier_cost, 0),
        coalesce(_r.design_cost, 0), coalesce(_r.boosting_cost, 0),
        coalesce(_r.other_cost, 0) + coalesce(_r.packaging_cost, 0))
      on conflict (order_no) do nothing
      returning id into _ord;

      if _ord is null then
        _orders_existing := _orders_existing + 1;
        continue;
      end if;

      _orders_new := _orders_new + 1;
      insert into sales_order_items (order_id, product_name, qty, unit_price)
      values (_ord, _r.product_name, _r.qty, _r.unit_price);
      _items_new := _items_new + 1;
      insert into import_new_orders (order_no, id, wallet, paid, order_date, final_status)
      values (_r.order_no, _ord, nullif(btrim(coalesce(_r.wallet, '')), ''), coalesce(_r.payment_received, false),
        _r.order_date, coalesce(nullif(_r.status, ''), 'Pending'));
    end loop;
  end if;

  -- Every other section: the generic upsert, unchanged.
  for config in
    select * from (values
      ('settings','business_settings','id','id,inventory_opening,accessories_opening,assets_opening,receivable_opening,payable_opening,prior_net_profit,start_month,reminder_days_ahead,updated_at','admin'),
      ('wallets','wallets','name','id,name,sort,starting_balance,correction,created_at','admin'),
      ('expense_categories','expense_categories','name','id,name,sort','member'),
      ('products','products','name','id,name,sku,usual_price,old_cost,earlier_investment,created_at','member'),
      ('inventory','inventory_purchases','fingerprint','id,purchase_date,product_name,pieces,amount,paid_from,note,fingerprint,created_at','member'),
      ('accessories','accessory_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at','add_only'),
      ('assets','asset_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at','add_only'),
      ('expenses','expenses','fingerprint','id,expense_date,category,description,amount,paid_from,fingerprint,created_at','add_only'),
      ('dues','dues','fingerprint','id,due_created,person,due_type,reason,amount,money_moved,wallet,settled,due_date,fingerprint,created_at','member'),
      ('shareholders','shareholders','name','id,name,initial_investment,share_pct,created_at','admin'),
      ('capital','capital_log','fingerprint','id,entry_date,shareholder,entry_type,amount,wallet,note,fingerprint,created_at','admin')
    ) as c(section, table_name, conflict_column, column_names, access)
  loop
    _rows := _payload -> config.section;
    if _rows is null or jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then
      continue;
    end if;
    if config.access = 'admin' and not _admin then
      admin_only_skipped := admin_only_skipped || config.section;
      continue;
    end if;

    select
      string_agg(format('%I', c), ',' order by c),
      string_agg(case when c <> config.conflict_column and c not in ('id','created_at') then format('%I = excluded.%I', c, c) end, ',' order by c)
    into columns_sql, assignments_sql
    from unnest(string_to_array(config.column_names, ',')) as c;

    if config.access = 'add_only' and not _admin then
      conflict_sql := format('on conflict (%I) do nothing', config.conflict_column);
    else
      conflict_sql := format('on conflict (%I) do update set %s', config.conflict_column, assignments_sql);
    end if;

    execute format(
      'with upserted as (insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) %s returning (xmax = 0) as is_new) select count(*) filter (where is_new), count(*) filter (where not is_new) from upserted',
      config.table_name, columns_sql, columns_sql, config.table_name, conflict_sql
    ) into inserted_count, updated_count using _rows;

    total_inserted := total_inserted + inserted_count;
    total_updated := total_updated + updated_count;
    result_summary := result_summary || jsonb_build_object(config.section, jsonb_build_object('inserted', inserted_count, 'updated', updated_count));
  end loop;

  -- Orders need the purchases and products in place first: a Delivered order saves the cost of each line now.
  if _orders_in > 0 then
    -- Final status: the sale and COGS post now that every line is in place.
    for _new_order_row in select * from import_new_orders where final_status <> 'Pending' loop
      update sales_orders set status = _new_order_row.final_status where id = _new_order_row.id;
    end loop;

    -- Payments for new orders that were marked paid: one payment for the full customer total.
    for _new_order_row in select * from import_new_orders where paid loop
      select customer_total into _total from sales_order_totals where order_id = _new_order_row.id;
      select ledger_code into _acct from wallets where name = _new_order_row.wallet and ledger_code is not null limit 1;
      if _acct is null or coalesce(_total, 0) <= 0 then
        _no_wallet := _no_wallet + 1;
        continue;
      end if;
      perform public.sales_record_payment(_new_order_row.id, _total, _new_order_row.order_date, _acct, 'Imported from workbook');
      _payments_new := _payments_new + 1;
    end loop;

    result_summary := result_summary || jsonb_build_object('orders', jsonb_build_object(
      'rows', _orders_in, 'orders_new', _orders_new, 'orders_existing', _orders_existing,
      'customers_new', _customers_new, 'items_new', _items_new, 'payments_new', _payments_new,
      'paid_without_wallet', _no_wallet, 'packaging_as_other_cost_rows', _packaging_rows));
    total_inserted := total_inserted + _orders_new + _items_new + _customers_new + _payments_new;
  end if;

  insert into public.import_logs (file_name, inserted, updated, skipped, issues, summary, imported_by)
  values (_file_name, total_inserted, total_updated, _skipped,
          case when jsonb_typeof(_payload -> 'issues') = 'array' then _payload -> 'issues' else '[]'::jsonb end,
          result_summary || jsonb_build_object('admin_only_skipped', to_jsonb(admin_only_skipped)), _uid);

  return jsonb_build_object('inserted', total_inserted, 'updated', total_updated, 'skipped', _skipped,
                            'summary', result_summary, 'admin_only_skipped', to_jsonb(admin_only_skipped));
end $$;

revoke execute on function public.import_workbook(jsonb, text) from public, anon;
grant execute on function public.import_workbook(jsonb, text) to authenticated;
