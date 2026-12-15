-- Edgy Outfit V2: central double-entry ledger.
-- Run once in the Supabase SQL editor, after deploy/new-supabase-setup.sql.
-- Safe to re-run: every object is created with IF NOT EXISTS / OR REPLACE and the chart is seeded with ON CONFLICT.
--
-- Rules enforced by the database (not just by the app):
--   * Every journal has at least two lines and Total Debit = Total Credit (checked at commit).
--   * A line is either a debit or a credit, never both, and is never zero or negative.
--   * Posted journals are append-only. UPDATE and DELETE are refused. Corrections are reversals.
--   * Posting is idempotent: the same idempotency key always returns the same journal, so a retry
--     cannot post stock, cash or revenue twice.
--   * Only members can post; only administrators (or trusted server calls) can reverse.
--
-- Depends on: public.is_member(uuid) and public.acting_as_admin() from deploy/new-supabase-setup.sql.

-- ---------------------------------------------------------------------------
-- 1. Chart of accounts (mirrors src/lib/v2/journals.ts CHART_OF_ACCOUNTS)
-- ---------------------------------------------------------------------------
create table if not exists public.ledger_accounts (
  code text primary key,
  name text not null,
  account_type text not null check (account_type in (
    'asset', 'contra_asset', 'liability', 'equity', 'contra_equity', 'revenue', 'contra_revenue', 'expense')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.ledger_accounts (code, name, account_type) values
  ('1000', 'Cash in Hand', 'asset'),
  ('1010', 'Bank', 'asset'),
  ('1020', 'bKash', 'asset'),
  ('1030', 'Nagad', 'asset'),
  ('1040', 'Rocket', 'asset'),
  ('1050', 'Courier Account', 'asset'),
  ('1100', 'Accounts Receivable', 'asset'),
  ('1200', 'Product Inventory', 'asset'),
  ('1210', 'DTF Inventory', 'asset'),
  ('1220', 'Supplies Inventory', 'asset'),
  ('1230', 'Production Cost (WIP)', 'asset'),
  ('1300', 'Fixed Assets at Cost', 'asset'),
  ('1310', 'Accumulated Depreciation', 'contra_asset'),
  ('1400', 'Other Assets', 'asset'),
  ('2000', 'Supplier Payable', 'liability'),
  ('2010', 'Asset Payable', 'liability'),
  ('2100', 'Loan Payable', 'liability'),
  ('2200', 'Commission Payable (External)', 'liability'),
  ('2210', 'Owner Commission Payable', 'liability'),
  ('2300', 'Customer Advance', 'liability'),
  ('3000', 'Share Capital', 'equity'),
  ('3010', 'Owner Capital', 'equity'),
  ('3100', 'Owner Drawings', 'contra_equity'),
  ('3200', 'Retained Earnings', 'equity'),
  ('4000', 'Sales Revenue', 'revenue'),
  ('4010', 'Delivery Income', 'revenue'),
  ('4020', 'DTF Sales Revenue', 'revenue'),
  ('4100', 'Gain on Asset Disposal', 'revenue'),
  ('4900', 'Sales Discount', 'contra_revenue'),
  ('5000', 'COGS - Products', 'expense'),
  ('5010', 'COGS - DTF', 'expense'),
  ('5100', 'Operating Expenses', 'expense'),
  ('5110', 'Direct Order Costs', 'expense'),
  ('5200', 'Commission Expense (External)', 'expense'),
  ('5300', 'Depreciation Expense', 'expense'),
  ('5400', 'Interest Expense', 'expense'),
  ('5500', 'Loss on Asset Disposal', 'expense')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Journals and lines
-- ---------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  entry_no bigint generated always as identity unique,
  entry_date date not null,
  source_type text not null,
  source_id text not null,
  idempotency_key text not null unique,
  description text,
  reverses_entry_id uuid references public.ledger_entries(id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.ledger_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.ledger_entries(id) on delete restrict,
  line_no integer not null,
  account_code text not null references public.ledger_accounts(code),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  check (debit = 0 or credit = 0),
  check (debit + credit > 0),
  unique (entry_id, line_no)
);

create index if not exists ledger_lines_account_idx on public.ledger_lines (account_code);
create index if not exists ledger_entries_source_idx on public.ledger_entries (source_type, source_id);

-- Every journal must balance. Deferred to commit so all lines of one journal can be written first.
create or replace function public.ledger_check_balanced() returns trigger
language plpgsql set search_path = public as $$
declare _dr numeric; _cr numeric; _lines integer;
begin
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*)
    into _dr, _cr, _lines
    from public.ledger_lines where entry_id = new.entry_id;
  if _lines < 2 or _dr <> _cr or _dr = 0 then
    raise exception 'ledger entry % does not balance (debit %, credit %, lines %)', new.entry_id, _dr, _cr, _lines
      using errcode = 'check_violation';
  end if;
  return null;
end $$;

drop trigger if exists ledger_lines_balanced on public.ledger_lines;
create constraint trigger ledger_lines_balanced
  after insert on public.ledger_lines
  deferrable initially deferred
  for each row execute function public.ledger_check_balanced();

-- Append-only: posted journals can never be edited or removed.
create or replace function public.ledger_block_change() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'ledger is append-only: % on % is not allowed; post a reversal instead', tg_op, tg_table_name
    using errcode = 'insufficient_privilege';
end $$;

drop trigger if exists ledger_entries_append_only on public.ledger_entries;
create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function public.ledger_block_change();

drop trigger if exists ledger_lines_append_only on public.ledger_lines;
create trigger ledger_lines_append_only
  before update or delete on public.ledger_lines
  for each row execute function public.ledger_block_change();

-- ---------------------------------------------------------------------------
-- 3. Posting functions
-- ---------------------------------------------------------------------------

-- Posts one balanced journal. _lines is a JSON array of
--   {"account_code": "1000", "debit": 500, "credit": 0}
-- Returns the entry id. Posting the same idempotency key again returns the existing entry and posts nothing.
create or replace function public.post_journal(
  _idempotency_key text,
  _entry_date date,
  _source_type text,
  _source_id text,
  _description text,
  _lines jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed to post to the ledger' using errcode = 'insufficient_privilege';
  end if;
  return public.post_journal_internal(_idempotency_key, _entry_date, _source_type, _source_id, _description, _lines, null);
end $$;

-- Shared posting body. Not callable by clients (see grants at the end); reached only through the wrappers.
create or replace function public.post_journal_internal(
  _idempotency_key text,
  _entry_date date,
  _source_type text,
  _source_id text,
  _description text,
  _lines jsonb,
  _reverses uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _id uuid;
  _line jsonb;
  _no integer := 0;
  _code text;
  _dr numeric(14,2);
  _cr numeric(14,2);
  _sum_dr numeric(14,2) := 0;
  _sum_cr numeric(14,2) := 0;
begin
  if _idempotency_key is null or btrim(_idempotency_key) = '' then
    raise exception 'idempotency key is required';
  end if;

  select id into _id from public.ledger_entries where idempotency_key = _idempotency_key;
  if found then
    return _id;
  end if;

  if _lines is null or jsonb_typeof(_lines) <> 'array' or jsonb_array_length(_lines) < 2 then
    raise exception 'a journal needs at least two lines';
  end if;

  for _line in select value from jsonb_array_elements(_lines) loop
    _dr := round(coalesce((_line->>'debit')::numeric, 0), 2);
    _cr := round(coalesce((_line->>'credit')::numeric, 0), 2);
    if _dr < 0 or _cr < 0 or (_dr > 0 and _cr > 0) or (_dr = 0 and _cr = 0) then
      raise exception 'each journal line must be either a positive debit or a positive credit';
    end if;
    _code := _line->>'account_code';
    if not exists (select 1 from public.ledger_accounts where code = _code and is_active) then
      raise exception 'unknown or inactive ledger account %', _code;
    end if;
    _sum_dr := _sum_dr + _dr;
    _sum_cr := _sum_cr + _cr;
  end loop;

  if _sum_dr <> _sum_cr or _sum_dr = 0 then
    raise exception 'journal does not balance: debit % vs credit %', _sum_dr, _sum_cr;
  end if;

  insert into public.ledger_entries (entry_date, source_type, source_id, idempotency_key, description, reverses_entry_id)
  values (_entry_date, _source_type, _source_id, _idempotency_key, _description, _reverses)
  returning id into _id;

  for _line in select value from jsonb_array_elements(_lines) loop
    _no := _no + 1;
    insert into public.ledger_lines (entry_id, line_no, account_code, debit, credit)
    values (
      _id, _no, _line->>'account_code',
      round(coalesce((_line->>'debit')::numeric, 0), 2),
      round(coalesce((_line->>'credit')::numeric, 0), 2)
    );
  end loop;

  return _id;
end $$;

-- Corrections: posts a new journal with every line's debit and credit swapped. Administrators only.
create or replace function public.reverse_journal(_entry_id uuid, _reason text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _new uuid;
  _key text := 'reverse:' || _entry_id::text;
  _src record;
  _lines jsonb;
begin
  if not public.acting_as_admin() then
    raise exception 'only an administrator can reverse a posted journal' using errcode = 'insufficient_privilege';
  end if;
  if _reason is null or btrim(_reason) = '' then
    raise exception 'a reason is required to reverse a journal';
  end if;

  select * into _src from public.ledger_entries where id = _entry_id;
  if not found then
    raise exception 'journal % not found', _entry_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'account_code', account_code, 'debit', credit, 'credit', debit) order by line_no), '[]'::jsonb)
    into _lines
    from public.ledger_lines where entry_id = _entry_id;

  _new := public.post_journal_internal(
    _key, current_date, 'reversal', _entry_id::text,
    'Reversal of entry ' || _src.entry_no || ': ' || _reason, _lines, _entry_id);
  return _new;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Read model
-- ---------------------------------------------------------------------------

-- Balance per account. Money accounts: opening + in − out. Liabilities and equity: credit − debit (see account_type).
create or replace view public.ledger_account_balances with (security_invoker = true) as
select
  a.code,
  a.name,
  a.account_type,
  coalesce(sum(l.debit), 0)::numeric(14,2) as total_debit,
  coalesce(sum(l.credit), 0)::numeric(14,2) as total_credit,
  (coalesce(sum(l.debit), 0) - coalesce(sum(l.credit), 0))::numeric(14,2) as net_debit
from public.ledger_accounts a
left join public.ledger_lines l on l.account_code = a.code
group by a.code, a.name, a.account_type;

-- Trial balance check: the first column must equal the second for the whole ledger.
create or replace view public.ledger_trial_balance with (security_invoker = true) as
select coalesce(sum(debit), 0)::numeric(14,2) as total_debit,
       coalesce(sum(credit), 0)::numeric(14,2) as total_credit,
       (coalesce(sum(debit), 0) = coalesce(sum(credit), 0)) as is_balanced
from public.ledger_lines;

-- ---------------------------------------------------------------------------
-- 5. Access
-- ---------------------------------------------------------------------------
alter table public.ledger_accounts enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.ledger_lines enable row level security;

drop policy if exists "members read chart" on public.ledger_accounts;
create policy "members read chart" on public.ledger_accounts for select to authenticated
  using ((select public.is_member((select auth.uid()))));

drop policy if exists "members read journals" on public.ledger_entries;
create policy "members read journals" on public.ledger_entries for select to authenticated
  using ((select public.is_member((select auth.uid()))));

drop policy if exists "members read journal lines" on public.ledger_lines;
create policy "members read journal lines" on public.ledger_lines for select to authenticated
  using ((select public.is_member((select auth.uid()))));

-- No insert/update/delete policies on the ledger tables: writes go only through post_journal / reverse_journal.
revoke all on public.ledger_accounts, public.ledger_entries, public.ledger_lines from public, anon;
grant select on public.ledger_accounts, public.ledger_entries, public.ledger_lines to authenticated;
grant select on public.ledger_account_balances, public.ledger_trial_balance to authenticated;

revoke execute on function public.post_journal(text, date, text, text, text, jsonb) from public, anon;
grant execute on function public.post_journal(text, date, text, text, text, jsonb) to authenticated, service_role;
revoke execute on function public.post_journal_internal(text, date, text, text, text, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.reverse_journal(uuid, text) from public, anon;
grant execute on function public.reverse_journal(uuid, text) to authenticated, service_role;
