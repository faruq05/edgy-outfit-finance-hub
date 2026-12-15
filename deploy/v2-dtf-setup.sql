-- Edgy Outfit V2: DTF inventory and sales.
-- Run once in the Supabase SQL editor, after deploy/new-supabase-setup.sql, deploy/v2-ledger-setup.sql
-- and deploy/v2-assets-setup.sql. Safe to re-run.
--
-- Rules enforced here:
--   * Sizes/types are admin-defined rows, not a fixed list.
--   * Stock is counted in pieces entered by the user. Meters never convert to pieces.
--   * A batch's line values must add up to the batch's total purchase amount, so inventory and cash agree.
--   * Usage and direct sales are posted only through functions, which check stock and post one balanced journal each.
--   * Remaining quantity and value come from these records, never from a stored running balance.

create table if not exists public.dtf_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.dtf_batches (
  id uuid primary key default gen_random_uuid(),
  batch_code text not null unique,
  purchase_date date not null,
  total_meters numeric(12,2) not null default 0 check (total_meters >= 0),
  total_amount numeric(14,2) not null check (total_amount >= 0),
  credit_account text not null references public.ledger_accounts(code),
  is_opening boolean not null default false,
  supplier text,
  note text,
  ledger_entry_id uuid references public.ledger_entries(id),
  created_at timestamptz not null default now()
);

create table if not exists public.dtf_batch_lines (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.dtf_batches(id) on delete restrict,
  dtf_type_id uuid not null references public.dtf_types(id),
  quantity integer not null check (quantity >= 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  unique (batch_id, dtf_type_id)
);

create table if not exists public.dtf_usage (
  id uuid primary key default gen_random_uuid(),
  usage_date date not null,
  dtf_type_id uuid not null references public.dtf_types(id),
  quantity integer not null check (quantity > 0),
  cost_per_piece numeric(14,2) not null check (cost_per_piece >= 0),
  cost_amount numeric(14,2) not null check (cost_amount >= 0),
  production_ref text,
  ledger_entry_id uuid references public.ledger_entries(id),
  created_at timestamptz not null default now()
);

create table if not exists public.dtf_sales (
  id uuid primary key default gen_random_uuid(),
  sale_date date not null,
  customer text,
  dtf_type_id uuid not null references public.dtf_types(id),
  quantity integer not null check (quantity > 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  selling_price numeric(14,2) not null check (selling_price >= 0),
  revenue numeric(14,2) not null check (revenue >= 0),
  cogs numeric(14,2) not null check (cogs >= 0),
  paid boolean not null default true,
  paid_account text references public.ledger_accounts(code),
  ledger_entry_id uuid references public.ledger_entries(id),
  created_at timestamptz not null default now(),
  check (paid = false or paid_account is not null)
);

-- Remaining pieces and value per size/type: received − used − sold.
create or replace view public.dtf_stock with (security_invoker = true) as
select
  t.id as dtf_type_id,
  t.name,
  (coalesce(r.qty, 0) - coalesce(u.qty, 0) - coalesce(s.qty, 0))::integer as quantity,
  round(coalesce(r.val, 0) - coalesce(u.val, 0) - coalesce(s.val, 0), 2) as value
from public.dtf_types t
left join (select l.dtf_type_id, sum(l.quantity) qty, sum(l.quantity * l.unit_cost) val
           from public.dtf_batch_lines l group by l.dtf_type_id) r on r.dtf_type_id = t.id
left join (select dtf_type_id, sum(quantity) qty, sum(cost_amount) val
           from public.dtf_usage group by dtf_type_id) u on u.dtf_type_id = t.id
left join (select dtf_type_id, sum(quantity) qty, sum(cogs) val
           from public.dtf_sales group by dtf_type_id) s on s.dtf_type_id = t.id;

-- Records a DTF purchase batch and posts Dr DTF Inventory; Cr the paid-from or payable account.
-- _lines: [{"dtf_type_id": "...", "quantity": 100, "unit_cost": 50}, ...]
create or replace function public.record_dtf_batch(
  _batch_code text, _date date, _total_meters numeric, _total_amount numeric, _credit_account text,
  _is_opening boolean, _supplier text, _note text, _lines jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _id uuid := gen_random_uuid();
  _line jsonb;
  _sum numeric(14,2) := 0;
  _entry uuid;
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if _lines is null or jsonb_typeof(_lines) <> 'array' or jsonb_array_length(_lines) = 0 then
    raise exception 'a DTF batch needs at least one size/type line';
  end if;
  for _line in select value from jsonb_array_elements(_lines) loop
    _sum := _sum + round(coalesce((_line->>'quantity')::numeric, 0) * coalesce((_line->>'unit_cost')::numeric, 0), 2);
  end loop;
  if round(_sum, 2) <> round(_total_amount, 2) then
    raise exception 'batch lines add up to % but the batch total is %', _sum, _total_amount;
  end if;
  if not exists (select 1 from public.ledger_accounts where code = _credit_account and is_active) then
    raise exception 'unknown ledger account %', _credit_account;
  end if;

  insert into public.dtf_batches (id, batch_code, purchase_date, total_meters, total_amount, credit_account,
                                  is_opening, supplier, note)
  values (_id, _batch_code, _date, coalesce(_total_meters, 0), _total_amount, _credit_account,
          coalesce(_is_opening, false), _supplier, _note);

  insert into public.dtf_batch_lines (batch_id, dtf_type_id, quantity, unit_cost)
  select _id, (value->>'dtf_type_id')::uuid, (value->>'quantity')::integer, round((value->>'unit_cost')::numeric, 2)
  from jsonb_array_elements(_lines);

  if _total_amount > 0 then
    _entry := public.post_journal(
      'dtf-batch:' || _id::text, _date, 'dtf_purchase', _id::text,
      'DTF batch ' || _batch_code,
      jsonb_build_array(
        jsonb_build_object('account_code', '1210', 'debit', _total_amount, 'credit', 0),
        jsonb_build_object('account_code', _credit_account, 'debit', 0, 'credit', _total_amount)));
    update public.dtf_batches set ledger_entry_id = _entry where id = _id;
  end if;
  return _id;
end $$;

-- Remaining quantity and value for one size/type.
create or replace function public.dtf_remaining(_type uuid)
returns table(quantity integer, value numeric)
language sql stable security definer set search_path = public as $$
  select s.quantity, s.value from public.dtf_stock s where s.dtf_type_id = _type
$$;

-- Uses DTF in T-shirt production. Dr Production Cost (WIP); Cr DTF Inventory. Cost is posted once.
-- _cost_per_piece null means the current average cost for that size/type.
create or replace function public.post_dtf_usage(
  _type uuid, _quantity integer, _cost_per_piece numeric, _date date, _production_ref text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _id uuid := gen_random_uuid();
  _qty_left integer;
  _value_left numeric;
  _cpp numeric(14,2);
  _amount numeric(14,2);
  _entry uuid;
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if _quantity is null or _quantity <= 0 then raise exception 'quantity must be more than zero'; end if;
  select quantity, value into _qty_left, _value_left from public.dtf_remaining(_type);
  if _qty_left is null or _quantity > _qty_left then
    raise exception 'only % piece(s) left for this size/type', coalesce(_qty_left, 0);
  end if;
  _cpp := round(coalesce(_cost_per_piece, case when _qty_left > 0 then _value_left / _qty_left else 0 end), 2);
  _amount := round(_quantity * _cpp, 2);

  insert into public.dtf_usage (id, usage_date, dtf_type_id, quantity, cost_per_piece, cost_amount, production_ref)
  values (_id, _date, _type, _quantity, _cpp, _amount, _production_ref);

  if _amount > 0 then
    _entry := public.post_journal(
      'dtf-usage:' || _id::text, _date, 'dtf_usage', _id::text, 'DTF used in production',
      jsonb_build_array(
        jsonb_build_object('account_code', '1230', 'debit', _amount, 'credit', 0),
        jsonb_build_object('account_code', '1210', 'debit', 0, 'credit', _amount)));
    update public.dtf_usage set ledger_entry_id = _entry where id = _id;
  end if;
  return _id;
end $$;

-- Direct DTF sale. Revenue to Cash/Wallet or Receivable; COGS from DTF Inventory.
-- Dr Cash/Receivable (revenue); Cr DTF Sales Revenue; Dr DTF COGS; Cr DTF Inventory.
create or replace function public.post_dtf_sale(
  _type uuid, _quantity integer, _unit_cost numeric, _selling_price numeric, _date date,
  _customer text, _paid boolean, _paid_account text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _id uuid := gen_random_uuid();
  _qty_left integer;
  _value_left numeric;
  _cost numeric(14,2);
  _revenue numeric(14,2);
  _cogs numeric(14,2);
  _entry uuid;
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if _quantity is null or _quantity <= 0 then raise exception 'quantity must be more than zero'; end if;
  select quantity, value into _qty_left, _value_left from public.dtf_remaining(_type);
  if _qty_left is null or _quantity > _qty_left then
    raise exception 'only % piece(s) left for this size/type', coalesce(_qty_left, 0);
  end if;
  _cost := round(coalesce(_unit_cost, case when _qty_left > 0 then _value_left / _qty_left else 0 end), 2);
  _revenue := round(_quantity * _selling_price, 2);
  _cogs := round(_quantity * _cost, 2);
  if _paid is false and _paid_account is not null then
    raise exception 'an unpaid sale goes to receivables; do not choose a payment account';
  end if;
  if _paid is not false and _paid_account is null then
    raise exception 'choose the account the payment went into';
  end if;

  insert into public.dtf_sales (id, sale_date, customer, dtf_type_id, quantity, unit_cost, selling_price,
                                revenue, cogs, paid, paid_account)
  values (_id, _date, _customer, _type, _quantity, _cost, _selling_price, _revenue, _cogs,
          coalesce(_paid, true), case when coalesce(_paid, true) then _paid_account else null end);

  if _revenue > 0 or _cogs > 0 then
    _entry := public.post_journal(
      'dtf-sale:' || _id::text, _date, 'dtf_sale', _id::text, 'Direct DTF sale',
      jsonb_strip_nulls(jsonb_build_array(
        jsonb_build_object('account_code', case when coalesce(_paid, true) then _paid_account else '1100' end,
                           'debit', _revenue, 'credit', 0),
        jsonb_build_object('account_code', '4020', 'debit', 0, 'credit', _revenue),
        jsonb_build_object('account_code', '5010', 'debit', _cogs, 'credit', 0),
        jsonb_build_object('account_code', '1210', 'debit', 0, 'credit', _cogs))));
    update public.dtf_sales set ledger_entry_id = _entry where id = _id;
  end if;
  return _id;
end $$;

-- Access: members read everything; admins manage sizes/types; all postings go through the functions above.
alter table public.dtf_types enable row level security;
alter table public.dtf_batches enable row level security;
alter table public.dtf_batch_lines enable row level security;
alter table public.dtf_usage enable row level security;
alter table public.dtf_sales enable row level security;

do $$
declare t text;
begin
  foreach t in array array['dtf_types','dtf_batches','dtf_batch_lines','dtf_usage','dtf_sales'] loop
    execute format('drop policy if exists "team read" on public.%I', t);
    execute format('create policy "team read" on public.%I for select to authenticated using ((select public.is_member((select auth.uid()))))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

drop policy if exists "admin manage sizes" on public.dtf_types;
create policy "admin manage sizes" on public.dtf_types for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
grant insert, update, delete on public.dtf_types to authenticated;

grant select on public.dtf_stock to authenticated;

revoke execute on function public.record_dtf_batch(text, date, numeric, numeric, text, boolean, text, text, jsonb) from public, anon;
grant execute on function public.record_dtf_batch(text, date, numeric, numeric, text, boolean, text, text, jsonb) to authenticated, service_role;
revoke execute on function public.dtf_remaining(uuid) from public, anon;
grant execute on function public.dtf_remaining(uuid) to authenticated, service_role;
revoke execute on function public.post_dtf_usage(uuid, integer, numeric, date, text) from public, anon;
grant execute on function public.post_dtf_usage(uuid, integer, numeric, date, text) to authenticated, service_role;
revoke execute on function public.post_dtf_sale(uuid, integer, numeric, numeric, date, text, boolean, text) from public, anon;
grant execute on function public.post_dtf_sale(uuid, integer, numeric, numeric, date, text, boolean, text) to authenticated, service_role;
