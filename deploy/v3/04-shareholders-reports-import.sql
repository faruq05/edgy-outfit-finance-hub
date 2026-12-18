-- Edgy Outfit V3 / part 4: shareholders, valuation, dashboard, opening-balance import, schedule.

-- ---------- shareholders ----------
create table public.shareholders (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  shares numeric,                 -- only used when ownership_method = 'shares'
  ownership_pct numeric check (ownership_pct is null or (ownership_pct >= 0 and ownership_pct <= 100)),  -- recorded opening ownership
  is_active boolean not null default true, note text,
  created_at timestamptz not null default now());
create table public.investments (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  shareholder_id uuid not null references public.shareholders(id),
  entry_type text not null check (entry_type in ('opening','new')),
  amount numeric not null check (amount > 0),
  inv_date date not null default current_date,
  wallet_id uuid references public.wallets(id), note text,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  check (entry_type = 'opening' or wallet_id is not null));

create or replace function public.post_investment(_shareholder uuid, _type text, _amount numeric, _date date, _wallet uuid, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid();
begin
  perform public.require_admin();
  if _type not in ('opening','new') then raise exception 'Investment must be opening or new'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if not exists (select 1 from public.shareholders where id = _shareholder) then raise exception 'Shareholder not found'; end if;
  if _type = 'new' and _wallet is null then raise exception 'Choose the wallet that received the money'; end if;
  insert into public.investments (id, txn_no, shareholder_id, entry_type, amount, inv_date, wallet_id, note)
  values (_id, public.next_txn_id('INV'), _shareholder, _type, _amount, coalesce(_date,current_date), case when _type='new' then _wallet end, _note);
  -- opening investments are historical capital, not new cash
  if _type = 'new' then
    perform public.wt_post(_wallet, 'in', _amount, 'investment', _date, coalesce(_note,'Shareholder investment'), 'investment', _id);
  end if;
  return _id;
end $$;
create or replace function public.void_investment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.investments where id = _id and voided_at is null) then raise exception 'Investment not found or already void'; end if;
  perform public.wt_reverse_ref('investment', _id, _reason);
  update public.investments set voided_at = now() where id = _id;
end $$;

create or replace view public.shareholder_summary with (security_invoker = true) as
with c as (select s.*, coalesce((select sum(amount) from public.investments i where i.shareholder_id = s.id and i.voided_at is null),0) as capital
           from public.shareholders s where s.is_active),
     t as (select sum(capital) as cap, sum(shares) as sh from c)
select c.id, c.name, c.shares, c.ownership_pct as recorded_pct, c.capital,
  case when t.cap > 0 then round(c.capital / t.cap * 100, 4) else 0 end as capital_ratio_pct,
  case when t.sh > 0 and c.shares is not null then round(c.shares / t.sh * 100, 4) end as share_pct,
  case (select ownership_method from public.business_settings where id = 1)
    when 'shares' then case when t.sh > 0 and c.shares is not null then round(c.shares / t.sh * 100, 4) end
    when 'capital_ratio' then case when t.cap > 0 then round(c.capital / t.cap * 100, 4) else 0 end
    else c.ownership_pct end as ownership_pct
from c cross join t;

-- ---------- valuation (estimate from recorded assets and liabilities) ----------
create or replace function public.business_valuation() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare cash numeric; pv numeric; av numeric; dv numeric; fa numeric; rec numeric; cod numeric; pay_o numeric; pay_l numeric; comm numeric;
        ta numeric; tl numeric;
begin
  select coalesce(sum(balance),0) into cash from public.wallet_balances;
  select coalesce(sum(stock_value) filter (where module='product'),0), coalesce(sum(stock_value) filter (where module='accessory'),0),
         coalesce(sum(stock_value) filter (where module='dtf'),0) into pv, av, dv from public.stock_item_summary;
  select coalesce(sum(value),0) into fa from public.assets where voided_at is null;
  select coalesce(sum(remaining),0) into rec from public.receivables_all;
  select coalesce(sum(cod_held),0) into cod from public.order_summary where status = 'Delivered';
  select coalesce(sum(remaining) filter (where kind <> 'loan'),0), coalesce(sum(remaining) filter (where kind = 'loan'),0) into pay_o, pay_l
    from public.payables_summary where voided_at is null;
  select coalesce(sum(remaining),0) into comm from public.commission_summary;
  ta := cash + pv + av + dv + fa + rec + cod; tl := pay_o + pay_l + comm;
  return jsonb_build_object('settled_cash',cash,'product_inventory',pv,'accessory_inventory',av,'dtf_inventory',dv,'fixed_assets',fa,
    'receivables',rec,'cod_held',cod,'total_assets',ta,'supplier_and_other_payables',pay_o,'loans_to_repay',pay_l,'unpaid_commission',comm,
    'total_liabilities',tl,'net_business_value',ta - tl,
    'note','Estimate based on recorded assets and liabilities, not a market price. COD held by couriers is counted once, as its own asset line, and is not in receivables.');
end $$;

create table public.valuation_snapshots (
  id uuid primary key default gen_random_uuid(),
  snap_date date not null, source text not null default 'manual' check (source in ('manual','scheduled')),
  data jsonb not null, shareholders jsonb not null default '[]', note text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());
create unique index valuation_snapshots_one_scheduled on public.valuation_snapshots (snap_date) where source = 'scheduled';
create or replace function public.take_valuation_snapshot(_note text default null, _source text default 'manual') returns uuid
language plpgsql security definer set search_path = public as $$
declare _v jsonb := public.business_valuation(); _id uuid;
begin
  perform public.require_admin();
  insert into public.valuation_snapshots (snap_date, source, data, note, shareholders)
  select current_date, _source, _v, _note,
    coalesce(jsonb_agg(jsonb_build_object('name', name, 'capital', capital, 'ownership_pct', ownership_pct,
      'value', round(coalesce(ownership_pct,0) / 100 * (_v->>'net_business_value')::numeric, 2))), '[]'::jsonb)
  from public.shareholder_summary
  on conflict (snap_date) where source = 'scheduled' do update set data = excluded.data, shareholders = excluded.shareholders
  returning id into _id;
  return _id;
end $$;

-- ---------- dashboard ----------
create or replace function public.dashboard_summary(_year int default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare y int := coalesce(_year, extract(year from current_date)::int); v jsonb := public.business_valuation(); r jsonb;
begin
  select jsonb_build_object(
    'year', y,
    'business', jsonb_build_object(
      'active_products', (select count(*) from public.stock_items where module='product' and is_active),
      'inactive_products', (select count(*) from public.stock_items where module='product' and not is_active),
      'customers', (select count(*) from public.customers where archived_at is null),
      'total_orders', (select count(*) from public.orders where status <> 'Cancelled'),
      'sales_this_year', (select coalesce(sum(total_cod),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'delivered_orders', (select count(*) from public.orders where status = 'Delivered'),
      'pending_orders', (select count(*) from public.orders where status in ('Draft','Confirmed'))),
    'financial', jsonb_build_object(
      'settled_cash', v->'settled_cash', 'receivables', v->'receivables', 'cod_held', v->'cod_held', 'payables', (v->>'supplier_and_other_payables')::numeric + (v->>'loans_to_repay')::numeric,
      'expenses_this_year', (select coalesce(sum(amount),0) from public.expenses where voided_at is null and extract(year from expense_date) = y),
      'gross_profit_this_year', (select coalesce(sum(gross_profit),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'net_profit_this_year', (select coalesce(sum(net_profit),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'net_profit_all_time', (select coalesce(sum(net_profit),0) from public.order_summary where is_sale)),
    'assets_liabilities', jsonb_build_object('total_assets', v->'total_assets', 'fixed_assets', v->'fixed_assets', 'total_liabilities', v->'total_liabilities', 'business_valuation', v->'net_business_value'),
    'inventory', (select jsonb_object_agg(module, jsonb_build_object('value', val, 'qty', qty)) from
       (select module, sum(stock_value) as val, sum(qty_on_hand) as qty from public.stock_item_summary group by module) m),
    'commission', jsonb_build_object('earned', (select coalesce(sum(earned),0) from public.commission_summary), 'paid', (select coalesce(sum(paid),0) from public.commission_summary),
      'outstanding', (select coalesce(sum(remaining),0) from public.commission_summary)),
    'heat_press', jsonb_build_object('total', (select coalesce(sum(heat_press_amount),0) from public.orders where status in ('Confirmed','Delivered')),
      'orders', (select count(*) from public.orders where status in ('Confirmed','Delivered') and heat_press_amount > 0)),
    'valuation', v) into r;
  return r;
end $$;

-- ---------- opening-balance import (validated, logged, never creates sales/expenses/payments) ----------
create or replace function public.import_opening(_payload jsonb, _file_name text, _commit boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  issues jsonb := '[]'; ok int := 0; bad int := 0; sheet text; r jsonb; i int; seen text[] := '{}'; key text;
  _w uuid; _item uuid; _sh uuid; _m text; result jsonb;
begin
  perform public.require_admin();
  begin
    for sheet in select unnest(array['wallets','items','assets','receivables','payables','shareholders']) loop
      i := 0;
      for r in select * from jsonb_array_elements(coalesce(_payload->sheet,'[]'::jsonb)) loop
        i := i + 1;
        begin
          if sheet = 'wallets' then
            if length(trim(coalesce(r->>'name',''))) = 0 then raise exception 'Wallet name is required'; end if;
            if coalesce((nullif(r->>'opening_balance',''))::numeric,0) < 0 then raise exception 'Opening balance cannot be negative'; end if;
            insert into public.wallets (name, kind, opening_balance) values (trim(r->>'name'), coalesce(r->>'kind','Wallet'), coalesce((nullif(r->>'opening_balance',''))::numeric,0))
              on conflict (name) do update set opening_balance = excluded.opening_balance;
          elsif sheet = 'items' then
            _m := lower(coalesce(r->>'module',''));
            if _m not in ('product','accessory','dtf') then raise exception 'Module must be product, accessory or dtf'; end if;
            if length(trim(coalesce(r->>'name',''))) = 0 then raise exception 'Item name is required'; end if;
            if coalesce((nullif(r->>'qty',''))::numeric,0) <= 0 then raise exception 'Quantity must be more than zero'; end if;
            if coalesce((nullif(r->>'unit_cost',''))::numeric,0) < 0 then raise exception 'Cost cannot be negative'; end if;
            key := _m || '|' || lower(trim(coalesce(nullif(r->>'sku',''), r->>'name')));
            if key = any(seen) then raise exception 'Duplicate SKU/name in this file'; end if;
            seen := seen || key;
            if exists (select 1 from public.stock_items where module = _m and (lower(trim(name)) = lower(trim(r->>'name')) or (nullif(r->>'sku','') is not null and lower(trim(sku)) = lower(trim(r->>'sku'))))) then
              raise exception 'Item or SKU already exists: use New/Old entry on the item instead'; end if;
            insert into public.stock_items (module, sku, name, category, unit, selling_price) values (_m, nullif(trim(r->>'sku'),''), trim(r->>'name'), r->>'category',
              coalesce(nullif(r->>'unit',''),'pcs'), coalesce((nullif(r->>'selling_price',''))::numeric,0)) returning id into _item;
            perform public.post_stock_entry(_item, 'old', (nullif(r->>'qty',''))::numeric, coalesce((nullif(r->>'unit_cost',''))::numeric,0), coalesce((nullif(r->>'date',''))::date, current_date), 'Opening import');
          elsif sheet = 'assets' then
            if coalesce((nullif(r->>'value',''))::numeric,-1) < 0 then raise exception 'Asset value is required and cannot be negative'; end if;
            perform public.post_asset(r->>'name', r->>'category', 'old', (nullif(r->>'value',''))::numeric, coalesce((nullif(r->>'date',''))::date, current_date), r->>'note');
          elsif sheet = 'receivables' then
            if coalesce((nullif(r->>'amount',''))::numeric,0) <= 0 then raise exception 'Amount must be more than zero'; end if;
            perform public.add_opening_receivable(null, r->>'customer_name', r->>'phone', (nullif(r->>'amount',''))::numeric, (nullif(r->>'due_date',''))::date, coalesce(r->>'note','Opening receivable'));
          elsif sheet = 'payables' then
            if coalesce((nullif(r->>'amount',''))::numeric,0) <= 0 then raise exception 'Amount must be more than zero'; end if;
            if length(trim(coalesce(r->>'party',''))) = 0 then raise exception 'Supplier/person name is required'; end if;
            perform public.add_payable(r->>'party', null, (nullif(r->>'amount',''))::numeric, coalesce((nullif(r->>'date',''))::date, current_date), coalesce(r->>'reason','Opening payable'), (nullif(r->>'due_date',''))::date);
          elsif sheet = 'shareholders' then
            if length(trim(coalesce(r->>'name',''))) = 0 then raise exception 'Shareholder name is required'; end if;
            select id into _sh from public.shareholders where lower(name) = lower(trim(r->>'name'));
            if _sh is null then insert into public.shareholders (name, ownership_pct) values (trim(r->>'name'), (nullif(r->>'ownership_pct',''))::numeric) returning id into _sh; end if;
            perform public.post_investment(_sh, 'opening', (nullif(r->>'amount',''))::numeric, coalesce((nullif(r->>'date',''))::date, current_date), null, 'Opening import');
          end if;
          ok := ok + 1;
        exception when others then
          bad := bad + 1;
          issues := issues || jsonb_build_array(jsonb_build_object('sheet', sheet, 'row', i, 'error', sqlerrm));
        end;
      end loop;
    end loop;
    result := jsonb_build_object('committed', _commit, 'accepted', ok, 'rejected', bad, 'issues', issues);
    if not _commit then raise exception 'DRY_RUN'; end if;
    insert into public.import_logs (file_name, inserted, skipped, issues, summary) values (coalesce(_file_name,'import'), ok, bad, issues, result);
  exception when others then
    if sqlerrm <> 'DRY_RUN' then raise; end if;
  end;
  return result;
end $$;

-- ---------- seed: the four existing shareholders and their historical capital (BDT 90,180) ----------
insert into public.shareholders (name, ownership_pct) values ('Shareholder 1',25),('Shareholder 2',25),('Shareholder 3',25),('Shareholder 4',25);
insert into public.investments (txn_no, shareholder_id, entry_type, amount, inv_date, note)
select public.next_txn_id('INV'), s.id, 'opening', v.amt, date '2026-12-01', 'Opening investment (historical capital)'
from (values ('Shareholder 1',21500),('Shareholder 2',21500),('Shareholder 3',21500),('Shareholder 4',25680)) v(nm, amt)
join public.shareholders s on s.name = v.nm;

-- ---------- scheduled jobs ----------
select cron.schedule('edgy-v3-monthly-valuation', '10 0 1 * *', $$select public.take_valuation_snapshot('Scheduled monthly snapshot','scheduled')$$);
