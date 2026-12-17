-- Edgy Outfit V3 / part 3: commission, orders, receivables, expenses, transfers.

-- stock reversal: sale reversals are returns, so "used" quantities stay correct
create or replace function public.sm_reverse_ref(_ref_type text, _ref_id uuid, _reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare m record; n int := 0; q numeric; v numeric;
begin
  for m in select * from public.stock_moves x where x.ref_type = _ref_type and x.ref_id = _ref_id and x.reverses is null
     and x.move_type not in ('reversal','return') and not exists (select 1 from public.stock_moves r where r.reverses = x.id) loop
    select q_on_hand, q_value into q, v from public.stock_qty_value(m.item_id);
    if q - m.qty < 0 then
      raise exception 'Cannot reverse: "%" stock was already used (on hand %, would become %)', (select name from public.stock_items where id = m.item_id), q, q - m.qty;
    end if;
    insert into public.stock_moves (item_id, move_type, qty, value, move_date, ref_type, ref_id, note, reverses)
    values (m.item_id, case when m.move_type = 'sale' then 'return' else 'reversal' end, -m.qty, -m.value, current_date, m.ref_type, m.ref_id, coalesce(_reason,'Reversal'), m.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.sm_reverse_ref(text,uuid,text) from public, anon, authenticated;

drop view public.stock_item_summary;
create view public.stock_item_summary with (security_invoker = true) as
select i.*, coalesce(m.qty,0) as qty_on_hand, coalesce(m.value,0) as stock_value,
  case when coalesce(m.qty,0) > 0 then round(m.value / m.qty, 4) else 0 end as avg_cost,
  coalesce(e.old_qty,0) as qty_old_added, coalesce(e.new_qty,0) as qty_new_added,
  coalesce(-m.used_qty,0) as qty_used,
  (coalesce(m.qty,0) <= coalesce(i.low_stock_level, (select low_stock_default from public.business_settings where id = 1))) as is_low
from public.stock_items i
left join lateral (select sum(qty) as qty, sum(value) as value,
    sum(qty) filter (where move_type in ('sale','return')) as used_qty
  from public.stock_moves s where s.item_id = i.id) m on true
left join lateral (select sum(qty) filter (where entry_type = 'old') as old_qty, sum(qty) filter (where entry_type = 'new') as new_qty
  from public.stock_entries se where se.item_id = i.id and se.voided_at is null) e on true;

-- ---------- commission ----------
create table public.commission_people (
  id uuid primary key default gen_random_uuid(),
  code text unique, name text not null,
  pct numeric not null check (pct >= 0 and pct <= 100),
  is_active boolean not null default true, note text,
  created_at timestamptz not null default now());
create or replace function public.commission_code() returns trigger language plpgsql security definer set search_path = public as $$
begin if new.code is null or new.code = '' then new.code := public.next_txn_id('COM'); end if; return new; end $$;
create trigger commission_code_trg before insert on public.commission_people for each row execute function public.commission_code();

-- ---------- orders ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  order_date date not null default current_date,
  customer_id uuid references public.customers(id),
  customer_name text not null, phone text, address text,
  status text not null default 'Draft' check (status in ('Draft','Confirmed','Delivered','Cancelled')),
  delivery_charge numeric not null default 0 check (delivery_charge >= 0),
  courier_cost numeric not null default 0 check (courier_cost >= 0),
  design_cost numeric not null default 0 check (design_cost >= 0),
  printing_cost numeric not null default 0 check (printing_cost >= 0),
  heat_press_amount numeric not null default 0 check (heat_press_amount >= 0),
  commission_person_id uuid references public.commission_people(id),
  commission_pct numeric,                         -- percentage snapshot used for this order
  collection_mode text not null default 'direct' check (collection_mode in ('direct','courier')),
  cod_courier_amount numeric not null default 0 check (cod_courier_amount >= 0), -- amount the courier collected (held + settled)
  restocked boolean, cancel_reason text,
  note text, archived_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index orders_date_idx on public.orders (order_date);
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  item_id uuid not null references public.stock_items(id),
  qty numeric not null check (qty > 0), unit_price numeric not null default 0 check (unit_price >= 0),
  unit_cost numeric not null default 0);
create table public.order_other_costs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  label text not null, amount numeric not null check (amount >= 0));
create table public.order_payments (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  order_id uuid not null references public.orders(id),
  kind text not null check (kind in ('receipt','cod_settlement','refund')),
  wallet_id uuid not null references public.wallets(id),
  amount numeric not null check (amount > 0), pay_date date not null default current_date, note text,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now());
create index order_payments_order_idx on public.order_payments (order_id);

create table public.commission_entries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  person_id uuid not null references public.commission_people(id),
  gross_profit numeric not null, pct numeric not null, amount numeric not null,
  voided_at timestamptz, created_at timestamptz not null default now());
create unique index commission_one_live_entry on public.commission_entries (order_id) where voided_at is null;
create table public.commission_payments (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  person_id uuid not null references public.commission_people(id),
  wallet_id uuid not null references public.wallets(id),
  amount numeric not null check (amount > 0), pay_date date not null default current_date, note text,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now());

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
  from public.orders o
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
from public.commission_people p
left join lateral (select sum(amount) as earned from public.commission_entries x where x.person_id = p.id and x.voided_at is null) e on true
left join lateral (select sum(amount) as paid from public.commission_payments x where x.person_id = p.id and x.voided_at is null) c on true;

create or replace function public.pay_commission(_person uuid, _wallet uuid, _amount numeric, _date date, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); s record;
begin
  perform public.require_admin();
  select * into s from public.commission_summary where id = _person;
  if not found then raise exception 'Commission person not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if round(_amount,2) > round(s.remaining,2) then raise exception 'Payment (%) is more than the outstanding commission (%)', _amount, s.remaining; end if;
  insert into public.commission_payments (id, txn_no, person_id, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('CPY'), _person, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, 'out', _amount, 'commission_payment', _date, coalesce(_note,'Commission paid to ' || s.name), 'commission_payment', _id);
  return _id;
end $$;
create or replace function public.void_commission_payment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.commission_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('commission_payment', _id, _reason);
  update public.commission_payments set voided_at = now() where id = _id;
end $$;

-- ---------- save_order: the one place an order is validated and posted ----------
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
      from public.orders where id = _id for update;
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

create or replace function public.record_order_payment(_order uuid, _kind text, _wallet uuid, _amount numeric, _date date, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s record; _id uuid := gen_random_uuid(); _wk text;
begin
  perform public.require_member();
  select * into s from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _kind = 'receipt' then
    if s.status = 'Cancelled' then raise exception 'This order is cancelled'; end if;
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

create or replace function public.void_order_payment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.order_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('order_payment', _id, _reason);
  update public.order_payments set voided_at = now() where id = _id;
end $$;

create or replace function public.cancel_order(_order uuid, _restock boolean, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o record;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
  select * into o from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if o.status = 'Cancelled' then raise exception 'Order is already cancelled'; end if;
  if o.settlements > 0 then raise exception 'Void the COD settlements of this order first'; end if;
  if _restock then perform public.sm_reverse_ref('order', _order, coalesce(_reason,'Order cancelled, goods returned')); end if;
  update public.commission_entries set voided_at = now() where order_id = _order and voided_at is null;
  update public.orders set status = 'Cancelled', restocked = _restock, cancel_reason = _reason, cod_courier_amount = 0 where id = _order;
end $$;

-- ---------- receivables (customers) and opening receivables ----------
create table public.opening_receivables (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  customer_id uuid references public.customers(id),
  customer_name text not null, phone text, amount numeric not null check (amount > 0),
  due_date date, note text, voided_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());
create table public.receivable_payments (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  opening_receivable_id uuid not null references public.opening_receivables(id),
  wallet_id uuid not null references public.wallets(id),
  amount numeric not null check (amount > 0), pay_date date not null default current_date, note text,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now());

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

create or replace function public.add_opening_receivable(_customer uuid, _name text, _phone text, _amount numeric, _due date, _note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); _n text := trim(coalesce(_name,''));
begin
  perform public.require_admin();
  if _customer is not null then select name, coalesce(nullif(_phone,''), phone) into _n, _phone from public.customers where id = _customer; end if;
  if _n = '' then raise exception 'Customer name is required'; end if;
  insert into public.opening_receivables (id, txn_no, customer_id, customer_name, phone, amount, due_date, note)
  values (_id, public.next_txn_id('REC'), _customer, _n, nullif(_phone,''), _amount, _due, _note);
  return _id;
end $$;

-- One entry point for "customer pays": order receivable or opening receivable.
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
  perform public.wt_post(_wallet, 'in', _amount, 'customer_receipt', _date, coalesce(_note, 'Receipt from ' || r.customer_name), 'receivable_payment', _id);
  return _id;
end $$;
create or replace function public.void_receivable_payment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.receivable_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('receivable_payment', _id, _reason);
  update public.receivable_payments set voided_at = now() where id = _id;
end $$;

-- ---------- expenses ----------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  expense_date date not null default current_date,
  category_id uuid references public.expense_categories(id), category text not null,
  amount numeric not null check (amount > 0),
  paid boolean not null default true, wallet_id uuid references public.wallets(id),
  payee text, note text, attachment_path text,
  voided_at timestamptz, archived_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());

create or replace function public.post_expense(_date date, _category uuid, _amount numeric, _paid boolean, _wallet uuid, _note text,
  _attachment text default null, _payee text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); _cat text;
begin
  perform public.require_member();
  select name into _cat from public.expense_categories where id = _category;
  if _cat is null then raise exception 'Choose an expense category'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  insert into public.expenses (id, txn_no, expense_date, category_id, category, amount, paid, wallet_id, payee, note, attachment_path)
  values (_id, public.next_txn_id('EXP'), coalesce(_date,current_date), _category, _cat, _amount, coalesce(_paid,true), case when coalesce(_paid,true) then _wallet end, _payee, _note, _attachment);
  if coalesce(_paid,true) then
    perform public.wt_post(_wallet, 'out', _amount, 'expense', _date, coalesce(_note, _cat), 'expense', _id);
  else
    perform public.pb_create('expense', null, coalesce(nullif(trim(coalesce(_payee,'')),''), _cat), _amount, _date, 'Unpaid expense: ' || _cat, 'expense', _id);
  end if;
  return _id;
end $$;
create or replace function public.void_expense(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.expenses where id = _id and voided_at is null) then raise exception 'Expense not found or already void'; end if;
  perform public.pb_void_ref('expense', _id);
  perform public.wt_reverse_ref('expense', _id, _reason);
  update public.expenses set voided_at = now() where id = _id;
end $$;
create or replace function public.edit_expense(_id uuid, _date date, _category uuid, _amount numeric, _paid boolean, _wallet uuid, _note text,
  _attachment text default null, _payee text default null)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.void_expense(_id, 'Edited');
  return public.post_expense(_date, _category, _amount, _paid, _wallet, _note, _attachment, _payee);
end $$;

-- ---------- wallet transfers ----------
create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  from_wallet_id uuid not null references public.wallets(id), to_wallet_id uuid not null references public.wallets(id),
  amount numeric not null check (amount > 0), transfer_date date not null default current_date, note text,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  check (from_wallet_id <> to_wallet_id));
create or replace function public.post_transfer(_from uuid, _to uuid, _amount numeric, _date date, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid();
begin
  perform public.require_member();
  if _from = _to then raise exception 'Choose two different wallets'; end if;
  insert into public.transfers (id, txn_no, from_wallet_id, to_wallet_id, amount, transfer_date, note)
  values (_id, public.next_txn_id('TRF'), _from, _to, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_from, 'out', _amount, 'transfer_out', _date, _note, 'transfer', _id);
  perform public.wt_post(_to, 'in', _amount, 'transfer_in', _date, _note, 'transfer', _id);
  return _id;
end $$;
create or replace function public.void_transfer(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.transfers where id = _id and voided_at is null) then raise exception 'Transfer not found or already void'; end if;
  perform public.wt_reverse_ref('transfer', _id, _reason);
  update public.transfers set voided_at = now() where id = _id;
end $$;
