-- Edgy Outfit V3 / part 2: stock (Products, Accessories, DTF), Assets, Payables, Old/New entries.

-- ---------- payables ----------
create table public.payables (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  party_type text not null default 'supplier' check (party_type in ('supplier','person','other')),
  supplier_id uuid references public.suppliers(id),
  party_name text not null,
  kind text not null check (kind in ('purchase','loan','expense','other')),
  reason text, amount numeric not null check (amount > 0),
  payable_date date not null default current_date, due_date date,
  ref_type text, ref_id uuid, note text,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now());
create index payables_ref_idx on public.payables (ref_type, ref_id);
create table public.payable_payments (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  payable_id uuid not null references public.payables(id),
  wallet_id uuid not null references public.wallets(id),
  amount numeric not null check (amount > 0), pay_date date not null default current_date, note text,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now());

create or replace view public.payables_summary with (security_invoker = true) as
select p.*, coalesce(pp.paid,0) as repaid, p.amount - coalesce(pp.paid,0) as remaining,
  case when p.voided_at is not null then 'Void'
       when p.amount - coalesce(pp.paid,0) <= 0 then 'Paid'
       when coalesce(pp.paid,0) > 0 then 'Part-paid' else 'Unpaid' end as status
from public.payables p
left join lateral (select sum(amount) as paid from public.payable_payments x where x.payable_id = p.id and x.voided_at is null) pp on true;

-- Create a payable for an unpaid amount. Internal.
create or replace function public.pb_create(_kind text, _supplier uuid, _party text, _amount numeric, _date date, _reason text, _ref_type text, _ref_id uuid, _due date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid; _name text := nullif(trim(coalesce(_party,'')),'');
begin
  if _supplier is not null then select name into _name from public.suppliers where id = _supplier; end if;
  if _name is null then raise exception 'Name the supplier or person who is owed the unpaid amount'; end if;
  insert into public.payables (txn_no, party_type, supplier_id, party_name, kind, reason, amount, payable_date, due_date, ref_type, ref_id)
  values (public.next_txn_id('PYB'), case when _supplier is null then 'person' else 'supplier' end, _supplier, _name, _kind, _reason, _amount, coalesce(_date,current_date), _due, _ref_type, _ref_id)
  returning id into _id;
  return _id;
end $$;

-- Settle a purchase-like record: pay part now from a wallet, the rest becomes a payable. Internal.
create or replace function public.settle_purchase(_ref_type text, _ref_id uuid, _total numeric, _paid numeric, _wallet uuid,
  _supplier uuid, _party text, _date date, _reason text, _kind text, _wallet_kind text)
returns void language plpgsql security definer set search_path = public as $$
declare _unpaid numeric;
begin
  if _paid < 0 or _paid > _total then raise exception 'Amount paid must be between 0 and the total (%).', _total; end if;
  _unpaid := _total - _paid;
  if _paid > 0 then
    perform public.wt_post(_wallet, 'out', _paid, _wallet_kind, _date, _reason, _ref_type, _ref_id, 'WT');
  end if;
  if _unpaid > 0 then
    perform public.pb_create(_kind, _supplier, _party, _unpaid, _date, _reason, _ref_type, _ref_id);
  end if;
end $$;

-- Void the payable that belongs to a record. Refuses if any repayment is still active.
create or replace function public.pb_void_ref(_ref_type text, _ref_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  for p in select * from public.payables where ref_type = _ref_type and ref_id = _ref_id and voided_at is null loop
    if exists (select 1 from public.payable_payments where payable_id = p.id and voided_at is null) then
      raise exception 'Void the repayments of payable % first', p.txn_no;
    end if;
    update public.payables set voided_at = now() where id = p.id;
  end loop;
end $$;
revoke execute on function public.pb_create(text,uuid,text,numeric,date,text,text,uuid,date), public.settle_purchase(text,uuid,numeric,numeric,uuid,uuid,text,date,text,text,text), public.pb_void_ref(text,uuid) from public, anon, authenticated;

-- ---------- stock ----------
create table public.stock_items (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module in ('product','accessory','dtf')),
  sku text, name text not null, category text, unit text not null default 'pcs',
  selling_price numeric not null default 0 check (selling_price >= 0),
  low_stock_level numeric, image_path text, note text,
  is_active boolean not null default true, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index stock_items_name_uidx on public.stock_items (module, lower(trim(name)));
create unique index stock_items_sku_uidx on public.stock_items (module, lower(trim(sku))) where sku is not null and trim(sku) <> '';

create table public.stock_entries (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  item_id uuid not null references public.stock_items(id),
  entry_type text not null check (entry_type in ('old','new')),
  qty numeric not null check (qty > 0), unit_cost numeric not null check (unit_cost >= 0),
  total_cost numeric not null, paid_amount numeric not null default 0, unpaid_amount numeric not null default 0,
  wallet_id uuid references public.wallets(id), supplier_id uuid references public.suppliers(id),
  entry_date date not null default current_date, note text,
  voided_at timestamptz, archived_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());

create table public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.stock_items(id),
  move_type text not null check (move_type in ('old','new','sale','return','adjust','reversal')),
  qty numeric not null, value numeric not null,   -- signed
  move_date date not null default current_date,
  ref_type text, ref_id uuid, note text,
  reverses uuid references public.stock_moves(id),
  created_by uuid default auth.uid(), created_at timestamptz not null default now());
create unique index stock_moves_one_reversal on public.stock_moves (reverses) where reverses is not null;
create index stock_moves_item_idx on public.stock_moves (item_id);
create index stock_moves_ref_idx on public.stock_moves (ref_type, ref_id);

create or replace function public.stock_moves_append_only() returns trigger language plpgsql as $$
begin raise exception 'Stock movements are append-only: record a reversal instead'; end $$;
create trigger stock_moves_no_change before update or delete on public.stock_moves
  for each row execute function public.stock_moves_append_only();

create or replace view public.stock_item_summary with (security_invoker = true) as
select i.*, coalesce(m.qty,0) as qty_on_hand, coalesce(m.value,0) as stock_value,
  case when coalesce(m.qty,0) > 0 then round(m.value / m.qty, 4) else 0 end as avg_cost,
  coalesce(m.old_qty,0) as qty_old_added, coalesce(m.new_qty,0) as qty_new_added, coalesce(m.sold_qty,0) as qty_used,
  (coalesce(m.qty,0) <= coalesce(i.low_stock_level, (select low_stock_default from public.business_settings where id = 1))) as is_low
from public.stock_items i
left join lateral (select sum(qty) as qty, sum(value) as value,
   sum(qty) filter (where move_type = 'old') as old_qty, sum(qty) filter (where move_type = 'new') as new_qty,
   -sum(qty) filter (where move_type in ('sale','return')) as sold_qty
  from public.stock_moves s where s.item_id = i.id) m on true;

create or replace function public.stock_qty_value(_item uuid, out q_on_hand numeric, out q_value numeric)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(qty),0), coalesce(sum(value),0) from public.stock_moves where item_id = _item $$;
revoke execute on function public.stock_qty_value(uuid) from public, anon, authenticated;

-- Add a move. Internal.
create or replace function public.sm_post(_item uuid, _type text, _qty numeric, _value numeric, _date date, _ref_type text, _ref_id uuid, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  insert into public.stock_moves (item_id, move_type, qty, value, move_date, ref_type, ref_id, note)
  values (_item, _type, _qty, _value, coalesce(_date,current_date), _ref_type, _ref_id, _note) returning id into _id;
  return _id;
end $$;

-- Reverse all live moves of a record. Refuses when that would make stock negative.
create or replace function public.sm_reverse_ref(_ref_type text, _ref_id uuid, _reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare m record; n int := 0; q numeric; v numeric;
begin
  for m in select * from public.stock_moves x where x.ref_type = _ref_type and x.ref_id = _ref_id and x.reverses is null
     and x.move_type <> 'reversal' and not exists (select 1 from public.stock_moves r where r.reverses = x.id) loop
    select q_on_hand, q_value into q, v from public.stock_qty_value(m.item_id);
    if q - m.qty < 0 then
      raise exception 'Cannot reverse: "%" stock was already used (on hand %, would become %)', (select name from public.stock_items where id = m.item_id), q, q - m.qty;
    end if;
    insert into public.stock_moves (item_id, move_type, qty, value, move_date, ref_type, ref_id, note, reverses)
    values (m.item_id, 'reversal', -m.qty, -m.value, current_date, m.ref_type, m.ref_id, coalesce(_reason,'Reversal'), m.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.sm_post(uuid,text,numeric,numeric,date,text,uuid,text), public.sm_reverse_ref(text,uuid,text) from public, anon, authenticated;

-- OLD (existing) or NEW (purchase) stock entry.
create or replace function public.post_stock_entry(_item uuid, _type text, _qty numeric, _unit_cost numeric, _date date, _note text,
  _supplier uuid default null, _supplier_name text default null, _wallet uuid default null, _paid numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); _total numeric; _p numeric; it record;
begin
  perform public.require_member();
  select * into it from public.stock_items where id = _item;
  if not found then raise exception 'Choose an item'; end if;
  if _type not in ('old','new') then raise exception 'Entry must be OLD (existing) or NEW (purchase)'; end if;
  if _qty is null or _qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
  if _unit_cost is null or _unit_cost < 0 then raise exception 'Cost cannot be negative'; end if;
  _total := round(_qty * _unit_cost, 2);
  if _type = 'old' then _p := 0; else _p := coalesce(_paid, _total); end if;
  insert into public.stock_entries (id, txn_no, item_id, entry_type, qty, unit_cost, total_cost, paid_amount, unpaid_amount, wallet_id, supplier_id, entry_date, note)
  values (_id, public.next_txn_id('STK'), _item, _type, _qty, _unit_cost, _total, _p, case when _type='old' then 0 else _total - _p end,
          case when _p > 0 then _wallet end, _supplier, coalesce(_date,current_date), _note);
  perform public.sm_post(_item, _type, _qty, _total, _date, 'stock_entry', _id, _note);
  if _type = 'new' then
    perform public.settle_purchase('stock_entry', _id, _total, _p, _wallet, _supplier, _supplier_name, _date,
      'Stock purchase: ' || it.name, 'purchase', 'purchase_payment');
  end if;
  return _id;
end $$;

create or replace function public.void_stock_entry(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.stock_entries where id = _id and voided_at is null) then raise exception 'Entry not found or already void'; end if;
  perform public.pb_void_ref('stock_entry', _id);
  perform public.sm_reverse_ref('stock_entry', _id, _reason);
  perform public.wt_reverse_ref('stock_entry', _id, _reason);
  update public.stock_entries set voided_at = now() where id = _id;
end $$;

-- Edit = reverse old effects, then apply corrected values, in one transaction.
create or replace function public.edit_stock_entry(_id uuid, _item uuid, _type text, _qty numeric, _unit_cost numeric, _date date, _note text,
  _supplier uuid default null, _supplier_name text default null, _wallet uuid default null, _paid numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.void_stock_entry(_id, 'Edited');
  return public.post_stock_entry(_item, _type, _qty, _unit_cost, _date, _note, _supplier, _supplier_name, _wallet, _paid);
end $$;

-- Stock-count correction (admin). Positive adds at a cost, negative removes at average cost.
create or replace function public.adjust_stock(_item uuid, _qty_delta numeric, _reason text, _unit_cost numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare q numeric; v numeric; _val numeric;
begin
  perform public.require_admin();
  if _qty_delta is null or _qty_delta = 0 then raise exception 'Adjustment cannot be zero'; end if;
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'A reason is required'; end if;
  select q_on_hand, q_value into q, v from public.stock_qty_value(_item);
  if _qty_delta < 0 then
    if q + _qty_delta < 0 then raise exception 'Stock would become negative'; end if;
    _val := _qty_delta * case when q > 0 then v / q else 0 end;
  else _val := _qty_delta * coalesce(_unit_cost, case when q > 0 then v / q else 0 end);
  end if;
  return public.sm_post(_item, 'adjust', _qty_delta, _val, current_date, 'adjustment', null, _reason);
end $$;

-- ---------- assets (no depreciation) ----------
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  name text not null, category text, entry_type text not null check (entry_type in ('old','new')),
  value numeric not null check (value >= 0),
  paid_amount numeric not null default 0, unpaid_amount numeric not null default 0,
  wallet_id uuid references public.wallets(id), supplier_id uuid references public.suppliers(id),
  entry_date date not null default current_date, note text,
  voided_at timestamptz, archived_at timestamptz,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());

create or replace function public.post_asset(_name text, _category text, _type text, _value numeric, _date date, _note text,
  _supplier uuid default null, _supplier_name text default null, _wallet uuid default null, _paid numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); _p numeric;
begin
  perform public.require_member();
  if length(trim(coalesce(_name,''))) = 0 then raise exception 'Asset name is required'; end if;
  if _type not in ('old','new') then raise exception 'Entry must be OLD (existing) or NEW (purchase)'; end if;
  if _value is null or _value < 0 then raise exception 'Value cannot be negative'; end if;
  if _type = 'old' then _p := 0; else _p := coalesce(_paid, _value); end if;
  insert into public.assets (id, txn_no, name, category, entry_type, value, paid_amount, unpaid_amount, wallet_id, supplier_id, entry_date, note)
  values (_id, public.next_txn_id('AST'), trim(_name), _category, _type, _value, _p, case when _type='old' then 0 else _value - _p end,
          case when _p > 0 then _wallet end, _supplier, coalesce(_date,current_date), _note);
  if _type = 'new' and _value > 0 then
    perform public.settle_purchase('asset', _id, _value, _p, _wallet, _supplier, _supplier_name, _date, 'Asset purchase: ' || trim(_name), 'purchase', 'asset_payment');
  end if;
  return _id;
end $$;
create or replace function public.void_asset(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.assets where id = _id and voided_at is null) then raise exception 'Asset not found or already void'; end if;
  perform public.pb_void_ref('asset', _id);
  perform public.wt_reverse_ref('asset', _id, _reason);
  update public.assets set voided_at = now() where id = _id;
end $$;
create or replace function public.edit_asset(_id uuid, _name text, _category text, _type text, _value numeric, _date date, _note text,
  _supplier uuid default null, _supplier_name text default null, _wallet uuid default null, _paid numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.void_asset(_id, 'Edited');
  return public.post_asset(_name, _category, _type, _value, _date, _note, _supplier, _supplier_name, _wallet, _paid);
end $$;

-- ---------- payables: loans, other liabilities, repayments ----------
create or replace function public.record_loan(_party text, _amount numeric, _wallet uuid, _date date, _reason text, _due date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  perform public.require_admin();
  if length(trim(coalesce(_party,''))) = 0 then raise exception 'Name the person who gave the money'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  _id := public.pb_create('loan', null, _party, _amount, _date, coalesce(_reason,'Loan / cash received'), 'loan', null, _due);
  update public.payables set ref_id = _id where id = _id;
  perform public.wt_post(_wallet, 'in', _amount, 'loan_received', _date, coalesce(_reason,'Loan / cash received'), 'loan', _id);
  return _id;
end $$;

create or replace function public.add_payable(_party text, _supplier uuid, _amount numeric, _date date, _reason text, _due date default null)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.require_member();
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  return public.pb_create('other', _supplier, _party, _amount, _date, _reason, 'manual', null, _due);
end $$;

create or replace function public.repay_payable(_payable uuid, _wallet uuid, _amount numeric, _date date, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p record; _id uuid := gen_random_uuid(); _rem numeric;
begin
  perform public.require_member();
  select * into p from public.payables_summary where id = _payable;
  if not found or p.voided_at is not null then raise exception 'Payable not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _amount > p.remaining then raise exception 'Repayment (%) is more than the remaining payable (%)', _amount, p.remaining; end if;
  insert into public.payable_payments (id, txn_no, payable_id, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('PPY'), _payable, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, 'out', _amount, 'payable_repayment', _date, coalesce(_note, 'Repayment to ' || p.party_name), 'payable_payment', _id);
  return _id;
end $$;

create or replace function public.void_payable_payment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.payable_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('payable_payment', _id, _reason);
  update public.payable_payments set voided_at = now() where id = _id;
end $$;

create or replace function public.void_payable(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  perform public.require_admin();
  select * into p from public.payables where id = _id and voided_at is null;
  if not found then raise exception 'Payable not found or already void'; end if;
  if p.kind in ('purchase','expense') then raise exception 'Void the purchase or expense that created this payable instead'; end if;
  if exists (select 1 from public.payable_payments where payable_id = _id and voided_at is null) then raise exception 'Void its repayments first'; end if;
  if p.kind = 'loan' then perform public.wt_reverse_ref('loan', _id, _reason); end if;
  update public.payables set voided_at = now() where id = _id;
end $$;
