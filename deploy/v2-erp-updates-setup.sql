-- Edgy Outfit V2: ERP updates (inventory openings and adjustments, order commission and heat press,
-- fund transfers, payable settlement, DTF used in orders).
-- Run once in the Supabase SQL editor AFTER every other deploy/v2-*.sql file (it replaces
-- sales_order_resync, purchase_ledger_sync, dtf_stock, commission_accrue and commission_balances,
-- so do not re-run the older files afterwards). Safe to re-run.
--
-- Rules enforced here:
--   * Manual opening stock and stock adjustments are rows in the same purchase tables with a `kind`.
--     They never touch cash or payables: opening/increase credit 3200 (opening equity); decrease is a
--     stock write-off (Dr 5100). Only kind 'purchase' pays from a wallet or creates a payable.
--   * One opening row per product (and per accessory item); a second one is refused.
--   * A product's opening quantity and cost per piece create or update its single opening row.
--   * A Delivered order posts sale, COGS, packaging, DTF used, direct costs, heat press and commission,
--     each once. Any other status posts none of these.
--   * Heat press cost reduces order profit only: Dr 5110, Cr 2050 Expenses Payable. No cash moves
--     until the payable is paid through settle_payable.
--   * Commission = gross profit x rate (or net sales x rate, or a fixed amount), taken when the order is
--     Delivered, as Dr 5200, Cr 2200 (people) or 2210 (owner). Paying it is Dr 2200/2210, Cr wallet.
--   * Fund transfers are one balanced journal between wallet accounts; never income or expense.
--   * Payable settlement is Dr payable, Cr wallet, capped at the balance; never an expense.

-- ---------------------------------------------------------------------------
-- 1. Opening stock and adjustments on the purchase tables
-- ---------------------------------------------------------------------------
alter table public.inventory_purchases add column if not exists kind text not null default 'purchase';
alter table public.accessory_purchases add column if not exists kind text not null default 'purchase';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'inventory_purchases_kind_chk') then
    alter table public.inventory_purchases add constraint inventory_purchases_kind_chk
      check (kind in ('purchase', 'opening', 'increase', 'decrease'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accessory_purchases_kind_chk') then
    alter table public.accessory_purchases add constraint accessory_purchases_kind_chk
      check (kind in ('purchase', 'opening', 'increase', 'decrease'));
  end if;
end $$;

create unique index if not exists inventory_one_opening
  on public.inventory_purchases (lower(product_name)) where kind = 'opening';
create unique index if not exists accessory_one_opening
  on public.accessory_purchases (lower(item)) where kind = 'opening';

-- Staff must name a wallet for a real purchase. Opening and adjustment rows have no money, so they are exempt.
create or replace function public.enforce_staff_money_rules() returns trigger
language plpgsql set search_path = public as $$
declare _wallet text; _kind text;
begin
  if public.acting_as_admin() then
    return new;
  end if;
  _kind := coalesce(to_jsonb(new) ->> 'kind', 'purchase');
  if _kind <> 'purchase' and (tg_op = 'INSERT' or coalesce(to_jsonb(old) ->> 'kind', 'purchase') <> 'purchase') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'archived_at' - 'updated_at') = (to_jsonb(old) - 'archived_at' - 'updated_at') then
      return new; -- only archiving or restoring
    end if;
    if tg_argv[0] = 'admin_edit' then
      raise exception 'Only administrators can change a saved record here. You can still add new ones or archive old ones.';
    end if;
  end if;
  _wallet := nullif(btrim(coalesce(to_jsonb(new) ->> 'paid_from', '')), '');
  if _wallet is null or not exists (select 1 from public.wallets w where w.name = _wallet) then
    raise exception 'Choose the wallet it was paid from ("Paid from"). Only administrators can save it without a wallet.';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_staff_money_rules() from public, anon, authenticated;

create or replace function public.purchase_ledger_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  _cur public.purchase_ledger;
  _amount numeric(14,2);
  _debit text;
  _credit text;
  _date date;
  _label text;
  _entry uuid;
  _version integer;
  _row_id uuid;
  _kind text;
begin
  if tg_table_name = 'inventory_purchases' then
    _amount := round(coalesce(case when tg_op = 'DELETE' then old.amount else new.amount end, 0), 2);
    _debit := '1200';
    _label := 'Inventory purchase';
  elsif tg_table_name = 'accessory_purchases' then
    _amount := round(coalesce(case when tg_op = 'DELETE' then old.qty * old.rate else new.qty * new.rate end, 0), 2);
    _debit := '1220';
    _label := 'Supplies purchase';
  else
    _amount := round(coalesce(case when tg_op = 'DELETE' then old.qty * old.rate else new.qty * new.rate end, 0), 2);
    _debit := '1300';
    _label := 'Asset purchase';
  end if;
  _kind := coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'kind', 'purchase');

  _row_id := case when tg_op = 'DELETE' then old.id else new.id end;
  _date := case when tg_op = 'DELETE' then old.purchase_date else new.purchase_date end;
  select * into _cur from public.purchase_ledger where source_table = tg_table_name and source_id = _row_id;

  if tg_op = 'DELETE' then
    if found then
      perform public.post_journal_internal(
        'purchase-reverse:' || tg_table_name || ':' || _row_id::text || ':' || _cur.version, current_date, 'reversal',
        _row_id::text, 'Reversal of deleted purchase',
        (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
           from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
      delete from public.purchase_ledger where source_table = tg_table_name and source_id = _row_id;
    end if;
    return old;
  end if;

  if _kind in ('opening', 'increase') then
    _credit := '3200';
    _label := case _kind when 'opening' then 'Opening stock' else 'Stock increase (adjustment)' end;
  elsif _kind = 'decrease' then
    -- A stock write-off: the row holds negative pieces and a negative amount.
    _credit := _debit;
    _debit := '5100';
    _amount := abs(_amount);
    _label := 'Stock decrease (adjustment)';
  else
    _credit := case when new.paid_from is null or btrim(new.paid_from) = ''
                    then (case when tg_table_name = 'asset_purchases' then '2010' else '2000' end)
                    else public.expense_account_code(new.paid_from) end;
  end if;

  -- Unchanged posting: keep the existing journal.
  if found and _cur.amount = _amount and _cur.debit_account = _debit and _cur.credit_account = _credit
     and _cur.purchase_date = _date then
    return new;
  end if;

  if found then
    perform public.post_journal_internal(
      'purchase-reverse:' || tg_table_name || ':' || _row_id::text || ':' || _cur.version, current_date, 'reversal',
      _row_id::text, 'Correction of purchase',
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
    _version := _cur.version + 1;
    delete from public.purchase_ledger where source_table = tg_table_name and source_id = _row_id;
  else
    _version := 1;
  end if;

  if _amount > 0 then
    _entry := public.post_journal_internal(
      'purchase:' || tg_table_name || ':' || _row_id::text || ':' || _version, _date,
      case when _kind = 'purchase' then 'purchase' else 'stock_adjustment' end, _row_id::text,
      _label,
      jsonb_build_array(
        jsonb_build_object('account_code', _debit, 'debit', _amount, 'credit', 0),
        jsonb_build_object('account_code', _credit, 'debit', 0, 'credit', _amount)),
      null);
    insert into public.purchase_ledger (source_table, source_id, entry_id, amount, debit_account, credit_account, purchase_date, version)
    values (tg_table_name, _row_id, _entry, _amount, _debit, _credit, _date, _version);
  end if;
  return new;
end $$;
revoke execute on function public.purchase_ledger_sync() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Products: design, size, colour, cost per piece, opening quantity
-- ---------------------------------------------------------------------------
alter table public.products add column if not exists design text;
alter table public.products add column if not exists size text;
alter table public.products add column if not exists color text;
alter table public.products add column if not exists cost_per_piece numeric not null default 0;
alter table public.products add column if not exists opening_quantity numeric not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_opening_chk') then
    alter table public.products add constraint products_opening_chk
      check (opening_quantity >= 0 and cost_per_piece >= 0);
  end if;
end $$;

-- A product's opening quantity and cost per piece are kept as exactly one opening row (no cash, no payable).
create or replace function public.products_opening_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare _row public.inventory_purchases;
begin
  select * into _row from public.inventory_purchases where kind = 'opening' and product_id = new.id;
  if coalesce(new.opening_quantity, 0) > 0 then
    if found then
      if _row.pieces is distinct from new.opening_quantity
         or _row.amount is distinct from round(new.opening_quantity * new.cost_per_piece, 2)
         or _row.product_name is distinct from new.name then
        update public.inventory_purchases
           set pieces = new.opening_quantity, amount = round(new.opening_quantity * new.cost_per_piece, 2),
               product_name = new.name
         where id = _row.id;
      end if;
    else
      insert into public.inventory_purchases (purchase_date, product_name, product_id, pieces, amount, paid_from, note, kind)
      values (current_date, new.name, new.id, new.opening_quantity, round(new.opening_quantity * new.cost_per_piece, 2),
              null, 'Opening stock', 'opening');
    end if;
  elsif found then
    delete from public.inventory_purchases where id = _row.id;
  end if;
  return new;
end $$;
revoke execute on function public.products_opening_sync() from public, anon, authenticated;

drop trigger if exists products_opening_sync_trg on public.products;
create trigger products_opening_sync_trg after insert or update of opening_quantity, cost_per_piece, name on public.products
  for each row execute function public.products_opening_sync();

-- ---------------------------------------------------------------------------
-- 3. DTF: manual opening stock and adjustments, and DTF used in orders
-- ---------------------------------------------------------------------------
create table if not exists public.dtf_adjustments (
  id uuid primary key default gen_random_uuid(),
  adjust_date date not null,
  dtf_type_id uuid not null references public.dtf_types(id),
  quantity integer not null check (quantity <> 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  value numeric(14,2) not null,
  is_opening boolean not null default false,
  note text,
  ledger_entry_id uuid references public.ledger_entries(id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.sales_order_dtf (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sales_orders(id) on delete cascade,
  dtf_type_id uuid not null references public.dtf_types(id),
  qty integer not null check (qty > 0),
  unit_cost numeric(14,4),
  cost_saved_at timestamptz
);
create index if not exists sales_order_dtf_order_idx on public.sales_order_dtf (order_id);

-- Remaining pieces and value: received (batches + increases) - decreases - used in delivered orders - used in production - sold.
create or replace view public.dtf_stock with (security_invoker = true) as
select
  t.id as dtf_type_id,
  t.name,
  (coalesce(r.qty, 0) + coalesce(a.qty, 0) - coalesce(u.qty, 0) - coalesce(s.qty, 0) - coalesce(d.qty, 0))::integer as quantity,
  round(coalesce(r.val, 0) + coalesce(a.val, 0) - coalesce(u.val, 0) - coalesce(s.val, 0) - coalesce(d.val, 0), 2) as value
from public.dtf_types t
left join (select l.dtf_type_id, sum(l.quantity) qty, sum(l.quantity * l.unit_cost) val
           from public.dtf_batch_lines l group by l.dtf_type_id) r on r.dtf_type_id = t.id
left join (select dtf_type_id, sum(quantity) qty, sum(value) val
           from public.dtf_adjustments group by dtf_type_id) a on a.dtf_type_id = t.id
left join (select dtf_type_id, sum(quantity) qty, sum(cost_amount) val
           from public.dtf_usage group by dtf_type_id) u on u.dtf_type_id = t.id
left join (select dtf_type_id, sum(quantity) qty, sum(cogs) val
           from public.dtf_sales group by dtf_type_id) s on s.dtf_type_id = t.id
left join (select x.dtf_type_id, sum(x.qty) qty, sum(x.qty * coalesce(x.unit_cost, 0)) val
           from public.sales_order_dtf x join public.sales_orders o on o.id = x.order_id
           where o.status = 'Delivered' group by x.dtf_type_id) d on d.dtf_type_id = t.id;

-- Average cost of what was received, used for DTF taken by an order at delivery.
create or replace function public.dtf_average_cost(_type uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case when sum(q) > 0 then sum(v) / sum(q) else 0 end
  from (
    select l.quantity::numeric q, (l.quantity * l.unit_cost) v from public.dtf_batch_lines l where l.dtf_type_id = _type
    union all
    select a.quantity::numeric, a.value from public.dtf_adjustments a where a.dtf_type_id = _type and a.quantity > 0
  ) x
$$;

-- Opening stock or a manual adjustment for one size/type. No cash and no payable.
--   _quantity > 0: stock found or opening stock at _unit_cost (Dr 1210, Cr 3200).
--   _quantity < 0: stock lost or written off at the current average cost (Dr 5100, Cr 1210).
create or replace function public.dtf_adjust(_type uuid, _date date, _quantity integer, _unit_cost numeric,
  _is_opening boolean, _note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _id uuid := gen_random_uuid();
  _left integer;
  _value_left numeric;
  _cost numeric(14,2);
  _amount numeric(14,2);
  _entry uuid;
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if _quantity is null or _quantity = 0 then raise exception 'enter a quantity'; end if;
  select quantity, value into _left, _value_left from public.dtf_remaining(_type);
  if _quantity > 0 then
    if coalesce(_is_opening, false) and (
         exists (select 1 from public.dtf_adjustments where dtf_type_id = _type and is_opening)
         or exists (select 1 from public.dtf_batch_lines l join public.dtf_batches b on b.id = l.batch_id
                     where l.dtf_type_id = _type and b.is_opening)) then
      raise exception 'opening stock was already entered for this size/type; use a stock adjustment instead';
    end if;
    _cost := round(coalesce(_unit_cost, 0), 2);
  else
    if -_quantity > coalesce(_left, 0) then raise exception 'only % piece(s) left for this size/type', coalesce(_left, 0); end if;
    _cost := round(case when coalesce(_left, 0) > 0 then _value_left / _left else 0 end, 2);
  end if;
  _amount := round(_quantity * _cost, 2);
  insert into public.dtf_adjustments (id, adjust_date, dtf_type_id, quantity, unit_cost, value, is_opening, note)
  values (_id, _date, _type, _quantity, _cost, _amount, coalesce(_is_opening, false) and _quantity > 0, _note);
  if _amount <> 0 then
    _entry := public.post_journal('dtf-adjust:' || _id::text, _date, 'stock_adjustment', _id::text,
      case when _quantity > 0 then 'DTF stock added (no cash)' else 'DTF stock written off' end,
      case when _quantity > 0 then jsonb_build_array(
             jsonb_build_object('account_code', '1210', 'debit', _amount, 'credit', 0),
             jsonb_build_object('account_code', '3200', 'debit', 0, 'credit', _amount))
           else jsonb_build_array(
             jsonb_build_object('account_code', '5100', 'debit', -_amount, 'credit', 0),
             jsonb_build_object('account_code', '1210', 'debit', 0, 'credit', -_amount)) end);
    update public.dtf_adjustments set ledger_entry_id = _entry where id = _id;
  end if;
  return _id;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Orders: commission person, heat press, DTF used
-- ---------------------------------------------------------------------------
alter table public.sales_orders add column if not exists commission_person_id uuid references public.commission_people(id);
alter table public.sales_orders add column if not exists commission_person_code text;
alter table public.sales_orders add column if not exists commission_person_name text;
alter table public.sales_orders add column if not exists heat_press_cost numeric(14,2) not null default 0;
alter table public.sales_orders add column if not exists heat_press_qty integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sales_orders_heat_chk') then
    alter table public.sales_orders add constraint sales_orders_heat_chk check (heat_press_cost >= 0 and heat_press_qty >= 0);
  end if;
end $$;

-- The order stores the person's ID and name, so the link survives a later rename.
create or replace function public.sales_orders_commission_person() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.commission_person_id is null then
    new.commission_person_code := null;
    new.commission_person_name := null;
  else
    select person_code, name into new.commission_person_code, new.commission_person_name
      from public.commission_people where id = new.commission_person_id;
  end if;
  return new;
end $$;
drop trigger if exists sales_orders_commission_person_trg on public.sales_orders;
create trigger sales_orders_commission_person_trg before insert or update on public.sales_orders
  for each row execute function public.sales_orders_commission_person();

-- Commission entries: a reversal undoes an accrual when its order leaves Delivered.
alter table public.commission_entries drop constraint if exists commission_entries_entry_type_check;
alter table public.commission_entries add constraint commission_entries_entry_type_check
  check (entry_type in ('accrual', 'withdrawal', 'reversal'));
alter table public.commission_entries add column if not exists reverses_id uuid;
alter table public.commission_entries add column if not exists rate numeric(8,4);
drop index if exists public.commission_one_accrual_per_order;

-- Accrued is net of reversals, so a returned order takes its commission back.
create or replace view public.commission_balances with (security_invoker = true) as
select p.id as person_id, p.person_code, p.name, p.kind, p.method, p.rate, p.fixed_amount, p.active,
       (coalesce(sum(case when e.entry_type = 'accrual' then e.amount end), 0)
        - coalesce(sum(case when e.entry_type = 'reversal' then e.amount end), 0))::numeric(14,2) as accrued,
       coalesce(sum(case when e.entry_type = 'withdrawal' then e.amount end), 0)::numeric(14,2) as withdrawn,
       (coalesce(sum(case when e.entry_type = 'accrual' then e.amount end), 0)
        - coalesce(sum(case when e.entry_type = 'reversal' then e.amount end), 0)
        - coalesce(sum(case when e.entry_type = 'withdrawal' then e.amount end), 0))::numeric(14,2) as outstanding
from public.commission_people p
left join public.commission_entries e on e.person_id = p.id
group by p.id, p.person_code, p.name, p.kind, p.method, p.rate, p.fixed_amount, p.active;
grant select on public.commission_balances to authenticated;

-- Manual accrual for a period or an order. An order that already has a live accrual is refused
-- (orders accrue by themselves when Delivered).
create or replace function public.commission_accrue(
  _person uuid, _date date, _base numeric, _order uuid, _note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _p public.commission_people;
  _amount numeric(14,2);
  _entry uuid;
  _key text;
begin
  if not public.acting_as_admin() then raise exception 'only an administrator can accrue commission' using errcode = 'insufficient_privilege'; end if;
  select * into _p from public.commission_people where id = _person;
  if not found then raise exception 'commission person not found'; end if;
  if not _p.active then raise exception '% is not active', _p.name; end if;
  if _order is not null and exists (
       select 1 from public.commission_entries a
        where a.order_id = _order and a.entry_type = 'accrual'
          and not exists (select 1 from public.commission_entries r where r.reverses_id = a.id)) then
    raise exception 'commission for this order is already accrued';
  end if;

  if _p.method = 'fixed_per_order' then
    _amount := _p.fixed_amount;
  else
    _amount := round(greatest(coalesce(_base, 0), 0) * _p.rate, 2);
  end if;
  if coalesce(_amount, 0) <= 0 then raise exception 'nothing to accrue for this order'; end if;

  _key := case when _order is not null then 'commission-accrual:' || _person::text || ':' || _order::text
               else 'commission-accrual:' || gen_random_uuid()::text end;
  -- Commission is an expense for every kind of person; only the payable account differs.
  _entry := public.post_journal_internal(_key, _date, 'commission', _person::text,
    coalesce(_note, 'Commission ' || _p.person_code),
    jsonb_build_array(
      jsonb_build_object('account_code', '5200', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', case when _p.kind = 'owner' then '2210' else '2200' end, 'debit', 0, 'credit', _amount)),
    null);
  insert into public.commission_entries (person_id, entry_type, entry_date, order_id, base_amount, amount, ledger_entry_id, note, rate)
  values (_person, 'accrual', _date, _order, coalesce(_base, 0), _amount, _entry, _note, _p.rate);
  return _entry;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Delivery posting (replaces the version in v2-orders-upgrade-setup.sql)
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
  _dtf numeric(14,2);
  _direct numeric(14,2);
  _heat numeric(14,2);
  _gp numeric(14,2);
  _comm numeric(14,2) := 0;
  _person public.commission_people;
  _cash text;
  _item record;
  _pk record;
  _left numeric;
  _step integer;
  _had_state boolean;
  _acc record;
  _entry uuid;
begin
  select * into _o from public.sales_orders where id = _order;
  if not found then return; end if;
  select * into _state from public.sales_order_state where order_id = _order;
  _had_state := found;

  if _o.status is distinct from 'Delivered' then
    if _had_state and _state.signature <> 'undelivered' then
      if exists (select 1 from public.sales_order_payments where order_id = _order and not voided and recorded_while_delivered) then
        raise exception 'payments were taken after delivery; void them before changing this order from Delivered';
      end if;
      perform public.sales_reverse_kind(_order, array['sale','cogs','packaging','direct','dtf','heat','commission'], 'undeliver-' || _state.step::text);
      perform public.sales_commission_reverse(_order);
      update public.sales_order_state set signature = 'undelivered' where order_id = _order;
      update public.sales_order_items set cost_per_piece = null, cost_saved_at = null where order_id = _order;
      update public.sales_order_packaging set unit_cost = null, cost_saved_at = null where order_id = _order;
      update public.sales_order_dtf set unit_cost = null, cost_saved_at = null where order_id = _order;
    end if;
    return;
  end if;

  select coalesce(sum(amount), 0) into _pre from public.sales_order_payments
   where order_id = _order and not voided and not recorded_while_delivered;

  -- Costs are snapshotted at delivery and kept until the order is undelivered.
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
  for _pk in select * from public.sales_order_dtf where order_id = _order and unit_cost is null loop
    update public.sales_order_dtf set unit_cost = public.dtf_average_cost(_pk.dtf_type_id), cost_saved_at = now()
      where id = _pk.id;
  end loop;

  -- Stock views already count this order as used (it is Delivered), so a negative balance means it did not fit.
  for _pk in select item, sum(qty) as qty from public.sales_order_packaging where order_id = _order group by item loop
    select quantity into _left from public.supplies_stock where item = _pk.item;
    if coalesce(_left, 0) < 0 then
      raise exception 'not enough % in Accessories stock (% short)', _pk.item, -_left;
    end if;
  end loop;
  for _pk in select x.dtf_type_id, t.name from public.sales_order_dtf x join public.dtf_types t on t.id = x.dtf_type_id
              where x.order_id = _order group by x.dtf_type_id, t.name loop
    select quantity into _left from public.dtf_stock where dtf_type_id = _pk.dtf_type_id;
    if coalesce(_left, 0) < 0 then
      raise exception 'not enough DTF % in stock (% short)', _pk.name, -_left;
    end if;
  end loop;

  select coalesce(sum(qty * unit_price), 0) into _subtotal from public.sales_order_items where order_id = _order;
  select coalesce(sum(qty * cost_per_piece), 0) into _cogs from public.sales_order_items where order_id = _order;
  select coalesce(sum(qty * unit_cost), 0) into _pack from public.sales_order_packaging where order_id = _order;
  select coalesce(sum(qty * unit_cost), 0) into _dtf from public.sales_order_dtf where order_id = _order;
  _direct := round(_o.courier_cost + _o.design_cost + _o.boosting_cost + _o.other_cost, 2);
  _heat := round(_o.heat_press_cost, 2);
  _cash := public.expense_account_code(_o.cost_wallet);

  -- Commission is worked out from gross profit (net product sales minus product cost).
  _gp := round((_subtotal - _o.discount) - _cogs, 2);
  if _o.commission_person_id is not null then
    select * into _person from public.commission_people where id = _o.commission_person_id;
    if found and _person.active then
      _comm := case _person.method
        when 'fixed_per_order' then _person.fixed_amount
        when 'sales_percent' then round(greatest(_subtotal - _o.discount, 0) * _person.rate, 2)
        else round(greatest(_gp, 0) * _person.rate, 2) end;
    end if;
  end if;

  -- New parts are NULL when unused, so the signature of an order without them stays unchanged.
  _sig := md5(concat_ws('|', _subtotal, _o.discount, _o.delivery_charge, _pre, _cogs, _pack, _direct, _cash,
    (select string_agg(concat_ws(',', product_name, qty, unit_price, cost_per_piece), ';' order by id) from public.sales_order_items where order_id = _order),
    (select string_agg(concat_ws(',', item, qty, unit_cost), ';' order by id) from public.sales_order_packaging where order_id = _order),
    nullif(_dtf, 0), nullif(_heat, 0), case when _comm > 0 then _o.commission_person_id::text || ',' || _comm::text end));
  if _had_state and _state.signature = _sig then return; end if;

  _step := coalesce(_state.step, 0) + 1;
  if _had_state and _state.signature <> 'undelivered' then
    perform public.sales_reverse_kind(_order, array['sale','cogs','packaging','direct','dtf','heat','commission'], 'step' || _state.step::text);
    perform public.sales_commission_reverse(_order);
  end if;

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
  if _dtf > 0 then
    perform public.sales_post(_order, 'dtf', _step::text, _o.order_date, jsonb_build_array(
      jsonb_build_object('account_code', '5110', 'debit', _dtf, 'credit', 0),
      jsonb_build_object('account_code', '1210', 'debit', 0, 'credit', _dtf)), 'Design (DTF) ' || _o.order_no);
  end if;
  if _direct > 0 then
    perform public.sales_post(_order, 'direct', _step::text, _o.order_date, jsonb_build_array(
      jsonb_build_object('account_code', '5110', 'debit', _direct, 'credit', 0),
      jsonb_build_object('account_code', _cash, 'debit', 0, 'credit', _direct)), 'Delivery and order costs ' || _o.order_no);
  end if;
  if _heat > 0 then
    perform public.sales_post(_order, 'heat', _step::text, _o.order_date, jsonb_build_array(
      jsonb_build_object('account_code', '5110', 'debit', _heat, 'credit', 0),
      jsonb_build_object('account_code', '2050', 'debit', 0, 'credit', _heat)), 'Heat press ' || _o.order_no);
  end if;
  if _comm > 0 then
    perform public.sales_post(_order, 'commission', _step::text, _o.order_date, jsonb_build_array(
      jsonb_build_object('account_code', '5200', 'debit', _comm, 'credit', 0),
      jsonb_build_object('account_code', case when _person.kind = 'owner' then '2210' else '2200' end, 'debit', 0, 'credit', _comm)),
      'Commission ' || _person.person_code || ' ' || _o.order_no);
    select entry_id into _entry from public.sales_order_ledger
     where order_id = _order and kind = 'commission' and ref = _step::text and not reversed;
    insert into public.commission_entries (person_id, entry_type, entry_date, order_id, base_amount, amount, ledger_entry_id, note, rate)
    values (_person.id, 'accrual', _o.order_date, _order,
            case when _person.method = 'sales_percent' then _subtotal - _o.discount else _gp end, _comm, _entry,
            'Order ' || _o.order_no, _person.rate);
  end if;

  insert into public.sales_order_state (order_id, signature, step) values (_order, _sig, _step)
  on conflict (order_id) do update set signature = excluded.signature, step = excluded.step;
end $$;
revoke execute on function public.sales_order_resync(uuid) from public, anon, authenticated;

-- Takes back the live commission accrual of an order (its journal is reversed by sales_reverse_kind).
create or replace function public.sales_commission_reverse(_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare _a record;
begin
  for _a in select a.* from public.commission_entries a
             where a.order_id = _order and a.entry_type = 'accrual'
               and not exists (select 1 from public.commission_entries r where r.reverses_id = a.id) loop
    insert into public.commission_entries (person_id, entry_type, entry_date, order_id, base_amount, amount, note, reverses_id, rate)
    values (_a.person_id, 'reversal', current_date, _order, _a.base_amount, _a.amount, 'Order changed from Delivered', _a.id, _a.rate);
  end loop;
end $$;
revoke execute on function public.sales_commission_reverse(uuid) from public, anon, authenticated;

-- The delete trigger must also take back the new kinds.
create or replace function public.sales_orders_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.sales_reverse_kind(old.id, array['sale','cogs','packaging','direct','dtf','heat','commission','payment'], 'delete');
    perform public.sales_commission_reverse(old.id);
    delete from public.sales_order_state where order_id = old.id;
    return old;
  end if;
  perform public.sales_order_resync(new.id);
  return new;
end $$;

drop trigger if exists sales_dtf_sync_trg on public.sales_order_dtf;
create trigger sales_dtf_sync_trg after insert or update of dtf_type_id, qty or delete on public.sales_order_dtf
  for each row execute function public.sales_children_sync();

-- ---------------------------------------------------------------------------
-- 6. One profit calculation for every screen
-- ---------------------------------------------------------------------------
-- Delivered orders use the costs and commission already posted. Other orders show an estimate
-- at today's average cost (is_estimate = true); nothing is posted for them.
create or replace view public.sales_order_profit with (security_invoker = true) as
select
  o.id as order_id,
  o.order_no,
  o.status,
  o.commission_person_id,
  o.commission_person_code,
  o.commission_person_name,
  (o.status <> 'Delivered') as is_estimate,
  (coalesce(i.subtotal, 0) - o.discount)::numeric(14,2) as net_product_sales,
  o.delivery_charge::numeric(14,2) as delivery_income,
  c.cogs::numeric(14,2) as cogs,
  ((coalesce(i.subtotal, 0) - o.discount) - c.cogs)::numeric(14,2) as gross_profit,
  cm.rate as commission_rate,
  cm.amount::numeric(14,2) as commission_amount,
  o.heat_press_cost::numeric(14,2) as heat_press_cost,
  o.heat_press_qty,
  (pk.cost + dt.cost)::numeric(14,2) as material_costs,
  (o.courier_cost + o.design_cost + o.boosting_cost + o.other_cost)::numeric(14,2) as other_direct_costs,
  (((coalesce(i.subtotal, 0) - o.discount) - c.cogs) + o.delivery_charge
     - cm.amount - o.heat_press_cost - pk.cost - dt.cost
     - (o.courier_cost + o.design_cost + o.boosting_cost + o.other_cost))::numeric(14,2) as net_profit
from public.sales_orders o
left join (select order_id, sum(qty * unit_price) subtotal from public.sales_order_items group by order_id) i on i.order_id = o.id
cross join lateral (
  select coalesce(sum(it.qty * coalesce(
      case when o.status = 'Delivered' then it.cost_per_piece end,
      (select case when coalesce(sum(p.pieces), 0) > 0 then sum(p.amount) / sum(p.pieces) else 0 end
         from public.inventory_purchases p where p.product_name = it.product_name)
    )), 0) as cogs
  from public.sales_order_items it where it.order_id = o.id) c
cross join lateral (
  select coalesce(sum(x.qty * coalesce(
      case when o.status = 'Delivered' then x.unit_cost end,
      public.supplies_average_cost(x.item))), 0) as cost
  from public.sales_order_packaging x where x.order_id = o.id) pk
cross join lateral (
  select coalesce(sum(x.qty * coalesce(
      case when o.status = 'Delivered' then x.unit_cost end,
      public.dtf_average_cost(x.dtf_type_id))), 0) as cost
  from public.sales_order_dtf x where x.order_id = o.id) dt
cross join lateral (
  select
    case when o.status = 'Delivered' then
      coalesce((select sum(case a.entry_type when 'accrual' then a.amount else -a.amount end)
                  from public.commission_entries a
                 where a.order_id = o.id and a.entry_type in ('accrual', 'reversal')), 0)
    when p.id is null or not p.active then 0
    when p.method = 'fixed_per_order' then p.fixed_amount
    when p.method = 'sales_percent' then round(greatest(coalesce(i.subtotal, 0) - o.discount, 0) * p.rate, 2)
    else round(greatest((coalesce(i.subtotal, 0) - o.discount) - c.cogs, 0) * p.rate, 2) end as amount,
    p.rate as rate
  from (select 1) one
  left join public.commission_people p on p.id = o.commission_person_id) cm;
grant select on public.sales_order_profit to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Fund transfers and payable settlement
-- ---------------------------------------------------------------------------
create table if not exists public.fund_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_date date not null,
  from_code text not null references public.ledger_accounts(code),
  to_code text not null references public.ledger_accounts(code),
  amount numeric(14,2) not null check (amount > 0),
  note text,
  entry_id uuid references public.ledger_entries(id),
  reversed boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_code <> to_code)
);

create or replace function public.record_fund_transfer(_from text, _to text, _amount numeric, _date date, _note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); _bal numeric; _entry uuid;
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if _amount is null or _amount <= 0 then raise exception 'a transfer must be more than zero'; end if;
  if _from = _to then raise exception 'choose two different accounts'; end if;
  if _from not in ('1000','1010','1020','1030','1040') or _to not in ('1000','1010','1020','1030','1040') then
    raise exception 'transfers are between cash, bank and wallet accounts';
  end if;
  select coalesce(sum(debit - credit), 0) into _bal from public.ledger_lines where account_code = _from;
  if _amount > _bal then raise exception 'only % is available in the source account', _bal; end if;
  insert into public.fund_transfers (id, transfer_date, from_code, to_code, amount, note)
  values (_id, _date, _from, _to, _amount, _note);
  _entry := public.post_journal('fund-transfer:' || _id::text, _date, 'transfer', _id::text,
    coalesce('Fund transfer: ' || nullif(btrim(_note), ''), 'Fund transfer'),
    jsonb_build_array(
      jsonb_build_object('account_code', _to, 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', _from, 'debit', 0, 'credit', _amount)));
  update public.fund_transfers set entry_id = _entry where id = _id;
  return _id;
end $$;

-- A wrong transfer is reversed, never deleted.
create or replace function public.reverse_fund_transfer(_id uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare _t public.fund_transfers;
begin
  if not public.acting_as_admin() then raise exception 'only an administrator can reverse a transfer' using errcode = 'insufficient_privilege'; end if;
  if _reason is null or btrim(_reason) = '' then raise exception 'a reason is required'; end if;
  select * into _t from public.fund_transfers where id = _id;
  if not found then raise exception 'transfer not found'; end if;
  if _t.reversed then return; end if;
  perform public.post_journal_internal('fund-transfer-reverse:' || _id::text, current_date, 'reversal', _id::text,
    'Reversal of transfer: ' || _reason,
    jsonb_build_array(
      jsonb_build_object('account_code', _t.from_code, 'debit', _t.amount, 'credit', 0),
      jsonb_build_object('account_code', _t.to_code, 'debit', 0, 'credit', _t.amount)), _t.entry_id);
  update public.fund_transfers set reversed = true where id = _id;
end $$;

create table if not exists public.payable_payments (
  id uuid primary key default gen_random_uuid(),
  payable_code text not null check (payable_code in ('2000', '2010', '2050')),
  paid_on date not null,
  amount numeric(14,2) not null check (amount > 0),
  account_code text not null references public.ledger_accounts(code),
  party text,
  note text,
  entry_id uuid references public.ledger_entries(id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Pays supplier (2000), asset (2010) or expense (2050) payables from a wallet. Never an expense: Dr payable, Cr wallet.
create or replace function public.settle_payable(_payable text, _amount numeric, _paid_on date, _account text,
  _party text, _note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); _owed numeric; _bal numeric; _entry uuid;
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if _payable not in ('2000', '2010', '2050') then raise exception 'unknown payable %', _payable; end if;
  if _account not in ('1000','1010','1020','1030','1040') then raise exception 'pay from a cash, bank or wallet account'; end if;
  if _amount is null or _amount <= 0 then raise exception 'the amount must be more than zero'; end if;
  select coalesce(sum(credit - debit), 0) into _owed from public.ledger_lines where account_code = _payable;
  if _amount > _owed then raise exception 'only % is outstanding on this payable', _owed; end if;
  select coalesce(sum(debit - credit), 0) into _bal from public.ledger_lines where account_code = _account;
  if _amount > _bal then raise exception 'only % is available in the paying account', _bal; end if;
  insert into public.payable_payments (id, payable_code, paid_on, amount, account_code, party, note)
  values (_id, _payable, _paid_on, _amount, _account, _party, _note);
  _entry := public.post_journal('payable-payment:' || _id::text, _paid_on, 'payable_payment', _id::text,
    'Payable paid' || coalesce(': ' || nullif(btrim(_party), ''), ''),
    jsonb_build_array(
      jsonb_build_object('account_code', _payable, 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', _account, 'debit', 0, 'credit', _amount)));
  update public.payable_payments set entry_id = _entry where id = _id;
  return _id;
end $$;

-- ---------------------------------------------------------------------------
-- 7b. Fixed assets: an asset purchase creates its register row; a manual register entry posts no cash
-- ---------------------------------------------------------------------------
create sequence if not exists public.fixed_asset_seq;
alter table public.fixed_assets add column if not exists purchase_id uuid;
alter table public.fixed_assets add column if not exists ledger_entry_id uuid references public.ledger_entries(id);
create unique index if not exists fixed_assets_one_per_purchase on public.fixed_assets (purchase_id) where purchase_id is not null;

-- Asset purchase -> register row (straight line, 5 years, no salvage: change them on the Assets page).
create or replace function public.asset_purchase_register() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.fixed_assets where purchase_id = old.id;
    return old;
  end if;
  if tg_op = 'INSERT' then
    insert into public.fixed_assets (asset_code, name, purchase_date, original_cost, quantity, payment_account,
                                     depreciation_method, useful_life_years, purchase_id, note)
    values ('FA-' || lpad(nextval('public.fixed_asset_seq')::text, 4, '0'), new.item, new.purchase_date,
            round(new.qty * new.rate, 2), case when new.qty > 0 then new.qty else 1 end, new.paid_from,
            'straight_line', 5, new.id, 'Created from an asset purchase')
    on conflict do nothing;
  else
    update public.fixed_assets
       set name = new.item, purchase_date = new.purchase_date, original_cost = round(new.qty * new.rate, 2),
           quantity = case when new.qty > 0 then new.qty else 1 end, payment_account = new.paid_from
     where purchase_id = new.id and accumulated_depreciation = 0;
  end if;
  return new;
end $$;
revoke execute on function public.asset_purchase_register() from public, anon, authenticated;
drop trigger if exists asset_purchases_register on public.asset_purchases;
create trigger asset_purchases_register after insert or update or delete on public.asset_purchases
  for each row execute function public.asset_purchase_register();

-- Manual register entry (no purchase behind it): Dr 1300 Fixed Assets, Cr 3200 opening equity. No cash, no payable.
create or replace function public.fixed_asset_manual_ledger() returns trigger
language plpgsql security definer set search_path = public as $$
declare _entry uuid;
begin
  if tg_op = 'DELETE' then
    if old.purchase_id is null and old.ledger_entry_id is not null then
      perform public.post_journal_internal('fixed-asset-reverse:' || old.id::text || ':del', current_date, 'reversal', old.id::text,
        'Reversal of deleted asset entry',
        (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
           from public.ledger_lines where entry_id = old.ledger_entry_id), old.ledger_entry_id);
    end if;
    return old;
  end if;
  if new.purchase_id is not null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.original_cost is not distinct from old.original_cost and new.ledger_entry_id is not distinct from old.ledger_entry_id then
      return new;
    end if;
    if old.ledger_entry_id is not null and new.ledger_entry_id is not distinct from old.ledger_entry_id then
      perform public.post_journal_internal('fixed-asset-reverse:' || old.id::text || ':' || md5(old.original_cost::text || coalesce(old.ledger_entry_id::text, '')),
        current_date, 'reversal', old.id::text, 'Correction of asset entry',
        (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
           from public.ledger_lines where entry_id = old.ledger_entry_id), old.ledger_entry_id);
    else
      return new;
    end if;
  end if;
  if new.original_cost > 0 then
    _entry := public.post_journal_internal('fixed-asset:' || new.id::text || ':' || md5(new.original_cost::text || clock_timestamp()::text),
      new.purchase_date, 'asset_opening', new.id::text, 'Asset register entry ' || new.asset_code,
      jsonb_build_array(
        jsonb_build_object('account_code', '1300', 'debit', new.original_cost, 'credit', 0),
        jsonb_build_object('account_code', '3200', 'debit', 0, 'credit', new.original_cost)), null);
    update public.fixed_assets set ledger_entry_id = _entry where id = new.id;
  end if;
  return new;
end $$;
revoke execute on function public.fixed_asset_manual_ledger() from public, anon, authenticated;
drop trigger if exists fixed_assets_manual_ledger on public.fixed_assets;
create trigger fixed_assets_manual_ledger after insert or update of original_cost or delete on public.fixed_assets
  for each row execute function public.fixed_asset_manual_ledger();

-- ---------------------------------------------------------------------------
-- 8. Access
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['dtf_adjustments', 'fund_transfers', 'payable_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "team select" on public.%I', t);
    execute format('create policy "team select" on public.%I for select to authenticated using ((select public.is_member((select auth.uid()))))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  -- Orders: members write DTF lines the same way they write packaging lines.
  alter table public.sales_order_dtf enable row level security;
  drop policy if exists "team select" on public.sales_order_dtf;
  create policy "team select" on public.sales_order_dtf for select to authenticated using ((select public.is_member((select auth.uid()))));
  drop policy if exists "team insert" on public.sales_order_dtf;
  create policy "team insert" on public.sales_order_dtf for insert to authenticated with check ((select public.is_member((select auth.uid()))));
  drop policy if exists "team update" on public.sales_order_dtf;
  create policy "team update" on public.sales_order_dtf for update to authenticated using ((select public.is_member((select auth.uid())))) with check ((select public.is_member((select auth.uid()))));
  drop policy if exists "admin delete" on public.sales_order_dtf;
  create policy "admin delete" on public.sales_order_dtf for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
  grant select, insert, update, delete on public.sales_order_dtf to authenticated;
  grant all on public.sales_order_dtf to service_role;
end $$;

grant select on public.dtf_stock to authenticated;

revoke execute on function public.dtf_adjust(uuid, date, integer, numeric, boolean, text) from public, anon;
grant execute on function public.dtf_adjust(uuid, date, integer, numeric, boolean, text) to authenticated, service_role;
revoke execute on function public.dtf_average_cost(uuid) from public, anon;
grant execute on function public.dtf_average_cost(uuid) to authenticated, service_role;
revoke execute on function public.record_fund_transfer(text, text, numeric, date, text) from public, anon;
grant execute on function public.record_fund_transfer(text, text, numeric, date, text) to authenticated, service_role;
revoke execute on function public.reverse_fund_transfer(uuid, text) from public, anon;
grant execute on function public.reverse_fund_transfer(uuid, text) to authenticated, service_role;
revoke execute on function public.settle_payable(text, numeric, date, text, text, text) from public, anon;
grant execute on function public.settle_payable(text, numeric, date, text, text, text) to authenticated, service_role;
revoke execute on function public.commission_accrue(uuid, date, numeric, uuid, text) from public, anon;
grant execute on function public.commission_accrue(uuid, date, numeric, uuid, text) to authenticated, service_role;

-- Adding a commission person generates its ID from this sequence, so the signed-in user needs it.
grant usage, select on sequence public.commission_person_seq to authenticated, service_role;

-- Remove a commission person. Deleted when they have no history; otherwise
-- deactivated (kept for the ledger trail, hidden from the order search).
-- A person with an outstanding balance cannot be removed until paid.
create or replace function public.commission_remove_person(_person uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  _bal numeric;
  _used boolean;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can remove a commission person';
  end if;
  select coalesce(outstanding, 0) into _bal from public.commission_balances where person_id = _person;
  if _bal is null then raise exception 'Commission person not found'; end if;
  if abs(_bal) > 0.004 then
    raise exception 'This person is still owed %. Pay out the commission first.', _bal;
  end if;
  _used := exists (select 1 from public.commission_entries where person_id = _person)
        or exists (select 1 from public.sales_orders where commission_person_id = _person);
  if _used then
    update public.commission_people set active = false where id = _person;
    return 'deactivated';
  end if;
  delete from public.commission_people where id = _person;
  return 'deleted';
end $$;
revoke execute on function public.commission_remove_person(uuid) from public, anon;
grant execute on function public.commission_remove_person(uuid) to authenticated, service_role;
