-- Edgy Outfit V3 / part 11: money accuracy fixes from the full audit (31 Dec).
-- Run after 01..10, BEFORE the matching screens go live. Safe to re-run. No existing row is changed or deleted.
-- To undo: run 11-rollback.sql.
--   1. Re-saving a confirmed or delivered order keeps each product's original unit cost
--   2. Money not yet refunded on returned or cancelled orders is a liability (refund_due)
--   3. A refund on a delivered order lowers that order's sales, profit and commission
--   4. A payment larger than the wallet balance is refused
--   5. Confirmed, not yet delivered goods stay in the valuation; money taken for them is owed to the customer
--   6. "Today" means today in Dhaka

begin;

-- What a refund means. NULL = recorded before this script: it keeps counting the way it did.
alter table public.order_payments add column if not exists refund_type text check (refund_type in ('price','advance'));

create or replace view public.order_summary with (security_invoker = true) as
select q.*,
  q.total_cod - q.product_cost - q.courier_cost - q.design_cost - q.printing_cost - q.heat_press_amount - q.other_costs - case when q.is_sale then rf.price else 0 end as gross_profit,
  case when q.is_sale then q.commission_amount else 0 end as commission_earned,
  q.total_cod - q.product_cost - q.courier_cost - q.design_cost - q.printing_cost - q.heat_press_amount - q.other_costs - case when q.is_sale then rf.price else 0 end
    - case when q.is_sale then q.commission_amount else 0 end as net_profit,
  q.receipts + q.settlements - q.refunds as received_total,
  q.cod_courier_amount - q.settlements as cod_held,
  case when q.status = 'Delivered' then greatest(q.total_cod - q.receipts + rf.advance - q.cod_courier_amount, 0) else 0 end as receivable,
  case when q.receipts + q.settlements - q.refunds >= q.total_cod - rf.price and q.total_cod > 0 then 'Paid'
       when q.receipts + q.settlements - q.refunds > 0 then 'Part-paid' else 'Unpaid' end as payment_status,
  sp.goods_cost, sp.accessory_cost, sp.dtf_cost,
  rf.price as price_refunds, rf.advance as advance_refunds,
  q.total_cod - case when q.is_sale then rf.price else 0 end as net_sales,
  case when q.status in ('Returned','Cancelled') then greatest(q.receipts + q.settlements - q.refunds, 0) else 0 end as refund_due,
  case when q.status in ('Draft','Confirmed') then greatest(q.receipts + q.settlements - q.refunds, 0) else 0 end as advance_held,
  case when q.status = 'Confirmed' then q.product_cost else 0 end as reserved_cost
from (
  select o.*, o.status in ('Confirmed','Delivered') as is_sale,
    coalesce(i.amount,0) as product_amount, coalesce(i.cost,0) as product_cost,
    o.delivery_charge + coalesce(i.amount,0) as total_cod,
    coalesce(oc.total,0) as other_costs,
    coalesce(p.receipts,0) as receipts, coalesce(p.settlements,0) as settlements, coalesce(p.refunds,0) as refunds,
    coalesce(ce.amount,0) as commission_amount,
    p2.name as commission_person_name, p2.code as commission_person_code
  from (select * from public.orders where voided_at is null) o
  left join lateral (select sum(qty*unit_price) as amount, sum(qty*unit_cost) as cost from public.order_items x where x.order_id = o.id) i on true
  left join lateral (select sum(amount) as total from public.order_other_costs x where x.order_id = o.id) oc on true
  left join lateral (select sum(amount) filter (where kind='receipt') as receipts, sum(amount) filter (where kind='cod_settlement') as settlements,
      sum(amount) filter (where kind='refund') as refunds from public.order_payments x where x.order_id = o.id and x.voided_at is null) p on true
  left join lateral (select sum(amount) as amount from public.commission_entries x where x.order_id = o.id and x.voided_at is null) ce on true
  left join public.commission_people p2 on p2.id = o.commission_person_id
) q
left join lateral (select coalesce(sum(x.qty*x.unit_cost) filter (where si.module = 'product'),0) as goods_cost,
    coalesce(sum(x.qty*x.unit_cost) filter (where si.module = 'accessory'),0) as accessory_cost,
    coalesce(sum(x.qty*x.unit_cost) filter (where si.module = 'dtf'),0) as dtf_cost
  from public.order_items x join public.stock_items si on si.id = x.item_id where x.order_id = q.id) sp on true
left join lateral (select coalesce(sum(amount) filter (where refund_type = 'price'),0) as price,
    coalesce(sum(amount) filter (where refund_type = 'advance'),0) as advance
  from public.order_payments x where x.order_id = q.id and x.kind = 'refund' and x.voided_at is null) rf on true;
-- Commission follows the order's gross profit (same rate as when the order was saved).
create or replace function public.refresh_commission(_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e record; g numeric; a numeric;
begin
  select * into e from public.commission_entries where order_id = _order and voided_at is null;
  if not found then return; end if;
  select gross_profit into g from public.order_summary where id = _order and is_sale;
  if g is null then return; end if;
  a := round(greatest(g,0) * e.pct / 100, 2);
  if a = e.amount then return; end if;
  update public.commission_entries set voided_at = now() where id = e.id;
  insert into public.commission_entries (order_id, person_id, gross_profit, pct, amount) values (_order, e.person_id, g, e.pct, a);
end $$;
revoke execute on function public.refresh_commission(uuid) from public, anon, authenticated;

create or replace function public.wt_post(_wallet uuid, _dir text, _amount numeric, _kind text, _date date, _note text, _ref_type text, _ref_id uuid, _prefix text default 'WT')
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid; w record; _bal numeric;
begin
  if _wallet is null then raise exception 'Choose a wallet: cash moved but no wallet was selected'; end if;
  select * into w from public.wallets where id = _wallet for update;
  if not found then raise exception 'Wallet not found'; end if;
  if not w.is_active then raise exception 'Wallet "%" is inactive', w.name; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _dir = 'out' and _kind not in ('correction','reversal') then
    select w.opening_balance + coalesce(sum(case direction when 'in' then amount else -amount end),0) into _bal
      from public.wallet_txns where wallet_id = _wallet;
    if _amount > _bal then raise exception 'Not enough money in "%": available %, needed %', w.name, round(_bal,2), round(_amount,2); end if;
  end if;
  insert into public.wallet_txns (txn_no, wallet_id, direction, amount, kind, txn_date, note, ref_type, ref_id)
  values (public.next_txn_id(_prefix), _wallet, _dir, _amount, _kind, coalesce(_date, current_date), _note, _ref_type, _ref_id)
  returning id into _id;
  return _id;
end $$;

create or replace function public.save_order(_p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _id uuid := nullif(_p->>'id','')::uuid; old_found boolean := false; old_status text; old_mode text; old_cod numeric; old_person uuid; old_pct numeric; _status text := coalesce(_p->>'status','Draft');
  _cust uuid := nullif(_p->>'customer_id','')::uuid; _cname text := trim(coalesce(_p->>'customer_name',''));
  _phone text := nullif(trim(coalesce(_p->>'phone','')),''); _person uuid := nullif(_p->>'commission_person_id','')::uuid;
  _pct numeric; _mode text := coalesce(_p->>'collection_mode','direct');
  it jsonb; oc jsonb; q numeric; v numeric; _avg numeric; _cost numeric; _qty numeric; _price numeric;
  _kept jsonb := '{}'::jsonb; s record; _cod numeric; _settled numeric := 0; _receipts numeric := 0; _paywallet uuid; _payamt numeric;
begin
  perform public.require_member();
  if _status not in ('Draft','Confirmed','Delivered') then raise exception 'Use Returned or Cancel order for those; status must be Draft, Confirmed or Delivered'; end if;
  if _mode not in ('direct','courier') then raise exception 'Invalid collection mode'; end if;
  if jsonb_array_length(coalesce(_p->'items','[]'::jsonb)) = 0 and _status <> 'Draft' then raise exception 'Add at least one product before confirming the order'; end if;

  if _cust is null and _cname <> '' then
    if _phone is not null then select id into _cust from public.customers where phone = _phone; end if;
    if _cust is null then insert into public.customers (name, phone, address) values (_cname, _phone, nullif(_p->>'address','')) returning id into _cust; end if;
  end if;
  if _cust is not null then
    select name, coalesce(_phone, phone) into _cname, _phone from public.customers where id = _cust;
  end if;
  if _cname = '' then raise exception 'Customer name is required'; end if;

  if _id is not null then
    select status, collection_mode, cod_courier_amount, commission_person_id, commission_pct into old_status, old_mode, old_cod, old_person, old_pct
      from public.orders where id = _id and voided_at is null for update;
    if not found then raise exception 'Order not found'; end if;
    old_found := true;
    if old_status in ('Cancelled','Returned') then raise exception 'A % order cannot be edited', lower(old_status); end if;
    -- reverse previous stock and commission effects before applying corrected values
    if old_status in ('Confirmed','Delivered') then
      select coalesce(jsonb_object_agg(item_id, c), '{}'::jsonb) into _kept
        from (select item_id, sum(qty * unit_cost) / sum(qty) as c from public.order_items where order_id = _id group by item_id) k;
    end if;
    perform public.sm_reverse_ref('order', _id, 'Order edited');
    update public.commission_entries set voided_at = now() where order_id = _id and voided_at is null;
    delete from public.order_items where order_id = _id;
    delete from public.order_other_costs where order_id = _id;
  end if;

  if _person is not null then
    if old_found and old_person is not distinct from _person and old_pct is not null then _pct := old_pct;
    else select pct into _pct from public.commission_people where id = _person and is_active; end if;
    if _pct is null then raise exception 'Choose an active commission person'; end if;
  end if;

  if _id is null then
    _id := gen_random_uuid();
    insert into public.orders (id, order_no, order_date, customer_id, customer_name, phone, address, status, delivery_charge, courier_cost, design_cost,
      printing_cost, heat_press_amount, commission_person_id, commission_pct, collection_mode, note)
    values (_id, public.next_txn_id('ORD'), coalesce((_p->>'order_date')::date, current_date), _cust, _cname, _phone, nullif(_p->>'address',''), _status,
      coalesce((_p->>'delivery_charge')::numeric,0), coalesce((_p->>'courier_cost')::numeric,0), coalesce((_p->>'design_cost')::numeric,0),
      coalesce((_p->>'printing_cost')::numeric,0), coalesce((_p->>'heat_press_amount')::numeric,0), _person, _pct, _mode, nullif(_p->>'note',''));
  else
    update public.orders set order_date = coalesce((_p->>'order_date')::date, order_date), customer_id = _cust, customer_name = _cname, phone = _phone,
      address = nullif(_p->>'address',''), status = _status, delivery_charge = coalesce((_p->>'delivery_charge')::numeric,0),
      courier_cost = coalesce((_p->>'courier_cost')::numeric,0), design_cost = coalesce((_p->>'design_cost')::numeric,0),
      printing_cost = coalesce((_p->>'printing_cost')::numeric,0), heat_press_amount = coalesce((_p->>'heat_press_amount')::numeric,0),
      commission_person_id = _person, commission_pct = _pct, collection_mode = _mode, note = nullif(_p->>'note','') where id = _id;
  end if;

  for it in select * from jsonb_array_elements(coalesce(_p->'items','[]'::jsonb)) loop
    _qty := (it->>'qty')::numeric; _price := coalesce((it->>'unit_price')::numeric, 0);
    if _qty is null or _qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
    select q_on_hand, q_value into q, v from public.stock_qty_value((it->>'item_id')::uuid);
    _avg := coalesce((_kept->>(it->>'item_id'))::numeric, case when q > 0 then v / q else 0 end);
    if _status in ('Confirmed','Delivered') then
      if q < _qty then raise exception 'Not enough stock for "%": available %, needed %', (select name from public.stock_items where id = (it->>'item_id')::uuid), q, _qty; end if;
      perform public.sm_post((it->>'item_id')::uuid, 'sale', -_qty, -round(_qty * _avg, 4), (select order_date from public.orders where id = _id), 'order', _id);
      -- no goods left: clear any value left behind, so it cannot inflate the valuation (reversed with the order)
      select q_on_hand, q_value into q, v from public.stock_qty_value((it->>'item_id')::uuid);
      if q = 0 and v <> 0 then
        perform public.sm_post((it->>'item_id')::uuid, 'adjust', 0, -v, (select order_date from public.orders where id = _id), 'order', _id, 'No stock left');
      end if;
    end if;
    insert into public.order_items (order_id, item_id, qty, unit_price, unit_cost) values (_id, (it->>'item_id')::uuid, _qty, _price, _avg);
  end loop;
  for oc in select * from jsonb_array_elements(coalesce(_p->'other_costs','[]'::jsonb)) loop
    if coalesce((oc->>'amount')::numeric,0) > 0 then
      insert into public.order_other_costs (order_id, label, amount) values (_id, coalesce(nullif(trim(oc->>'label'),''),'Other cost'), (oc->>'amount')::numeric);
    end if;
  end loop;

  -- COD held by the courier
  select * into s from public.order_summary where id = _id;
  _receipts := s.receipts - s.advance_refunds; _settled := s.settlements;
  if _status = 'Delivered' and _mode = 'courier' then
    _cod := coalesce((_p->>'cod_courier_amount')::numeric, case when old_found and old_status = 'Delivered' and old_mode = 'courier' then old_cod end, s.total_cod - _receipts);
  else _cod := 0; end if;
  if _cod < _settled then raise exception 'Void the COD settlements first: courier already paid % of this order', _settled; end if;
  if _receipts + _cod > s.total_cod then raise exception 'Received (%) plus courier-held COD (%) is more than the order total (%)', _receipts, _cod, s.total_cod; end if;
  update public.orders set cod_courier_amount = _cod where id = _id;

  -- commission earned when the order is a real sale
  if _status in ('Confirmed','Delivered') and _person is not null then
    select * into s from public.order_summary where id = _id;
    insert into public.commission_entries (order_id, person_id, gross_profit, pct, amount)
    values (_id, _person, s.gross_profit, _pct, round(greatest(s.gross_profit,0) * _pct / 100, 2));
  end if;

  -- optional payment taken with the order
  _paywallet := nullif(_p #>> '{initial_payment,wallet_id}','')::uuid; _payamt := coalesce((_p #>> '{initial_payment,amount}')::numeric, 0);
  if _payamt > 0 then
    perform public.record_order_payment(_id, 'receipt', _paywallet, _payamt, coalesce((_p #>> '{initial_payment,date}')::date, current_date), _p #>> '{initial_payment,note}');
  end if;
  return _id;
end $$;

create or replace function public.record_order_payment(_order uuid, _kind text, _wallet uuid, _amount numeric, _date date, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s record; _id uuid := gen_random_uuid(); _wk text;
begin
  perform public.require_member();
  select * into s from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _kind = 'receipt' then
    if s.status in ('Cancelled','Returned') then raise exception 'This order is %', lower(s.status); end if;
    if _amount > s.total_cod - s.receipts + s.advance_refunds - s.cod_courier_amount then raise exception 'Payment (%) is more than the amount still owed by the customer (%)', _amount, s.total_cod - s.receipts + s.advance_refunds - s.cod_courier_amount; end if;
    _wk := case when s.status = 'Delivered' then 'customer_receipt' else 'order_receipt' end;
  elsif _kind = 'cod_settlement' then
    if _amount > s.cod_held then raise exception 'Settlement (%) is more than the COD still held by the courier (%)', _amount, s.cod_held; end if;
    _wk := 'cod_settlement';
  elsif _kind = 'refund' then
    perform public.require_admin();
    if _amount > s.received_total then raise exception 'Refund (%) is more than the money received for this order (%)', _amount, s.received_total; end if;
    _wk := 'refund';
  else raise exception 'Unknown payment type'; end if;
  insert into public.order_payments (id, txn_no, order_id, kind, wallet_id, amount, pay_date, note, refund_type)
  values (_id, public.next_txn_id('OPY'), _order, _kind, _wallet, _amount, coalesce(_date,current_date), _note,
    case when _kind <> 'refund' then null when s.status = 'Delivered' then 'price' when s.status in ('Draft','Confirmed') then 'advance' end);
  perform public.wt_post(_wallet, case when _kind = 'refund' then 'out' else 'in' end, _amount, _wk, _date, coalesce(_note, s.order_no), 'order_payment', _id);
  if _kind = 'refund' then perform public.refresh_commission(_order); end if;
  return _id;
end $$;

create or replace function public.void_order_payment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.order_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('order_payment', _id, _reason);
  update public.order_payments set voided_at = now() where id = _id;
  perform public.refresh_commission((select order_id from public.order_payments where id = _id));
end $$;

create or replace function public.business_valuation() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare cash numeric; pv numeric; av numeric; dv numeric; fa numeric; rec numeric; cod numeric; pay_o numeric; pay_l numeric; comm numeric;
        ta numeric; tl numeric; res numeric; due numeric; adv numeric;
begin
  select coalesce(sum(balance),0) into cash from public.wallet_balances;
  select coalesce(sum(stock_value) filter (where module='product'),0), coalesce(sum(stock_value) filter (where module='accessory'),0),
         coalesce(sum(stock_value) filter (where module='dtf'),0) into pv, av, dv from public.stock_item_summary;
  select coalesce(sum(value),0) into fa from public.assets where voided_at is null and is_active;
  select coalesce(sum(remaining),0) into rec from public.receivables_all;
  select coalesce(sum(cod_held),0) into cod from public.order_summary where status = 'Delivered';
  select coalesce(sum(remaining) filter (where kind <> 'loan'),0), coalesce(sum(remaining) filter (where kind = 'loan'),0) into pay_o, pay_l
    from public.payables_summary where voided_at is null;
  select coalesce(sum(remaining),0) into comm from public.commission_summary;
  select coalesce(sum(reserved_cost),0), coalesce(sum(refund_due),0), coalesce(sum(advance_held),0) into res, due, adv from public.order_summary;
  ta := cash + pv + av + dv + res + fa + rec + cod; tl := pay_o + pay_l + comm + due + adv;
  return jsonb_build_object('settled_cash',cash,'product_inventory',pv,'accessory_inventory',av,'dtf_inventory',dv,'reserved_goods',res,'refunds_due',due,'customer_advances',adv,'fixed_assets',fa,
    'receivables',rec,'cod_held',cod,'total_assets',ta,'supplier_and_other_payables',pay_o,'loans_to_repay',pay_l,'unpaid_commission',comm,
    'total_liabilities',tl,'net_business_value',ta - tl,
    'note','Estimate based on recorded assets and liabilities, not a market price. COD held by couriers is counted once, as its own asset line, and is not in receivables.');
end $$;

create or replace function public.dashboard_summary(_year int default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare y int := coalesce(_year, extract(year from current_date)::int); v jsonb := public.business_valuation(); r jsonb;
begin
  select jsonb_build_object(
    'year', y,
    'business', jsonb_build_object(
      'active_products', (select count(*) from public.stock_items where module='product' and voided_at is null and is_active),
      'inactive_products', (select count(*) from public.stock_items where module='product' and voided_at is null and not is_active),
      'customers', (select count(*) from public.customers where archived_at is null and voided_at is null),
      'total_orders', (select count(*) from public.orders where voided_at is null and status not in ('Cancelled','Returned')),
      'sales_this_year', (select coalesce(sum(net_sales),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'delivered_orders', (select count(*) from public.orders where voided_at is null and status = 'Delivered'),
      'pending_orders', (select count(*) from public.orders where voided_at is null and status in ('Draft','Confirmed')),
      'returned_orders', (select count(*) from public.orders where voided_at is null and status = 'Returned')),
    'financial', jsonb_build_object(
      'settled_cash', v->'settled_cash', 'receivables', v->'receivables', 'cod_held', v->'cod_held', 'payables', (v->>'supplier_and_other_payables')::numeric + (v->>'loans_to_repay')::numeric + (v->>'refunds_due')::numeric,
      'expenses_this_year', (select coalesce(sum(amount),0) from public.expenses where voided_at is null and extract(year from expense_date) = y),
      'gross_profit_this_year', (select coalesce(sum(gross_profit),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'net_profit_this_year', (select coalesce(sum(net_profit),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'net_profit_all_time', (select coalesce(sum(net_profit),0) from public.order_summary where is_sale)),
    'assets_liabilities', jsonb_build_object('total_assets', v->'total_assets', 'fixed_assets', v->'fixed_assets', 'total_liabilities', v->'total_liabilities', 'business_valuation', v->'net_business_value'),
    'inventory', (select jsonb_object_agg(module, jsonb_build_object('value', val, 'qty', qty)) from
       (select module, sum(stock_value) as val, sum(qty_on_hand) as qty from public.stock_item_summary group by module) m),
    'commission', jsonb_build_object('earned', (select coalesce(sum(earned),0) from public.commission_summary), 'paid', (select coalesce(sum(paid),0) from public.commission_summary),
      'outstanding', (select coalesce(sum(remaining),0) from public.commission_summary)),
    'heat_press', jsonb_build_object('total', (select coalesce(sum(heat_press_amount),0) from public.orders where voided_at is null and status in ('Confirmed','Delivered')),
      'orders', (select count(*) from public.orders where voided_at is null and status in ('Confirmed','Delivered') and heat_press_amount > 0)),
    'valuation', v) into r;
  return r;
end $$;

-- Dates: the database runs in UTC, so give every function of this app the Dhaka clock.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set timezone = %L', f.sig, 'Asia/Dhaka');
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
