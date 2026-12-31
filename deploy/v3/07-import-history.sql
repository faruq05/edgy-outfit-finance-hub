-- V3 import, version 2: opening balances AND historical records, one file, one transaction.
-- Every row has a ref (its unique id in the workbook). A ref that was already imported is refused,
-- so re-importing the same file never double-counts. Opening sheets change balances only where they
-- are opening data; history sheets post the real past event on its own date.
-- Run after 01-06. Idempotent: safe to re-run this file.

create table if not exists public.import_refs (
  sheet text not null, ref text not null, created_at timestamptz not null default now(),
  primary key (sheet, ref));
alter table public.import_refs enable row level security;

create or replace function public.import_opening(_payload jsonb, _file_name text, _commit boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  cur text;
  issues jsonb := '[]'; counts jsonb := '{}'; ok int := 0; bad int := 0; sheet text; r jsonb; i int; seen text[] := '{}'; key text;
  _w uuid; _item uuid; _sh uuid; _m text; result jsonb; _ref text; _per uuid; _cat uuid; _oid uuid; _lines jsonb; _lcount int; _p jsonb;
  _status text; _amt numeric; _qty numeric; _cost numeric; _date date; _paid boolean; _pct numeric;
  sheets text[] := array['wallets','items','stock_purchases','assets','receivables','payables','expenses','orders','commission_payments','shareholders'];
  need_ref text[] := array['stock_purchases','expenses','orders','commission_payments'];
begin
  perform public.require_admin();
  begin
    foreach sheet in array sheets loop
      i := 0; cur := sheet;
      for r in select * from jsonb_array_elements(coalesce(_payload->sheet,'[]'::jsonb)) loop
        i := i + 1;
        begin
          _ref := nullif(trim(coalesce(r->>'ref','')),'');
          if sheet = any(need_ref) and _ref is null then raise exception 'Ref is required (a unique id such as ORD-0001)'; end if;
          if _ref is null then _ref := md5(r::text); end if;
          if exists (select 1 from public.import_refs ir where ir.sheet = cur and ir.ref = _ref) then
            raise exception 'Already imported (ref %). Nothing changed.', _ref; end if;
          key := sheet || '|' || _ref;
          if key = any(seen) then raise exception 'Duplicate ref % in this file', _ref; end if;
          seen := seen || key;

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
            if exists (select 1 from public.stock_items where module = _m and (lower(trim(name)) = lower(trim(r->>'name')) or (nullif(r->>'sku','') is not null and lower(trim(sku)) = lower(trim(r->>'sku'))))) then
              raise exception 'Item or SKU already exists: use New/Old entry on the item instead'; end if;
            insert into public.stock_items (module, sku, name, category, unit, selling_price) values (_m, nullif(trim(r->>'sku'),''), trim(r->>'name'), r->>'category',
              coalesce(nullif(r->>'unit',''),'pcs'), coalesce((nullif(r->>'selling_price',''))::numeric,0)) returning id into _item;
            perform public.post_stock_entry(_item, 'old', (nullif(r->>'qty',''))::numeric, coalesce((nullif(r->>'unit_cost',''))::numeric,0), coalesce((nullif(r->>'date',''))::date, current_date), 'Opening import');
          elsif sheet = 'stock_purchases' then
            _m := lower(coalesce(r->>'module',''));
            if _m not in ('product','accessory','dtf') then raise exception 'Module must be product, accessory or dtf'; end if;
            if length(trim(coalesce(r->>'item_name',''))) = 0 then raise exception 'Item name is required'; end if;
            _qty := coalesce((nullif(r->>'qty',''))::numeric,0); _cost := coalesce((nullif(r->>'unit_cost',''))::numeric,-1);
            if _qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
            if _cost < 0 then raise exception 'Cost per unit is required'; end if;
            _date := coalesce((nullif(r->>'date',''))::date, current_date);
            select id into _item from public.stock_items where module = _m and lower(trim(name)) = lower(trim(r->>'item_name')) and voided_at is null;
            if _item is null then
              insert into public.stock_items (module, name, unit, selling_price) values (_m, trim(r->>'item_name'), 'pcs', 0) returning id into _item; end if;
            _amt := coalesce((nullif(r->>'paid_amount',''))::numeric,0);
            if _amt < 0 or _amt > _qty * _cost then raise exception 'Amount paid must be between 0 and the purchase total'; end if;
            _w := null;
            if nullif(trim(coalesce(r->>'paid_wallet','')),'') is not null then
              select id into _w from public.wallets where lower(name) = lower(trim(r->>'paid_wallet')) and is_active;
              if _w is null then raise exception 'Wallet "%" not found', r->>'paid_wallet'; end if; end if;
            if _amt > 0 and _w is null then raise exception 'Choose the wallet the payment came from'; end if;
            perform public.post_stock_entry(_item, 'new', _qty, _cost, _date, coalesce(nullif(r->>'note',''), 'Import ' || _ref), null, nullif(trim(coalesce(r->>'supplier','')),''), _w, _amt);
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
          elsif sheet = 'expenses' then
            _amt := coalesce((nullif(r->>'amount',''))::numeric,0);
            if _amt <= 0 then raise exception 'Amount must be more than zero'; end if;
            _date := coalesce((nullif(r->>'date',''))::date, current_date);
            select id into _cat from public.expense_categories where lower(name) = lower(trim(coalesce(r->>'category',''))) ;
            if _cat is null then
              if length(trim(coalesce(r->>'category',''))) = 0 then raise exception 'Expense category is required'; end if;
              insert into public.expense_categories (name, sort) values (trim(r->>'category'), 99) returning id into _cat; end if;
            _paid := lower(coalesce(r->>'paid','yes')) in ('yes','y','true','1','paid');
            _w := null;
            if nullif(trim(coalesce(r->>'wallet','')),'') is not null then
              select id into _w from public.wallets where lower(name) = lower(trim(r->>'wallet')) and is_active;
              if _w is null then raise exception 'Wallet "%" not found', r->>'wallet'; end if; end if;
            if _paid and _w is null then raise exception 'Paid expense needs a wallet'; end if;
            perform public.post_expense(_date, _cat, _amt, _paid, _w, coalesce(nullif(r->>'note',''), 'Import ' || _ref), null, nullif(trim(coalesce(r->>'payee','')),''));
          elsif sheet = 'orders' then
            _status := coalesce(nullif(trim(r->>'status'),''), 'Delivered');
            if _status not in ('Draft','Confirmed','Delivered') then raise exception 'Status must be Draft, Confirmed or Delivered'; end if;
            if lower(coalesce(r->>'collection','direct')) not in ('direct','courier') then raise exception 'Collection must be direct or courier'; end if;
            select coalesce(jsonb_agg(jsonb_build_object('item_id', si.id, 'qty', (x->>'qty')::numeric, 'unit_price', coalesce(nullif(x->>'unit_price','')::numeric,0))), '[]'::jsonb), count(*)
              into _lines, _lcount
              from jsonb_array_elements(coalesce(_payload->'order_items','[]'::jsonb)) x
              join public.stock_items si on si.module = lower(x->>'module') and lower(trim(si.name)) = lower(trim(x->>'item_name')) and si.voided_at is null
              where x->>'order_ref' = _ref;
            if _lcount <> (select count(*) from jsonb_array_elements(coalesce(_payload->'order_items','[]'::jsonb)) x where x->>'order_ref' = _ref) then
              raise exception 'An order line names an item that is not in Products, Accessories or DTF'; end if;
            if _status <> 'Draft' and _lcount = 0 then raise exception 'Add at least one order line (sheet Order lines) before confirming'; end if;
            _per := null; _pct := null;
            if nullif(trim(coalesce(r->>'commission_person','')),'') is not null then
              select id into _per from public.commission_people where lower(name) = lower(trim(r->>'commission_person')) and active;
              if _per is null then raise exception 'Commission person "%" not found', r->>'commission_person'; end if; end if;
            _amt := coalesce((nullif(r->>'paid_amount',''))::numeric,0); _w := null;
            if nullif(trim(coalesce(r->>'paid_wallet','')),'') is not null then
              select id into _w from public.wallets where lower(name) = lower(trim(r->>'paid_wallet')) and is_active;
              if _w is null then raise exception 'Wallet "%" not found', r->>'paid_wallet'; end if; end if;
            if _amt > 0 and _w is null then raise exception 'Choose the wallet the payment came in to'; end if;
            _p := jsonb_build_object('status', _status, 'order_date', coalesce((nullif(r->>'order_date',''))::date, current_date),
              'customer_name', coalesce(nullif(trim(r->>'customer_name'),''), 'Walk-in'), 'phone', nullif(trim(coalesce(r->>'phone','')),''),
              'collection_mode', lower(coalesce(nullif(r->>'collection',''),'direct')), 'commission_person_id', _per,
              'courier_cost', coalesce((nullif(r->>'courier_cost',''))::numeric,0), 'design_cost', coalesce((nullif(r->>'design_cost',''))::numeric,0),
              'printing_cost', coalesce((nullif(r->>'printing_cost',''))::numeric,0), 'heat_press_amount', coalesce((nullif(r->>'heat_press_amount',''))::numeric,0),
              'note', coalesce(nullif(r->>'note',''), 'Import ' || _ref), 'items', _lines);
            if _amt > 0 then
              _p := _p || jsonb_build_object('initial_payment', jsonb_build_object('amount', _amt, 'wallet_id', _w,
                'date', coalesce((nullif(r->>'paid_date',''))::date, (nullif(r->>'order_date',''))::date, current_date), 'note', 'Import ' || _ref)); end if;
            _oid := public.save_order(_p);
          elsif sheet = 'commission_payments' then
            _amt := coalesce((nullif(r->>'amount',''))::numeric,0);
            if _amt <= 0 then raise exception 'Amount must be more than zero'; end if;
            select id into _per from public.commission_people where lower(name) = lower(trim(coalesce(r->>'person',''))) and active;
            if _per is null then raise exception 'Commission person "%" not found', r->>'person'; end if;
            select id into _w from public.wallets where lower(name) = lower(trim(coalesce(r->>'wallet',''))) and is_active;
            if _w is null then raise exception 'Wallet "%" not found', r->>'wallet'; end if;
            perform public.pay_commission(_per, _w, _amt, coalesce((nullif(r->>'date',''))::date, current_date), coalesce(nullif(r->>'note',''), 'Import ' || _ref));
          elsif sheet = 'shareholders' then
            if length(trim(coalesce(r->>'name',''))) = 0 then raise exception 'Shareholder name is required'; end if;
            select id into _sh from public.shareholders where lower(name) = lower(trim(r->>'name'));
            if _sh is null then insert into public.shareholders (name, ownership_pct) values (trim(r->>'name'), (nullif(r->>'ownership_pct',''))::numeric) returning id into _sh; end if;
            perform public.post_investment(_sh, 'opening', (nullif(r->>'amount',''))::numeric, coalesce((nullif(r->>'date',''))::date, current_date), null, 'Opening import');
          end if;
          insert into public.import_refs (sheet, ref) values (sheet, _ref);
          ok := ok + 1;
          counts := counts || jsonb_build_object(sheet, coalesce((counts->>sheet)::int, 0) + 1);
        exception when others then
          bad := bad + 1;
          issues := issues || jsonb_build_array(jsonb_build_object('sheet', sheet, 'row', i, 'ref', _ref, 'error', sqlerrm));
        end;
      end loop;
    end loop;
    -- Order lines whose order is missing from the Orders sheet
    for r in select * from jsonb_array_elements(coalesce(_payload->'order_items','[]'::jsonb)) loop
      if not exists (select 1 from jsonb_array_elements(coalesce(_payload->'orders','[]'::jsonb)) o where o->>'ref' = r->>'order_ref') then
        bad := bad + 1; issues := issues || jsonb_build_array(jsonb_build_object('sheet','order_items','row',0,'ref',r->>'order_ref','error','Order line has no matching order ref in the Orders sheet'));
      end if;
    end loop;
    result := jsonb_build_object('committed', _commit, 'accepted', ok, 'rejected', bad, 'accepted_by_sheet', counts, 'issues', issues);
    if not _commit then raise exception 'DRY_RUN'; end if;
    insert into public.import_logs (file_name, inserted, skipped, issues, summary) values (coalesce(_file_name,'import'), ok, bad, issues, result);
  exception when others then
    if sqlerrm <> 'DRY_RUN' then raise; end if;
  end;
  return result;
end $$;
