create or replace function public.import_workbook(_payload jsonb, _file_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  config record;
  columns_sql text;
  assignments_sql text;
  inserted_count integer;
  updated_count integer;
  total_inserted integer := 0;
  total_updated integer := 0;
  result_summary jsonb := '{}'::jsonb;
begin
  if not public.is_member((select auth.uid())) then
    raise exception 'Not authorized to import workbook data';
  end if;
  if _file_name is null or length(_file_name) > 255 then
    raise exception 'Invalid file name';
  end if;

  for config in
    select * from (values
      ('settings','business_settings','id','id,inventory_opening,accessories_opening,assets_opening,receivable_opening,payable_opening,prior_net_profit,start_month,reminder_days_ahead,updated_at'),
      ('wallets','wallets','name','id,name,sort,starting_balance,correction,created_at'),
      ('expense_categories','expense_categories','name','id,name,sort'),
      ('products','products','name','id,name,sku,usual_price,old_cost,earlier_investment,created_at'),
      ('orders','orders','order_no','id,order_date,order_no,customer_name,phone,address,product_name,qty,unit_price,delivery_charge,status,payment_received,wallet,courier_cost,design_cost,packaging_cost,boosting_cost,other_cost,created_at,updated_at'),
      ('inventory','inventory_purchases','fingerprint','id,purchase_date,product_name,pieces,amount,paid_from,note,fingerprint,created_at'),
      ('accessories','accessory_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at'),
      ('assets','asset_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at'),
      ('expenses','expenses','fingerprint','id,expense_date,category,description,amount,paid_from,fingerprint,created_at'),
      ('dues','dues','fingerprint','id,due_created,person,due_type,reason,amount,money_moved,wallet,settled,due_date,fingerprint,created_at'),
      ('shareholders','shareholders','name','id,name,initial_investment,share_pct,created_at'),
      ('capital','capital_log','fingerprint','id,entry_date,shareholder,entry_type,amount,wallet,note,fingerprint,created_at')
    ) as c(section,table_name,conflict_column,column_names)
  loop
    if coalesce(jsonb_array_length(_payload -> config.section), 0) = 0 then
      continue;
    end if;
    select
      string_agg(format('%I', c), ',' order by c),
      string_agg(case when c <> config.conflict_column and c not in ('id','created_at') then format('%I = excluded.%I', c, c) end, ',' order by c)
    into columns_sql, assignments_sql
    from unnest(string_to_array(config.column_names, ',')) as c;

    execute format(
      'with upserted as (insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1 -> %L) on conflict (%I) do update set %s returning (xmax = 0) as is_new) select count(*) filter (where is_new), count(*) filter (where not is_new) from upserted',
      config.table_name, columns_sql, columns_sql, config.table_name, config.section, config.conflict_column, assignments_sql
    ) into inserted_count, updated_count using _payload;

    total_inserted := total_inserted + inserted_count;
    total_updated := total_updated + updated_count;
    result_summary := result_summary || jsonb_build_object(config.section, jsonb_build_object('inserted', inserted_count, 'updated', updated_count));
  end loop;

  insert into public.import_logs (file_name, inserted, updated, skipped, issues, summary, imported_by)
  values (_file_name, total_inserted, total_updated, coalesce((_payload ->> 'skipped')::integer, 0), coalesce(_payload -> 'issues', '[]'::jsonb), result_summary, auth.uid());

  return jsonb_build_object('inserted', total_inserted, 'updated', total_updated, 'skipped', coalesce((_payload ->> 'skipped')::integer, 0), 'summary', result_summary);
end $$;

revoke execute on function public.import_workbook(jsonb, text) from public, anon;
grant execute on function public.import_workbook(jsonb, text) to authenticated;