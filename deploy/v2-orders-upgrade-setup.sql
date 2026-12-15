-- Edgy Outfit V2: Orders upgrade (multi-product orders, partial and multiple payments, packaging from Supplies).
-- Run once in the Supabase SQL editor, after deploy/v2-ledger-setup.sql, deploy/v2-expense-ledger-setup.sql,
-- deploy/v2-purchases-ledger-setup.sql and deploy/v2-orders-ledger-setup.sql. Safe to re-run.
--
-- The old `orders` table (one line per order) stays as read-only history and is no longer posted by its trigger.
-- New orders live in sales_orders, sales_order_items, sales_order_payments and sales_order_packaging.
--
-- Accounting rules enforced here:
--   * Only a Delivered order posts sales, COGS, packaging and direct costs. Pending/Confirmed/Processing/Shipped post nothing.
--   * Payments are posted when they are recorded: before delivery they are customer advance (2300); after delivery they
--     reduce Accounts Receivable (1100), and any excess becomes customer advance.
--   * At delivery the sale applies advances already held and books the rest to receivable.
--   * COGS uses the weighted average cost of stock at the moment of delivery, saved on the item. Later purchases never change it.
--   * Packaging is taken from Supplies stock at its weighted average cost at delivery, saved on the row; it is never also an expense.
--   * A delivery is refused if the Supplies stock would go negative.
--   * Payments are append-only. A payment can be voided (reversed) only while its order is not delivered.

-- ---------------------------------------------------------------------------
-- Customers: one row per phone number.
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text,
  default_address text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Orders, items, payments, packaging.
-- ---------------------------------------------------------------------------
create table if not exists public.sales_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  order_date date not null,
  channel text not null default 'Website',
  customer_id uuid references public.customers(id),
  customer_name text,
  phone text,
  address text,
  status text not null default 'Pending'
    check (status in ('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Returned', 'Cancelled')),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  delivery_charge numeric(14,2) not null default 0 check (delivery_charge >= 0),
  courier_cost numeric(14,2) not null default 0 check (courier_cost >= 0),
  design_cost numeric(14,2) not null default 0 check (design_cost >= 0),
  boosting_cost numeric(14,2) not null default 0 check (boosting_cost >= 0),
  other_cost numeric(14,2) not null default 0 check (other_cost >= 0),
  cost_wallet text,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sales_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sales_orders(id) on delete cascade,
  product_name text not null,
  sku text,
  design text,
  size text,
  color text,
  qty integer not null check (qty > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  cost_per_piece numeric(14,4),
  cost_saved_at timestamptz
);
create index if not exists sales_order_items_order_idx on public.sales_order_items (order_id);

create table if not exists public.sales_order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sales_orders(id),
  paid_on date not null,
  amount numeric(14,2) not null check (amount > 0),
  account_code text not null references public.ledger_accounts(code),
  note text,
  recorded_while_delivered boolean not null default false,
  voided boolean not null default false,
  voided_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists sales_order_payments_order_idx on public.sales_order_payments (order_id);

create table if not exists public.sales_order_packaging (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sales_orders(id) on delete cascade,
  item text not null,
  qty numeric(14,2) not null check (qty > 0),
  unit_cost numeric(14,4),
  cost_saved_at timestamptz
);
create index if not exists sales_order_packaging_order_idx on public.sales_order_packaging (order_id);

-- Ledger entries standing for each order (sale, COGS, packaging, direct costs, payments).
create table if not exists public.sales_order_ledger (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  kind text not null,
  ref text,
  entry_id uuid not null references public.ledger_entries(id),
  reversed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists sales_order_ledger_order_idx on public.sales_order_ledger (order_id);

create table if not exists public.sales_order_state (
  order_id uuid primary key,
  signature text not null,
  step integer not null default 0
);

-- ---------------------------------------------------------------------------
-- Payments are append-only; only voiding is allowed (and only through the function below).
-- ---------------------------------------------------------------------------
create or replace function public.sales_payment_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'payments cannot be deleted; void the payment instead' using errcode = 'insufficient_privilege';
  end if;
  -- Only the voided flag may change, and only from false to true.
  if old.voided = false and new.voided = true
     and new.amount = old.amount and new.paid_on = old.paid_on and new.account_code = old.account_code
     and new.order_id = old.order_id then
    return new;
  end if;
  raise exception 'payments are append-only' using errcode = 'insufficient_privilege';
end $$;

drop trigger if exists sales_order_payments_guard on public.sales_order_payments;
create trigger sales_order_payments_guard before update or delete on public.sales_order_payments
  for each row execute function public.sales_payment_guard();

-- ---------------------------------------------------------------------------
-- Totals and stock views
-- ---------------------------------------------------------------------------
create or replace view public.sales_order_totals with (security_invoker = true) as
select
  o.id as order_id,
  o.order_no,
  o.status,
  coalesce(i.subtotal, 0)::numeric(14,2) as product_subtotal,
  (coalesce(i.subtotal, 0) - o.discount + o.delivery_charge)::numeric(14,2) as customer_total,
  coalesce(p.paid, 0)::numeric(14,2) as total_paid,
  greatest(coalesce(i.subtotal, 0) - o.discount + o.delivery_charge - coalesce(p.paid, 0), 0)::numeric(14,2) as due,
  greatest(coalesce(p.paid, 0) - (coalesce(i.subtotal, 0) - o.discount + o.delivery_charge), 0)::numeric(14,2) as advance
from public.sales_orders o
left join (select order_id, sum(qty * unit_price) subtotal from public.sales_order_items group by order_id) i on i.order_id = o.id
left join (select order_id, sum(amount) paid from public.sales_order_payments where not voided group by order_id) p on p.order_id = o.id;

-- Supplies stock by item: bought minus used on delivered orders.
create or replace view public.supplies_stock with (security_invoker = true) as
select
  a.item,
  (coalesce(b.qty, 0) - coalesce(u.qty, 0))::numeric(14,2) as quantity,
  round(coalesce(b.val, 0) - coalesce(u.val, 0), 2) as value
from (select distinct item from public.accessory_purchases) a
left join (select item, sum(qty) qty, sum(qty * rate) val from public.accessory_purchases group by item) b on b.item = a.item
left join (select p.item, sum(p.qty) qty, sum(p.qty * coalesce(p.unit_cost, 0)) val
           from public.sales_order_packaging p join public.sales_orders o on o.id = p.order_id
           where o.status = 'Delivered' group by p.item) u on u.item = a.item;

-- Weighted average cost of supplies, used at delivery.
create or replace function public.supplies_average_cost(_item text) returns numeric
language sql stable security definer set search_path = public as $$
  select case when sum(qty) > 0 then sum(qty * rate) / sum(qty) else 0 end
  from public.accessory_purchases where item = _item
$$;

-- ---------------------------------------------------------------------------
-- Customers from orders (one row per phone)
-- ---------------------------------------------------------------------------
create or replace function public.sales_orders_customer() returns trigger
language plpgsql security definer set search_path = public as $$
declare _cid uuid;
begin
  if new.phone is not null and btrim(new.phone) <> '' then
    insert into public.customers (phone, name, default_address)
    values (btrim(new.phone), new.customer_name, new.address)
    on conflict (phone) do update set name = coalesce(public.customers.name, excluded.name)
    returning id into _cid;
    new.customer_id := _cid;
  end if;
  return new;
end $$;

drop trigger if exists sales_orders_customer_ins on public.sales_orders;
create trigger sales_orders_customer_ins before insert on public.sales_orders
  for each row execute function public.sales_orders_customer();

-- ---------------------------------------------------------------------------
-- Posting helpers
-- ---------------------------------------------------------------------------
-- Drops the NULL elements that `case ... end` leaves in a jsonb_build_array (a line that is not needed).
create or replace function public.sales_clean_lines(_lines jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_agg(e order by ord), '[]'::jsonb)
  from jsonb_array_elements(_lines) with ordinality as t(e, ord)
  where jsonb_typeof(e) = 'object'
$$;

create or replace function public.sales_post(_order uuid, _kind text, _ref text, _date date, _lines jsonb, _desc text)
returns void language plpgsql security definer set search_path = public as $$
declare _entry uuid;
begin
  _entry := public.post_journal_internal('sales:' || _order::text || ':' || _kind || ':' || _ref, _date, 'sales_order',
    _order::text, _desc, public.sales_clean_lines(_lines), null);
  insert into public.sales_order_ledger (order_id, kind, ref, entry_id) values (_order, _kind, _ref, _entry);
end $$;

create or replace function public.sales_reverse_kind(_order uuid, _kinds text[], _tag text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select * from public.sales_order_ledger where order_id = _order and not reversed and kind = any(_kinds) loop
    perform public.post_journal_internal('sales-reverse:' || r.id::text || ':' || _tag, current_date, 'reversal',
      _order::text, 'Correction of sales order',
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = r.entry_id), r.entry_id);
    update public.sales_order_ledger set reversed = true where id = r.id;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Payments: post when recorded. Before delivery -> customer advance; after -> receivable, excess to advance.
-- ---------------------------------------------------------------------------
create or replace function public.sales_record_payment(_order uuid, _amount numeric, _paid_on date,
  _account text, _note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _status text;
  _id uuid := gen_random_uuid();
  _total numeric(14,2);
  _paid_before numeric(14,2);
  _to_ar numeric(14,2);
  _to_adv numeric(14,2);
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if _amount is null or _amount <= 0 then raise exception 'a payment must be more than zero'; end if;
  select status into _status from public.sales_orders where id = _order;
  if not found then raise exception 'order not found'; end if;
  select customer_total, total_paid into _total, _paid_before from public.sales_order_totals where order_id = _order;
  if not exists (select 1 from public.ledger_accounts where code = _account and is_active) then
    raise exception 'unknown account %', _account;
  end if;

  if _status = 'Delivered' then
    _to_ar := least(_amount, greatest(coalesce(_total, 0) - coalesce(_paid_before, 0), 0));
  else
    _to_ar := 0;
  end if;
  _to_adv := _amount - _to_ar;

  insert into public.sales_order_payments (id, order_id, paid_on, amount, account_code, note, recorded_while_delivered)
  values (_id, _order, _paid_on, _amount, _account, _note, _status = 'Delivered');

  perform public.sales_post(_order, 'payment', _id::text, _paid_on,
    jsonb_strip_nulls(jsonb_build_array(
      jsonb_build_object('account_code', _account, 'debit', _amount, 'credit', 0),
      case when _to_ar > 0 then jsonb_build_object('account_code', '1100', 'debit', 0, 'credit', _to_ar) end,
      case when _to_adv > 0 then jsonb_build_object('account_code', '2300', 'debit', 0, 'credit', _to_adv) end)),
    'Payment received');
  return _id;
end $$;

create or replace function public.sales_void_payment(_payment uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare _p public.sales_order_payments; _status text; _r record;
begin
  if not public.acting_as_admin() then raise exception 'only an administrator can void a payment' using errcode = 'insufficient_privilege'; end if;
  if _reason is null or btrim(_reason) = '' then raise exception 'a reason is required'; end if;
  select * into _p from public.sales_order_payments where id = _payment;
  if not found then raise exception 'payment not found'; end if;
  if _p.voided then return; end if;
  select status into _status from public.sales_orders where id = _p.order_id;
  -- Before delivery a payment is advance; after delivery a payment cleared receivable, so it can be voided
  -- directly. A payment the sale already applied cannot be voided until the order is reversed.
  if _status = 'Delivered' and not _p.recorded_while_delivered then
    raise exception 'this payment was applied at delivery; change the order from Delivered first, then void it';
  end if;
  for _r in select * from public.sales_order_ledger where order_id = _p.order_id and kind = 'payment' and ref = _payment::text and not reversed loop
    perform public.post_journal_internal('sales-void:' || _r.id::text, current_date, 'reversal', _p.order_id::text,
      'Void payment: ' || _reason,
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = _r.entry_id), _r.entry_id);
    update public.sales_order_ledger set reversed = true where id = _r.id;
  end loop;
  -- Only the voided flag changes; the guard trigger allows exactly this.
  update public.sales_order_payments set voided = true, voided_at = now() where id = _payment;
end $$;

-- ---------------------------------------------------------------------------
-- Delivery: the single resync point for everything that depends on the order's delivered state.
-- ---------------------------------------------------------------------------
create or replace function public.sales_order_resync(_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  _o public.sales_orders;
  _state public.sales_order_state;
  _sig text;
  _pre numeric(14,2);
  _subtotal numeric(14,2);
  _cogs numeric(14,2);
  _pack numeric(14,2);
  _direct numeric(14,2);
  _cash text;
  _item record;
  _pk record;
  _avail numeric(14,2);
  _step integer;
  _had_state boolean;
begin
  select * into _o from public.sales_orders where id = _order;
  if not found then return; end if;
  select * into _state from public.sales_order_state where order_id = _order;
  _had_state := found;

  if _o.status is distinct from 'Delivered' then
    if _had_state and _state.signature <> 'undelivered' then
      -- A payment taken after delivery cleared receivable; it must be voided before the order can go back.
      if exists (select 1 from public.sales_order_payments where order_id = _order and not voided and recorded_while_delivered) then
        raise exception 'payments were taken after delivery; void them before changing this order from Delivered';
      end if;
      perform public.sales_reverse_kind(_order, array['sale','cogs','packaging','direct'], 'undeliver-' || _state.step::text);
      update public.sales_order_state set signature = 'undelivered' where order_id = _order;
      -- Costs are re-taken on the next delivery.
      update public.sales_order_items set cost_per_piece = null, cost_saved_at = null where order_id = _order;
      update public.sales_order_packaging set unit_cost = null, cost_saved_at = null where order_id = _order;
    end if;
    return;
  end if;

  -- Payments that were recorded before delivery are customer advance until the sale applies them.
  select coalesce(sum(amount), 0) into _pre from public.sales_order_payments
   where order_id = _order and not voided and not recorded_while_delivered;

  -- Snapshot costs at delivery; kept until the order is undelivered.
  -- Each product line takes the weighted average cost of its purchases at this moment.
  for _item in select * from public.sales_order_items where order_id = _order and cost_per_piece is null loop
    update public.sales_order_items set cost_per_piece = (
        select case when coalesce(sum(pieces), 0) > 0 then sum(amount) / sum(pieces) else 0 end
        from public.inventory_purchases where product_name = _item.product_name),
      cost_saved_at = now()
      where id = _item.id;
  end loop;
  for _pk in select * from public.sales_order_packaging where order_id = _order and unit_cost is null loop
    update public.sales_order_packaging set unit_cost = public.supplies_average_cost(_pk.item), cost_saved_at = now()
      where id = _pk.id;
  end loop;

  -- Supplies must cover this order's packaging (other delivered orders already counted).
  -- supplies_stock already counts this order's packaging as used (the order is Delivered), so add it back.
  for _pk in select item, sum(qty) as qty from public.sales_order_packaging where order_id = _order group by item loop
    select quantity into _avail from public.supplies_stock where item = _pk.item;
    _avail := coalesce(_avail, 0) + _pk.qty;
    if _avail < _pk.qty then
      raise exception 'not enough % in Supplies stock (% left, % needed)', _pk.item, coalesce(_avail, 0), _pk.qty;
    end if;
  end loop;

  select coalesce(sum(qty * unit_price), 0) into _subtotal from public.sales_order_items where order_id = _order;
  select coalesce(sum(qty * cost_per_piece), 0) into _cogs from public.sales_order_items where order_id = _order;
  select coalesce(sum(qty * unit_cost), 0) into _pack from public.sales_order_packaging where order_id = _order;
  _direct := round(_o.courier_cost + _o.design_cost + _o.boosting_cost + _o.other_cost, 2);
  _cash := public.expense_account_code(_o.cost_wallet);

  _sig := md5(concat_ws('|', _subtotal, _o.discount, _o.delivery_charge, _pre, _cogs, _pack, _direct, _cash,
    (select string_agg(concat_ws(',', product_name, qty, unit_price, cost_per_piece), ';' order by id) from public.sales_order_items where order_id = _order),
    (select string_agg(concat_ws(',', item, qty, unit_cost), ';' order by id) from public.sales_order_packaging where order_id = _order)));
  if _had_state and _state.signature = _sig then return; end if;

  _step := coalesce(_state.step, 0) + 1;
  if _had_state and _state.signature <> 'undelivered' then
    perform public.sales_reverse_kind(_order, array['sale','cogs','packaging','direct'], 'step' || _state.step::text);
  end if;

  -- Sale: apply advances already held; the rest is receivable. Nothing to sell (no items yet) posts no sale.
  if _subtotal > 0 or _o.delivery_charge > 0 then
  perform public.sales_post(_order, 'sale', _step::text, _o.order_date,
    jsonb_strip_nulls(jsonb_build_array(
      case when least(_pre, _subtotal - _o.discount + _o.delivery_charge) > 0 then
        jsonb_build_object('account_code', '2300', 'debit', least(_pre, _subtotal - _o.discount + _o.delivery_charge), 'credit', 0) end,
      case when (_subtotal - _o.discount + _o.delivery_charge - _pre) > 0 then
        jsonb_build_object('account_code', '1100', 'debit', _subtotal - _o.discount + _o.delivery_charge - _pre, 'credit', 0) end,
      case when _o.discount > 0 then jsonb_build_object('account_code', '4900', 'debit', _o.discount, 'credit', 0) end,
      jsonb_build_object('account_code', '4000', 'debit', 0, 'credit', _subtotal),
      case when _o.delivery_charge > 0 then jsonb_build_object('account_code', '4010', 'debit', 0, 'credit', _o.delivery_charge) end)),
    'Sale ' || _o.order_no);
  end if;
  if _cogs > 0 then
    perform public.sales_post(_order, 'cogs', _step::text, _o.order_date, jsonb_build_array(
      jsonb_build_object('account_code', '5000', 'debit', _cogs, 'credit', 0),
      jsonb_build_object('account_code', '1200', 'debit', 0, 'credit', _cogs)), 'Cost of goods ' || _o.order_no);
  end if;
  if _pack > 0 then
    perform public.sales_post(_order, 'packaging', _step::text, _o.order_date, jsonb_build_array(
      jsonb_build_object('account_code', '5110', 'debit', _pack, 'credit', 0),
      jsonb_build_object('account_code', '1220', 'debit', 0, 'credit', _pack)), 'Packaging ' || _o.order_no);
  end if;
  if _direct > 0 then
    perform public.sales_post(_order, 'direct', _step::text, _o.order_date, jsonb_build_array(
      jsonb_build_object('account_code', '5110', 'debit', _direct, 'credit', 0),
      jsonb_build_object('account_code', _cash, 'debit', 0, 'credit', _direct)), 'Delivery and order costs ' || _o.order_no);
  end if;

  insert into public.sales_order_state (order_id, signature, step) values (_order, _sig, _step)
  on conflict (order_id) do update set signature = excluded.signature, step = excluded.step;
end $$;

-- Triggers: anything about the order keeps its ledger in step.
create or replace function public.sales_orders_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.sales_reverse_kind(old.id, array['sale','cogs','packaging','direct','payment'], 'delete');
    delete from public.sales_order_state where order_id = old.id;
    return old;
  end if;
  perform public.sales_order_resync(new.id);
  return new;
end $$;

create or replace function public.sales_children_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.sales_order_resync(case when tg_op = 'DELETE' then old.order_id else new.order_id end);
  return null;
end $$;

drop trigger if exists sales_orders_sync_trg on public.sales_orders;
create trigger sales_orders_sync_trg after insert or update or delete on public.sales_orders
  for each row execute function public.sales_orders_sync();
drop trigger if exists sales_items_sync_trg on public.sales_order_items;
-- Only the business columns fire the trigger; the cost snapshot columns are written by resync itself.
create trigger sales_items_sync_trg after insert or update of product_name, sku, design, size, color, qty, unit_price or delete
  on public.sales_order_items
  for each row execute function public.sales_children_sync();
drop trigger if exists sales_packaging_sync_trg on public.sales_order_packaging;
create trigger sales_packaging_sync_trg after insert or update of item, qty or delete on public.sales_order_packaging
  for each row execute function public.sales_children_sync();

-- The old one-line orders no longer post; its history stays for reference.
drop trigger if exists orders_ledger_sync on public.orders;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['customers','sales_orders','sales_order_items','sales_order_payments','sales_order_packaging','sales_order_ledger','sales_order_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "team select" on public.%I', t);
    execute format('create policy "team select" on public.%I for select to authenticated using ((select public.is_member((select auth.uid()))))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Writes to orders, items and packaging by members; payments only through the recording function.
do $$
declare t text;
begin
  foreach t in array array['sales_orders','sales_order_items','sales_order_packaging','customers'] loop
    execute format('drop policy if exists "team insert" on public.%I', t);
    execute format('create policy "team insert" on public.%I for insert to authenticated with check ((select public.is_member((select auth.uid()))))', t);
    execute format('drop policy if exists "team update" on public.%I', t);
    execute format('create policy "team update" on public.%I for update to authenticated using ((select public.is_member((select auth.uid())))) with check ((select public.is_member((select auth.uid()))))', t);
    execute format('drop policy if exists "admin delete" on public.%I', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.has_role((select auth.uid()), ''admin'')))', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

grant select on public.sales_order_totals, public.supplies_stock to authenticated;

revoke execute on function public.sales_record_payment(uuid, numeric, date, text, text) from public, anon;
grant execute on function public.sales_record_payment(uuid, numeric, date, text, text) to authenticated, service_role;
revoke execute on function public.sales_void_payment(uuid, text) from public, anon;
grant execute on function public.sales_void_payment(uuid, text) to authenticated, service_role;
revoke execute on function public.supplies_average_cost(text) from public, anon;
grant execute on function public.supplies_average_cost(text) to authenticated, service_role;
revoke execute on function public.sales_order_resync(uuid) from public, anon, authenticated;
