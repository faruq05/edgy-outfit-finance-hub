-- Edgy Outfit V2: commission management and shareholder ledger tie-in.
-- Run once in the Supabase SQL editor, after deploy/v2-reports-setup.sql. Safe to re-run.
-- Depends on: deploy/v2-ledger-setup.sql, and public.is_member / public.acting_as_admin from deploy/new-supabase-setup.sql.
--
-- Judgment choices (the brief does not settle these fully; recorded in docs/V2-PROGRESS.md):
--   * External commission: accrued as expense (Dr 5200 Commission Expense, Cr 2200 Commission Payable).
--   * Owner commission: accrued as an equity settlement (Dr 3100 Owner Drawings, Cr 2210 Owner Commission Payable).
--     It is never an operating expense. Paying it out is Dr 2210 against cash, as the journal builder defines.
--   * Three methods: percent of commissionable profit, percent of commissionable sales, or a fixed amount per order.
--   * One accrual per person per order, enforced by a unique index.
--   * Shareholder investments credit Share Capital (3000); shareholder withdrawals debit Owner Drawings (3100).
--   * Valuation = total assets − total liabilities from the ledger (book equity). Snapshots are written only by an
--     administrator pressing the button, never on page load.

-- ---------------------------------------------------------------------------
-- Commission people and their IDs
-- ---------------------------------------------------------------------------
create sequence if not exists public.commission_person_seq;

create table if not exists public.commission_people (
  id uuid primary key default gen_random_uuid(),
  person_code text not null unique default ('CM-' || lpad(nextval('public.commission_person_seq')::text, 4, '0')),
  name text not null,
  kind text not null check (kind in ('external', 'owner')),
  method text not null check (method in ('profit_percent', 'sales_percent', 'fixed_per_order')),
  rate numeric(8,4) not null default 0 check (rate >= 0 and rate <= 1),
  fixed_amount numeric(14,2) not null default 0 check (fixed_amount >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.commission_entries (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.commission_people(id),
  entry_type text not null check (entry_type in ('accrual', 'withdrawal')),
  entry_date date not null,
  order_id uuid,
  base_amount numeric(14,2) not null default 0,
  amount numeric(14,2) not null check (amount > 0),
  account_code text references public.ledger_accounts(code),
  ledger_entry_id uuid references public.ledger_entries(id),
  note text,
  created_at timestamptz not null default now()
);
-- One accrual per person per order: a second accrual for the same order is refused.
create unique index if not exists commission_one_accrual_per_order
  on public.commission_entries (person_id, order_id) where entry_type = 'accrual' and order_id is not null;

-- Append-only: entries are never edited or deleted; a mistake is corrected by a reversal journal.
create or replace function public.commission_block_change() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'commission entries are append-only' using errcode = 'insufficient_privilege';
end $$;
drop trigger if exists commission_entries_no_change on public.commission_entries;
create trigger commission_entries_no_change before update or delete on public.commission_entries
  for each row execute function public.commission_block_change();

-- Outstanding commission per person.
create or replace view public.commission_balances with (security_invoker = true) as
select p.id as person_id, p.person_code, p.name, p.kind, p.method, p.rate, p.fixed_amount, p.active,
       coalesce(sum(case when e.entry_type = 'accrual' then e.amount end), 0)::numeric(14,2) as accrued,
       coalesce(sum(case when e.entry_type = 'withdrawal' then e.amount end), 0)::numeric(14,2) as withdrawn,
       (coalesce(sum(case when e.entry_type = 'accrual' then e.amount end), 0)
        - coalesce(sum(case when e.entry_type = 'withdrawal' then e.amount end), 0))::numeric(14,2) as outstanding
from public.commission_people p
left join public.commission_entries e on e.person_id = p.id
group by p.id, p.person_code, p.name, p.kind, p.method, p.rate, p.fixed_amount, p.active;

-- Accrue commission on an order (or a period). The base is the commissionable profit or sales, worked out by the app
-- from the formula settings; for a fixed amount the base is ignored.
create or replace function public.commission_accrue(
  _person uuid, _date date, _base numeric, _order uuid, _note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _p public.commission_people;
  _amount numeric(14,2);
  _entry uuid;
  _key text;
  _lines jsonb;
begin
  if not public.acting_as_admin() then raise exception 'only an administrator can accrue commission' using errcode = 'insufficient_privilege'; end if;
  select * into _p from public.commission_people where id = _person;
  if not found then raise exception 'commission person not found'; end if;
  if not _p.active then raise exception '% is not active', _p.name; end if;

  if _p.method = 'fixed_per_order' then
    _amount := _p.fixed_amount;
  else
    _amount := round(greatest(coalesce(_base, 0), 0) * _p.rate, 2);
  end if;
  if coalesce(_amount, 0) <= 0 then raise exception 'nothing to accrue for this order'; end if;

  _key := case when _order is not null then 'commission-accrual:' || _person::text || ':' || _order::text
               else 'commission-accrual:' || gen_random_uuid()::text end;
  if _p.kind = 'owner' then
    _lines := jsonb_build_array(
      jsonb_build_object('account_code', '3100', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', '2210', 'debit', 0, 'credit', _amount));
  else
    _lines := jsonb_build_array(
      jsonb_build_object('account_code', '5200', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', '2200', 'debit', 0, 'credit', _amount));
  end if;
  _entry := public.post_journal_internal(_key, _date, 'commission', _person::text,
    coalesce(_note, 'Commission ' || _p.person_code), _lines, null);
  insert into public.commission_entries (person_id, entry_type, entry_date, order_id, base_amount, amount, ledger_entry_id, note)
  values (_person, 'accrual', _date, _order, coalesce(_base, 0), _amount, _entry, _note);
  return _entry;
end $$;

-- Pay out commission from a cash, bank or wallet account. Cannot exceed the outstanding balance.
create or replace function public.commission_withdraw(
  _person uuid, _date date, _amount numeric, _account text, _note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _p public.commission_people;
  _out numeric(14,2);
  _entry uuid;
  _lines jsonb;
begin
  if not public.acting_as_admin() then raise exception 'only an administrator can pay commission' using errcode = 'insufficient_privilege'; end if;
  select * into _p from public.commission_people where id = _person;
  if not found then raise exception 'commission person not found'; end if;
  if coalesce(_amount, 0) <= 0 then raise exception 'the amount must be more than zero'; end if;
  if _account not in ('1000', '1010', '1020', '1030', '1040') then raise exception 'pay from a cash, bank or wallet account'; end if;
  select outstanding into _out from public.commission_balances where person_id = _person;
  if _amount > coalesce(_out, 0) then
    raise exception 'only % is outstanding for %', coalesce(_out, 0), _p.name;
  end if;

  if _p.kind = 'owner' then
    _lines := jsonb_build_array(
      jsonb_build_object('account_code', '2210', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', _account, 'debit', 0, 'credit', _amount));
  else
    _lines := jsonb_build_array(
      jsonb_build_object('account_code', '2200', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', _account, 'debit', 0, 'credit', _amount));
  end if;
  _entry := public.post_journal_internal('commission-withdrawal:' || gen_random_uuid()::text, _date, 'commission',
    _person::text, coalesce(_note, 'Commission paid ' || _p.person_code), _lines, null);
  insert into public.commission_entries (person_id, entry_type, entry_date, amount, account_code, ledger_entry_id, note)
  values (_person, 'withdrawal', _date, _amount, _account, _entry, _note);
  return _entry;
end $$;

-- ---------------------------------------------------------------------------
-- Shareholder money in and out, tied to the ledger
-- ---------------------------------------------------------------------------
create table if not exists public.shareholder_entries (
  id uuid primary key default gen_random_uuid(),
  shareholder text not null references public.shareholders(name),
  entry_type text not null check (entry_type in ('investment', 'withdrawal')),
  entry_date date not null,
  amount numeric(14,2) not null check (amount > 0),
  account_code text not null references public.ledger_accounts(code),
  ledger_entry_id uuid not null references public.ledger_entries(id),
  note text,
  created_at timestamptz not null default now()
);

create or replace function public.shareholder_record(
  _name text, _type text, _date date, _amount numeric, _account text, _note text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _entry uuid;
  _lines jsonb;
begin
  if not public.acting_as_admin() then raise exception 'only an administrator can record shareholder money' using errcode = 'insufficient_privilege'; end if;
  if not exists (select 1 from public.shareholders where name = _name) then raise exception 'shareholder not found'; end if;
  if coalesce(_amount, 0) <= 0 then raise exception 'the amount must be more than zero'; end if;
  if _type = 'investment' then
    _lines := jsonb_build_array(
      jsonb_build_object('account_code', _account, 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', '3000', 'debit', 0, 'credit', _amount));
  elsif _type = 'withdrawal' then
    _lines := jsonb_build_array(
      jsonb_build_object('account_code', '3100', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', _account, 'debit', 0, 'credit', _amount));
  else
    raise exception 'type must be investment or withdrawal';
  end if;
  _entry := public.post_journal_internal('shareholder:' || gen_random_uuid()::text, _date, 'shareholder', _name,
    coalesce(_note, initcap(_type) || ' by ' || _name), _lines, null);
  insert into public.shareholder_entries (shareholder, entry_type, entry_date, amount, account_code, ledger_entry_id, note)
  values (_name, _type, _date, _amount, _account, _entry, _note);
  return _entry;
end $$;

-- ---------------------------------------------------------------------------
-- Valuation history: book equity from the ledger, shares as percentages of 100
-- ---------------------------------------------------------------------------
create table if not exists public.valuation_snapshots (
  id uuid primary key default gen_random_uuid(),
  snapshot_date date not null,
  total_assets numeric(14,2) not null,
  total_liabilities numeric(14,2) not null,
  business_valuation numeric(14,2) not null,
  value_per_percent numeric(14,2) not null,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Explicit administrator action only. Never called on page load.
create or replace function public.record_valuation(_date date, _note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _assets numeric(14,2);
  _liab numeric(14,2);
  _val numeric(14,2);
  _id uuid;
begin
  if not public.acting_as_admin() then raise exception 'only an administrator can record a valuation' using errcode = 'insufficient_privilege'; end if;
  select coalesce(sum(case when a.account_type in ('asset', 'contra_asset') then l.net else 0 end), 0)::numeric(14,2),
         coalesce(sum(case when a.account_type = 'liability' then -l.net else 0 end), 0)::numeric(14,2)
    into _assets, _liab
  from public.ledger_accounts a
  left join (
    select ll.account_code, sum(ll.debit - ll.credit) as net
    from public.ledger_lines ll join public.ledger_entries e on e.id = ll.entry_id
    where e.entry_date <= _date
    group by ll.account_code
  ) l on l.account_code = a.code;
  _val := round(_assets - _liab, 2);
  insert into public.valuation_snapshots (snapshot_date, total_assets, total_liabilities, business_valuation, value_per_percent, note)
  values (_date, _assets, _liab, _val, round(_val / 100, 2), _note)
  returning id into _id;
  return _id;
end $$;

-- ---------------------------------------------------------------------------
-- Access: members read; money moves only through the functions above.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['commission_people', 'commission_entries', 'shareholder_entries', 'valuation_snapshots'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "team select" on public.%I', t);
    execute format('create policy "team select" on public.%I for select to authenticated using ((select public.is_member((select auth.uid()))))', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.commission_balances to authenticated;

-- Admins may maintain the commission people list (the IDs are generated, never typed).
drop policy if exists "admin manage" on public.commission_people;
create policy "admin manage" on public.commission_people for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
grant insert, update on public.commission_people to authenticated;

revoke execute on function public.commission_accrue(uuid, date, numeric, uuid, text) from public, anon;
grant execute on function public.commission_accrue(uuid, date, numeric, uuid, text) to authenticated, service_role;
revoke execute on function public.commission_withdraw(uuid, date, numeric, text, text) from public, anon;
grant execute on function public.commission_withdraw(uuid, date, numeric, text, text) to authenticated, service_role;
revoke execute on function public.shareholder_record(text, text, date, numeric, text, text) from public, anon;
grant execute on function public.shareholder_record(text, text, date, numeric, text, text) to authenticated, service_role;
revoke execute on function public.record_valuation(date, text) from public, anon;
grant execute on function public.record_valuation(date, text) to authenticated, service_role;
