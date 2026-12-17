-- Edgy Outfit V3 / part 6: Delete with reversal for every record.
-- Rule (PDF section 10): a posted record is never simply removed. Its stock, wallet, receivable,
-- payable and commission effects are reversed by new rows, the record is marked voided, and every
-- change is written to the activity log by the existing triggers. Draft records are removed directly.
-- Opening records (the four shareholders' opening investments) are protected.
-- Run after 01..05. Applied to the V3 project before the tests in tests/delete-reversal.sql.

-- ---------- soft-delete columns ----------
alter table public.orders add column if not exists voided_at timestamptz;
alter table public.stock_items add column if not exists voided_at timestamptz;
alter table public.customers add column if not exists voided_at timestamptz;
alter table public.suppliers add column if not exists voided_at timestamptz;
alter table public.commission_people add column if not exists voided_at timestamptz;

-- names and phones may be reused once a record is deleted
drop index if exists public.stock_items_name_uidx;
drop index if exists public.stock_items_sku_uidx;
create unique index stock_items_name_uidx on public.stock_items (module, lower(trim(name))) where voided_at is null;
create unique index stock_items_sku_uidx on public.stock_items (module, lower(trim(sku))) where sku is not null and trim(sku) <> '' and voided_at is null;
drop index if exists public.customers_phone_uidx;
create unique index customers_phone_uidx on public.customers (phone) where phone is not null and phone <> '' and voided_at is null;
alter table public.suppliers drop constraint if exists suppliers_name_key;
create unique index suppliers_name_uidx on public.suppliers (lower(trim(name))) where voided_at is null;

-- ---------- views: deleted records leave working totals, but posted reversals keep totals correct ----------
drop view if exists public.receivables_all cascade;
drop view if exists public.order_summary cascade;
drop view if exists public.stock_item_summary cascade;
drop view if exists public.commission_summary cascade;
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
       when q.receipts + q.settlements - q.refunds > 0 then 'Part-paid' else 'Unpaid' end as payment_status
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
) q;

create or replace view public.commission_summary with (security_invoker = true) as
select p.id, p.code, p.name, p.pct, p.is_active,
  coalesce(e.earned,0) as earned, coalesce(c.paid,0) as paid, coalesce(e.earned,0) - coalesce(c.paid,0) as remaining
from (select * from public.commission_people where voided_at is null) p
left join lateral (select sum(amount) as earned from public.commission_entries x where x.person_id = p.id and x.voided_at is null) e on true
left join lateral (select sum(amount) as paid from public.commission_payments x where x.person_id = p.id and x.voided_at is null) c on true;

create view public.stock_item_summary with (security_invoker = true) as
select i.*, coalesce(m.qty,0) as qty_on_hand, coalesce(m.value,0) as stock_value,
  case when coalesce(m.qty,0) > 0 then round(m.value / m.qty, 4) else 0 end as avg_cost,
  coalesce(e.old_qty,0) as qty_old_added, coalesce(e.new_qty,0) as qty_new_added,
  coalesce(-m.used_qty,0) as qty_used,
  (coalesce(m.qty,0) <= coalesce(i.low_stock_level, (select low_stock_default from public.business_settings where id = 1))) as is_low
from (select * from public.stock_items where voided_at is null) i
left join lateral (select sum(qty) as qty, sum(value) as value,
    sum(qty) filter (where move_type in ('sale','return')) as used_qty
  from public.stock_moves s where s.item_id = i.id) m on true
left join lateral (select sum(qty) filter (where entry_type = 'old') as old_qty, sum(qty) filter (where entry_type = 'new') as new_qty
  from public.stock_entries se where se.item_id = i.id and se.voided_at is null) e on true;

create or replace view public.receivables_all with (security_invoker = true) as
select 'order'::text as source, o.id as ref_id, o.customer_id, o.customer_name, o.phone, o.order_no as reference, o.order_date as entry_date,
  o.total_cod - o.cod_courier_amount as total_due, o.receipts as received, o.receivable as remaining,
  case when o.receivable <= 0 then 'Paid' when o.receipts > 0 then 'Part-paid' else 'Unpaid' end as status, null::date as due_date, o.note
from public.order_summary o where o.status = 'Delivered' and o.total_cod - o.cod_courier_amount > 0
union all
select 'opening', r.id, r.customer_id, r.customer_name, r.phone, r.txn_no, (r.created_at)::date, r.amount, coalesce(p.paid,0), r.amount - coalesce(p.paid,0),
  case when r.amount - coalesce(p.paid,0) <= 0 then 'Paid' when coalesce(p.paid,0) > 0 then 'Part-paid' else 'Unpaid' end, r.due_date, r.note
from public.opening_receivables r
left join lateral (select sum(amount) as paid from public.receivable_payments x where x.opening_receivable_id = r.id and x.voided_at is null) p on true
where r.voided_at is null;


-- save_order must not edit a deleted order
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
  if _status not in ('Draft','Confirmed','Delivered') then raise exception 'Use Cancel order to cancel; status must be Draft, Confirmed or Delivered'; end if;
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
    if old_status = 'Cancelled' then raise exception 'A cancelled order cannot be edited'; end if;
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


-- ---------- helpers ----------
create or replace function public.reverse_wallet_row(_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select * into t from public.wallet_txns where id = _id;
  if not found then raise exception 'Wallet entry not found'; end if;
  if t.kind = 'reversal' or exists (select 1 from public.wallet_txns r where r.reverses = _id) then
    raise exception 'This wallet entry is already reversed';
  end if;
  insert into public.wallet_txns (txn_no, wallet_id, direction, amount, kind, txn_date, note, ref_type, ref_id, reverses)
  values (public.next_txn_id('WT'), t.wallet_id, case t.direction when 'in' then 'out' else 'in' end, t.amount, 'reversal',
          current_date, _reason, t.ref_type, t.ref_id, _id);
end $$;
revoke execute on function public.reverse_wallet_row(uuid, text) from public, anon, authenticated;

-- ---------- protected opening investments ----------
create or replace function public.void_investment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.investments where id = _id and entry_type = 'opening') then
    raise exception 'Opening investments are protected. Use Correct opening investment instead.';
  end if;
  if not exists (select 1 from public.investments where id = _id and voided_at is null) then raise exception 'Investment not found or already void'; end if;
  perform public.wt_reverse_ref('investment', _id, _reason);
  update public.investments set voided_at = now() where id = _id;
end $$;

-- Authorised correction of an opening capital entry: no cash moves; old row voided, corrected row added, reason kept.
create or replace function public.correct_opening_investment(_id uuid, _amount numeric, _reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o record; _new uuid := gen_random_uuid();
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'A reason is required'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  select * into o from public.investments where id = _id and entry_type = 'opening' and voided_at is null;
  if not found then raise exception 'Opening investment not found'; end if;
  update public.investments set voided_at = now(), note = coalesce(note,'') || ' | Corrected: ' || _reason where id = _id;
  insert into public.investments (id, txn_no, shareholder_id, entry_type, amount, inv_date, note)
  values (_new, public.next_txn_id('INV'), o.shareholder_id, 'opening', _amount, o.inv_date, 'Correction of ' || o.txn_no || ': ' || _reason);
  return _new;
end $$;

-- ---------- delete an order ----------
-- Reverses: customer payments (wallets), stock used (restock if confirmed), commission earned, receivable and COD held (by voiding the order).
create or replace function public.delete_order(_id uuid, _restock boolean default true, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o record; p record; why text := coalesce(nullif(trim(coalesce(_reason,'')),''), 'Order deleted');
begin
  perform public.require_member();
  select * into o from public.orders where id = _id and voided_at is null for update;
  if not found then raise exception 'Order not found or already deleted'; end if;
  if o.status <> 'Draft' then perform public.require_admin(); end if;
  for p in select * from public.order_payments where order_id = _id and voided_at is null loop
    perform public.wt_reverse_ref('order_payment', p.id, why);
    update public.order_payments set voided_at = now() where id = p.id;
  end loop;
  if o.status in ('Confirmed','Delivered') then
    if _restock then perform public.sm_reverse_ref('order', _id, why || ': goods returned to stock'); end if;
    update public.commission_entries set voided_at = now() where order_id = _id and voided_at is null;
  end if;
  update public.orders set voided_at = now(), cod_courier_amount = 0 where id = _id;
end $$;

-- ---------- delete a stock item (product, accessory or DTF) ----------
create or replace function public.delete_stock_item(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare e record; m record; why text := coalesce(nullif(trim(coalesce(_reason,'')),''), 'Item deleted');
begin
  perform public.require_admin();
  if not exists (select 1 from public.stock_items where id = _id and voided_at is null) then raise exception 'Item not found or already deleted'; end if;
  if exists (select 1 from public.order_items oi join public.orders o on o.id = oi.order_id where oi.item_id = _id and o.voided_at is null) then
    raise exception 'This item is used on orders. Delete those orders first.';
  end if;
  for e in select id from public.stock_entries where item_id = _id and voided_at is null loop
    perform public.void_stock_entry(e.id, why);   -- reverses stock, wallet payment and payable of each entry
  end loop;
  for m in select * from public.stock_moves x where x.item_id = _id and x.reverses is null and x.move_type <> 'reversal'
      and not exists (select 1 from public.stock_moves r where r.reverses = x.id) loop
    insert into public.stock_moves (item_id, move_type, qty, value, move_date, ref_type, ref_id, note, reverses)
    values (_id, 'reversal', -m.qty, -m.value, current_date, 'item_delete', _id, why, m.id);
  end loop;
  update public.stock_items set voided_at = now(), is_active = false where id = _id;
end $$;

-- ---------- delete an opening receivable (customer owes from before the system) ----------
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
  update public.opening_receivables set voided_at = now() where id = _id;
end $$;

-- ---------- delete masters (refused while anything live still uses them) ----------
create or replace function public.delete_customer(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.orders where customer_id = _id and voided_at is null) then raise exception 'This customer has orders. Delete those orders first.'; end if;
  if exists (select 1 from public.opening_receivables where customer_id = _id and voided_at is null) then raise exception 'This customer has receivables. Delete those first.'; end if;
  update public.customers set voided_at = now() where id = _id and voided_at is null;
  if not found then raise exception 'Customer not found or already deleted'; end if;
end $$;

create or replace function public.delete_supplier(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.payables where supplier_id = _id and voided_at is null) then raise exception 'This supplier has payables. Void or repay them first.'; end if;
  if exists (select 1 from public.stock_entries where supplier_id = _id and voided_at is null) or exists (select 1 from public.assets where supplier_id = _id and voided_at is null) then
    raise exception 'This supplier has purchases. Delete those first.'; end if;
  update public.suppliers set voided_at = now() where id = _id and voided_at is null;
  if not found then raise exception 'Supplier not found or already deleted'; end if;
end $$;

create or replace function public.delete_commission_person(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.commission_entries e where e.person_id = _id and e.voided_at is null) or exists (select 1 from public.commission_payments p where p.person_id = _id and p.voided_at is null) then
    raise exception 'This person has commission earned or paid. Those records must stay; deactivate the person instead.'; end if;
  if exists (select 1 from public.orders where commission_person_id = _id and voided_at is null) then raise exception 'Orders use this person. Delete or change those orders first.'; end if;
  update public.commission_people set voided_at = now(), is_active = false where id = _id and voided_at is null;
  if not found then raise exception 'Person not found or already deleted'; end if;
end $$;

create or replace function public.delete_wallet(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.wallet_txns where wallet_id = _id) then raise exception 'This wallet has transactions, so it cannot be deleted. Deactivate it instead.'; end if;
  begin
    delete from public.wallets where id = _id;
  exception when foreign_key_violation then
    raise exception 'This wallet is used by records. Deactivate it instead.';
  end;
end $$;

create or replace function public.delete_expense_category(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.expenses where category_id = _id and voided_at is null) then raise exception 'Expenses use this category. Deactivate it instead.'; end if;
  delete from public.expense_categories where id = _id;
end $$;

-- ---------- one Delete for any wallet history row: deletes the record that owns it ----------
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
    when 'stock_entry' then perform public.void_stock_entry(t.ref_id, why);
    when 'asset' then perform public.void_asset(t.ref_id, why);
    else perform public.reverse_wallet_row(_id, why);
  end case;
end $$;

-- ---------- audit: stock and order lines are logged too ----------
do $$
declare t text;
begin
  foreach t in array array['stock_moves','order_items','order_other_costs','import_logs'] loop
    execute format('drop trigger if exists activity_log_trg on public.%I', t);
    execute format('create trigger activity_log_trg after insert or update or delete on public.%I for each row execute function public.log_activity()', t);
  end loop;
end $$;

-- ---------- privileges: the browser may call these; the checks inside decide who may act ----------
revoke execute on function public.delete_order(uuid,boolean,text), public.delete_stock_item(uuid,text), public.correct_opening_investment(uuid,numeric,text),
  public.delete_opening_receivable(uuid,text), public.delete_customer(uuid), public.delete_supplier(uuid), public.delete_commission_person(uuid),
  public.delete_wallet(uuid), public.delete_expense_category(uuid), public.delete_wallet_txn(uuid,text), public.void_investment(uuid,text) from public, anon;
grant execute on function public.delete_order(uuid,boolean,text), public.delete_stock_item(uuid,text), public.correct_opening_investment(uuid,numeric,text),
  public.delete_opening_receivable(uuid,text), public.delete_customer(uuid), public.delete_supplier(uuid), public.delete_commission_person(uuid),
  public.delete_wallet(uuid), public.delete_expense_category(uuid), public.delete_wallet_txn(uuid,text), public.void_investment(uuid,text) to authenticated, service_role;
