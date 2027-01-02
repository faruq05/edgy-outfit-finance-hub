-- Edgy Outfit V3 / part 9: changes from the client's review meeting.
-- Additive and safe to re-run. No row is deleted or rewritten; existing orders keep their totals.
-- Run after 01..08, BEFORE the matching screens go live (the older screens keep working with it).
--   * DTF by size: several sizes (or items) in one Old/New entry, saved all together or not at all
--   * Orders: Returned status, and the stock cost split into Product, Accessories and DTF
--   * Assets: Active / Inactive. An inactive asset leaves the asset total; no cash moves
--   * Receivables: Old (no cash) or New (money lent out of a wallet), like payables
--   * Shareholder added together with the ownership % and the investment

begin;

-- ---------- columns and allowed values ----------
alter table public.assets add column if not exists is_active boolean not null default true;
alter table public.assets add column if not exists inactive_on date;
alter table public.assets add column if not exists inactive_reason text;

alter table public.opening_receivables add column if not exists entry_type text not null default 'old';
alter table public.opening_receivables add column if not exists wallet_id uuid references public.wallets(id);
alter table public.opening_receivables add column if not exists rec_date date;
alter table public.opening_receivables drop constraint if exists opening_receivables_entry_type_check;
alter table public.opening_receivables add constraint opening_receivables_entry_type_check
  check (entry_type in ('old','new') and (entry_type = 'old' or wallet_id is not null));

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in ('Draft','Confirmed','Delivered','Returned','Cancelled'));

alter table public.wallet_txns drop constraint if exists wallet_txns_kind_check;
alter table public.wallet_txns add constraint wallet_txns_kind_check check (kind in ('order_receipt','cod_settlement','customer_receipt','refund',
  'purchase_payment','asset_payment','expense','commission_payment','payable_repayment','loan_received','loan_given','loan_returned','investment',
  'transfer_in','transfer_out','correction','reversal'));

-- ---------- views (new columns are added at the end, so nothing that reads them breaks) ----------
-- product_cost stays the cost of everything taken from stock; the three new columns split it.
create or replace view public.order_summary with (security_invoker = true) as
select q.*,
  q.total_cod - q.product_cost - q.courier_cost - q.design_cost - q.printing_cost - q.heat_press_amount - q.other_costs as gross_profit,
  case when q.is_sale then q.commission_amount else 0 end as commission_earned,
  q.total_cod - q.product_cost - q.courier_cost - q.design_cost - q.printing_cost - q.heat_press_amount - q.other_costs
    - case when q.is_sale then q.commission_amount else 0 end as net_profit,
  q.receipts + q.settlements - q.refunds as received_total,
  q.cod_courier_amount - q.settlements as cod_held,
  case when q.status = 'Delivered' then greatest(q.total_cod - q.receipts - q.cod_courier_amount, 0) else 0 end as receivable,
  case when q.receipts + q.settlements - q.refunds >= q.total_cod and q.total_cod > 0 then 'Paid'
       when q.receipts + q.settlements - q.refunds > 0 then 'Part-paid' else 'Unpaid' end as payment_status,
  sp.goods_cost, sp.accessory_cost, sp.dtf_cost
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
  from public.order_items x join public.stock_items si on si.id = x.item_id where x.order_id = q.id) sp on true;
create or replace view public.receivables_all with (security_invoker = true) as
select 'order'::text as source, o.id as ref_id, o.customer_id, o.customer_name, o.phone, o.order_no as reference, o.order_date as entry_date,
  o.total_cod - o.cod_courier_amount as total_due, o.receipts as received, o.receivable as remaining,
  case when o.receivable <= 0 then 'Paid' when o.receipts > 0 then 'Part-paid' else 'Unpaid' end as status, null::date as due_date, o.note, 'order'::text as entry_type
from public.order_summary o where o.status = 'Delivered' and o.total_cod - o.cod_courier_amount > 0
union all
select 'opening', r.id, r.customer_id, r.customer_name, r.phone, r.txn_no, coalesce(r.rec_date, (r.created_at)::date), r.amount, coalesce(p.paid,0), r.amount - coalesce(p.paid,0),
  case when r.amount - coalesce(p.paid,0) <= 0 then 'Paid' when coalesce(p.paid,0) > 0 then 'Part-paid' else 'Unpaid' end, r.due_date, r.note, r.entry_type
from public.opening_receivables r
left join lateral (select sum(amount) as paid from public.receivable_payments x where x.opening_receivable_id = r.id and x.voided_at is null) p on true
where r.voided_at is null;

-- ---------- orders: Returned ----------
-- Goods came back after the courier took them. No longer a sale: commission and receivable are cancelled, stock returns
-- if the goods are sellable. Money already received stays in its wallet until a refund is recorded.
create or replace function public.return_order(_order uuid, _restock boolean, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o record;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
  select * into o from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if o.status not in ('Confirmed','Delivered') then raise exception 'Only a confirmed or delivered order can be returned'; end if;
  if _restock then perform public.sm_reverse_ref('order', _order, coalesce(_reason,'Order returned, goods back in stock')); end if;
  update public.commission_entries set voided_at = now() where order_id = _order and voided_at is null;
  -- the courier no longer holds anything for this order; what it already settled stays recorded
  update public.orders set status = 'Returned', restocked = _restock, cancel_reason = _reason, cod_courier_amount = o.settlements where id = _order;
end $$;

create or replace function public.cancel_order(_order uuid, _restock boolean, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o record;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
  select * into o from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if o.status in ('Cancelled','Returned') then raise exception 'Order is already %', lower(o.status); end if;
  if o.settlements > 0 then raise exception 'Void the COD settlements of this order first'; end if;
  if _restock then perform public.sm_reverse_ref('order', _order, coalesce(_reason,'Order cancelled, goods returned')); end if;
  update public.commission_entries set voided_at = now() where order_id = _order and voided_at is null;
  update public.orders set status = 'Cancelled', restocked = _restock, cancel_reason = _reason, cod_courier_amount = 0 where id = _order;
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
    if _amount > s.total_cod - s.receipts - s.cod_courier_amount then raise exception 'Payment (%) is more than the amount still owed by the customer (%)', _amount, s.total_cod - s.receipts - s.cod_courier_amount; end if;
    _wk := case when s.status = 'Delivered' then 'customer_receipt' else 'order_receipt' end;
  elsif _kind = 'cod_settlement' then
    if _amount > s.cod_held then raise exception 'Settlement (%) is more than the COD still held by the courier (%)', _amount, s.cod_held; end if;
    _wk := 'cod_settlement';
  elsif _kind = 'refund' then
    perform public.require_admin();
    if _amount > s.received_total then raise exception 'Refund (%) is more than the money received for this order (%)', _amount, s.received_total; end if;
    _wk := 'refund';
  else raise exception 'Unknown payment type'; end if;
  insert into public.order_payments (id, txn_no, order_id, kind, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('OPY'), _order, _kind, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, case when _kind = 'refund' then 'out' else 'in' end, _amount, _wk, _date, coalesce(_note, s.order_no), 'order_payment', _id);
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
  s record; _cod numeric; _settled numeric := 0; _receipts numeric := 0; _paywallet uuid; _payamt numeric;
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
    _avg := case when q > 0 then v / q else 0 end;
    if _status in ('Confirmed','Delivered') then
      if q < _qty then raise exception 'Not enough stock for "%": available %, needed %', (select name from public.stock_items where id = (it->>'item_id')::uuid), q, _qty; end if;
      perform public.sm_post((it->>'item_id')::uuid, 'sale', -_qty, -round(_qty * _avg, 4), (select order_date from public.orders where id = _id), 'order', _id);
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
  _receipts := s.receipts; _settled := s.settlements;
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
create or replace function public.archive_record(_table text, _id uuid, _archive boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare ok boolean := false; r record;
begin
  perform public.require_admin();
  if _table not in ('orders','expenses','stock_entries','assets','customers','suppliers','stock_items') then raise exception 'This record type cannot be archived'; end if;
  if _archive then
    if _table = 'orders' then
      select * into r from public.order_summary where id = _id;
      ok := found and ((r.status in ('Cancelled','Returned')) or (r.status = 'Delivered' and r.receivable <= 0 and r.cod_held <= 0));
      if not ok then raise exception 'Only cancelled or returned orders, or delivered orders with nothing owed or held can be archived'; end if;
      if r.order_date > current_date - 30 then raise exception 'Records can be archived after 30 days'; end if;
    end if;
    execute format('update public.%I set archived_at = now() where id = $1 and archived_at is null', _table) using _id;
  else
    execute format('update public.%I set archived_at = null where id = $1', _table) using _id;
  end if;
end $$;

-- ---------- stock: one entry with several sizes / items ----------
-- _lines: [{item_id} or {name, sku, category, low_stock_level}, qty, and unit_cost or total_cost]
-- The amount paid now covers the lines from the first one on; whatever is left becomes payable to the same supplier.
create or replace function public.post_stock_batch(_module text, _type text, _lines jsonb, _date date, _note text,
  _supplier uuid default null, _supplier_name text default null, _wallet uuid default null, _paid numeric default null)
returns int language plpgsql security definer set search_path = public as $$
declare l jsonb; _item uuid; _qty numeric; _unit numeric; _tot numeric; _left numeric; _pay numeric; _name text; n int := 0;
begin
  perform public.require_member();
  if _module not in ('product','accessory','dtf') then raise exception 'Unknown stock type'; end if;
  if _type not in ('old','new') then raise exception 'Entry must be OLD (existing) or NEW (purchase)'; end if;
  if jsonb_array_length(coalesce(_lines,'[]'::jsonb)) = 0 then raise exception 'Add at least one item'; end if;
  if _paid < 0 then raise exception 'Amount paid cannot be negative'; end if;
  _left := _paid;
  for l in select * from jsonb_array_elements(_lines) loop
    _item := nullif(l->>'item_id','')::uuid; _name := trim(coalesce(l->>'name','')); _qty := (l->>'qty')::numeric;
    if _qty is null or _qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
    _tot := (l->>'total_cost')::numeric;
    _unit := case when _tot is not null then _tot / _qty else (l->>'unit_cost')::numeric end;
    if _unit is null or _unit < 0 then raise exception 'Enter the cost per unit or the total cost'; end if;
    _tot := round(_qty * _unit, 2);
    if _item is null then
      if _name = '' then raise exception 'Item name is required'; end if;
      if exists (select 1 from public.stock_items where module = _module and voided_at is null and (lower(trim(name)) = lower(_name)
          or (nullif(trim(l->>'sku'),'') is not null and lower(trim(sku)) = lower(trim(l->>'sku'))))) then
        raise exception '"%" or its SKU already exists. Choose it from the list instead', _name; end if;
      insert into public.stock_items (module, sku, name, category, unit, selling_price, low_stock_level)
      values (_module, nullif(trim(l->>'sku'),''), _name, nullif(trim(l->>'category'),''), 'pcs', 0, (l->>'low_stock_level')::numeric) returning id into _item;
    elsif not exists (select 1 from public.stock_items where id = _item and module = _module and voided_at is null) then
      raise exception 'Item not found'; end if;
    _pay := case when _type = 'old' then null when _left is null then _tot else least(_left, _tot) end;
    perform public.post_stock_entry(_item, _type, _qty, _unit, _date, _note, _supplier, _supplier_name, _wallet, _pay);
    if _left is not null then _left := _left - coalesce(_pay, 0); end if;
    n := n + 1;
  end loop;
  if _type = 'new' and coalesce(_left,0) > 0 then raise exception 'Amount paid is more than the total cost'; end if;
  return n;
end $$;

-- ---------- assets: Active / Inactive ----------
create or replace function public.set_asset_active(_id uuid, _active boolean, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.assets set is_active = _active, inactive_on = case when _active then null else current_date end,
    inactive_reason = case when _active then null else nullif(trim(coalesce(_reason,'')),'') end
  where id = _id and voided_at is null;
  if not found then raise exception 'Asset not found or already void'; end if;
end $$;
-- editing an asset must not switch it back on
create or replace function public.edit_asset(_id uuid, _name text, _category text, _type text, _value numeric, _date date, _note text,
  _supplier uuid default null, _supplier_name text default null, _wallet uuid default null, _paid numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare o record; _new uuid;
begin
  select * into o from public.assets where id = _id;
  perform public.void_asset(_id, 'Edited');
  _new := public.post_asset(_name, _category, _type, _value, _date, _note, _supplier, _supplier_name, _wallet, _paid);
  update public.assets set is_active = o.is_active, inactive_on = o.inactive_on, inactive_reason = o.inactive_reason where id = _new and not o.is_active;
  return _new;
end $$;

create or replace function public.business_valuation() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare cash numeric; pv numeric; av numeric; dv numeric; fa numeric; rec numeric; cod numeric; pay_o numeric; pay_l numeric; comm numeric;
        ta numeric; tl numeric;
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
  ta := cash + pv + av + dv + fa + rec + cod; tl := pay_o + pay_l + comm;
  return jsonb_build_object('settled_cash',cash,'product_inventory',pv,'accessory_inventory',av,'dtf_inventory',dv,'fixed_assets',fa,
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
      'sales_this_year', (select coalesce(sum(total_cod),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'delivered_orders', (select count(*) from public.orders where voided_at is null and status = 'Delivered'),
      'pending_orders', (select count(*) from public.orders where voided_at is null and status in ('Draft','Confirmed')),
      'returned_orders', (select count(*) from public.orders where voided_at is null and status = 'Returned')),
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
    'heat_press', jsonb_build_object('total', (select coalesce(sum(heat_press_amount),0) from public.orders where voided_at is null and status in ('Confirmed','Delivered')),
      'orders', (select count(*) from public.orders where voided_at is null and status in ('Confirmed','Delivered') and heat_press_amount > 0)),
    'valuation', v) into r;
  return r;
end $$;

-- ---------- receivables: Old (owed from before, no cash) or New (money lent now, leaves a wallet) ----------
create or replace function public.add_receivable(_type text, _name text, _reason text, _amount numeric, _date date, _wallet uuid default null, _phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); _n text := trim(coalesce(_name,''));
begin
  perform public.require_admin();
  if _type not in ('old','new') then raise exception 'Choose OLD or NEW'; end if;
  if _n = '' then raise exception 'Name the person who owes the money'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _type = 'new' and _wallet is null then raise exception 'Choose the wallet the money was given from'; end if;
  insert into public.opening_receivables (id, txn_no, customer_name, phone, amount, note, entry_type, wallet_id, rec_date)
  values (_id, public.next_txn_id('REC'), _n, nullif(trim(coalesce(_phone,'')),''), _amount, nullif(trim(coalesce(_reason,'')),''), _type,
    case when _type = 'new' then _wallet end, coalesce(_date, current_date));
  if _type = 'new' then
    perform public.wt_post(_wallet, 'out', _amount, 'loan_given', _date, coalesce(nullif(trim(coalesce(_reason,'')),''), 'Money given') || ': ' || _n, 'receivable', _id);
  end if;
  return _id;
end $$;
create or replace function public.receive_payment(_source text, _ref uuid, _wallet uuid, _amount numeric, _date date, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); r record;
begin
  perform public.require_member();
  if _source = 'order' then return public.record_order_payment(_ref, 'receipt', _wallet, _amount, _date, _note); end if;
  select * into r from public.receivables_all where source = 'opening' and ref_id = _ref;
  if not found then raise exception 'Receivable not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _amount > r.remaining then raise exception 'Payment (%) is more than the amount still owed (%)', _amount, r.remaining; end if;
  insert into public.receivable_payments (id, txn_no, opening_receivable_id, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('RPY'), _ref, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, 'in', _amount, case when r.entry_type = 'new' then 'loan_returned' else 'customer_receipt' end, _date, coalesce(_note, 'Receipt from ' || r.customer_name), 'receivable_payment', _id);
  return _id;
end $$;
create or replace function public.delete_opening_receivable(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p record; why text := coalesce(nullif(trim(coalesce(_reason,'')),''), 'Receivable deleted');
begin
  perform public.require_admin();
  if not exists (select 1 from public.opening_receivables where id = _id and voided_at is null) then raise exception 'Receivable not found or already deleted'; end if;
  for p in select * from public.receivable_payments where opening_receivable_id = _id and voided_at is null loop
    perform public.wt_reverse_ref('receivable_payment', p.id, why);
    update public.receivable_payments set voided_at = now() where id = p.id;
  end loop;
  perform public.wt_reverse_ref('receivable', _id, why);  -- money given out returns to its wallet
  update public.opening_receivables set voided_at = now() where id = _id;
end $$;
create or replace function public.delete_wallet_txn(_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t record; why text := coalesce(nullif(trim(coalesce(_reason,'')),''), 'Deleted');
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'A reason is required'; end if;
  select * into t from public.wallet_txns where id = _id;
  if not found then raise exception 'Wallet entry not found'; end if;
  case t.ref_type
    when 'order_payment' then perform public.void_order_payment(t.ref_id, why);
    when 'expense' then perform public.void_expense(t.ref_id, why);
    when 'transfer' then perform public.void_transfer(t.ref_id, why);
    when 'investment' then perform public.void_investment(t.ref_id, why);
    when 'commission_payment' then perform public.void_commission_payment(t.ref_id, why);
    when 'payable_payment' then perform public.void_payable_payment(t.ref_id, why);
    when 'loan' then perform public.void_payable(t.ref_id, why);
    when 'receivable_payment' then perform public.void_receivable_payment(t.ref_id, why);
    when 'receivable' then perform public.delete_opening_receivable(t.ref_id, why);
    when 'stock_entry' then perform public.void_stock_entry(t.ref_id, why);
    when 'asset' then perform public.void_asset(t.ref_id, why);
    else perform public.reverse_wallet_row(_id, why);
  end case;
end $$;

-- ---------- shareholders: name, ownership % and investment in one step ----------
create or replace function public.add_shareholder(_name text, _pct numeric, _type text default 'old', _amount numeric default 0, _date date default null, _wallet uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  perform public.require_admin();
  if length(trim(coalesce(_name,''))) = 0 then raise exception 'Shareholder name is required'; end if;
  if exists (select 1 from public.shareholders where lower(trim(name)) = lower(trim(_name))) then raise exception 'This shareholder already exists'; end if;
  if _type not in ('old','new') then raise exception 'Choose OLD or NEW'; end if;
  insert into public.shareholders (name, ownership_pct) values (trim(_name), _pct) returning id into _id;
  if coalesce(_amount,0) > 0 then
    perform public.post_investment(_id, case _type when 'old' then 'opening' else 'new' end, _amount, _date, _wallet, null);
  end if;
  return _id;
end $$;

-- ---------- fix: Excel import looked for a column that does not exist when an order or payment names a commission person ----------
do $$
declare f regprocedure := to_regprocedure('public.import_opening(jsonb,text,boolean)'); d text;
begin
  d := pg_get_functiondef(f);
  if d like '%and active;%' then execute replace(d, 'and active;', 'and is_active;'); end if;
end $$;

-- ---------- privileges ----------
revoke execute on function public.return_order(uuid,boolean,text), public.post_stock_batch(text,text,jsonb,date,text,uuid,text,uuid,numeric),
  public.set_asset_active(uuid,boolean,text), public.add_receivable(text,text,text,numeric,date,uuid,text),
  public.add_shareholder(text,numeric,text,numeric,date,uuid) from public, anon;
grant execute on function public.return_order(uuid,boolean,text), public.post_stock_batch(text,text,jsonb,date,text,uuid,text,uuid,numeric),
  public.set_asset_active(uuid,boolean,text), public.add_receivable(text,text,text,numeric,date,uuid,text),
  public.add_shareholder(text,numeric,text,numeric,date,uuid) to authenticated, service_role;

commit;

notify pgrst, 'reload schema';
