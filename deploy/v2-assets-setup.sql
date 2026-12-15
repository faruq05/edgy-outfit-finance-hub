-- Edgy Outfit V2: Assets module (asset register and depreciation schedule).
-- Run once in the Supabase SQL editor, after deploy/new-supabase-setup.sql and deploy/v2-ledger-setup.sql.
-- Safe to re-run.
--
-- Rules enforced here:
--   * One row per physical asset, with its own asset ID. Opening assets are entered here, once.
--   * A period's depreciation is posted at most once per asset (unique asset_id + period_month).
--   * Asset purchases are not expenses. They post to Fixed Assets, not Operating Expenses.
--   * Depreciation changes are recorded as rows, never by rewriting past periods.

create table if not exists public.fixed_assets (
  id uuid primary key default gen_random_uuid(),
  asset_code text not null unique,
  name text not null,
  category text,
  purchase_date date not null,
  original_cost numeric(14,2) not null check (original_cost >= 0),
  quantity numeric(14,2) not null default 1 check (quantity > 0),
  supplier text,
  payment_account text,
  depreciation_method text not null default 'straight_line'
    check (depreciation_method in ('straight_line', 'reducing_balance')),
  useful_life_years numeric(6,2) check (useful_life_years is null or useful_life_years > 0),
  depreciation_rate numeric(8,4) check (depreciation_rate is null or (depreciation_rate > 0 and depreciation_rate <= 1)),
  salvage_value numeric(14,2) not null default 0 check (salvage_value >= 0),
  accumulated_depreciation numeric(14,2) not null default 0 check (accumulated_depreciation >= 0),
  status text not null default 'active' check (status in ('active', 'disposed')),
  disposed_on date,
  disposal_proceeds numeric(14,2),
  note text,
  is_opening boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (depreciation_method <> 'straight_line' or useful_life_years is not null),
  check (depreciation_method <> 'reducing_balance' or depreciation_rate is not null)
);

create table if not exists public.asset_depreciation (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.fixed_assets(id) on delete restrict,
  period_month date not null check (period_month = date_trunc('month', period_month)::date),
  amount numeric(14,2) not null check (amount >= 0),
  accumulated_after numeric(14,2) not null check (accumulated_after >= 0),
  ledger_entry_id uuid references public.ledger_entries(id),
  created_at timestamptz not null default now(),
  unique (asset_id, period_month)
);

create index if not exists fixed_assets_status_idx on public.fixed_assets (status);

-- Keep updated_at current.
drop trigger if exists fixed_assets_touch on public.fixed_assets;
create trigger fixed_assets_touch before update on public.fixed_assets
  for each row execute function public.touch_updated_at();

-- Same team-wide access pattern as the other business tables: members read and write, admins delete.
alter table public.fixed_assets enable row level security;
alter table public.asset_depreciation enable row level security;

grant select, insert, update, delete on public.fixed_assets, public.asset_depreciation to authenticated;
grant all on public.fixed_assets, public.asset_depreciation to service_role;

drop policy if exists "team select" on public.fixed_assets;
create policy "team select" on public.fixed_assets for select to authenticated
  using ((select public.is_member((select auth.uid()))));
drop policy if exists "team insert" on public.fixed_assets;
create policy "team insert" on public.fixed_assets for insert to authenticated
  with check ((select public.is_member((select auth.uid()))));
drop policy if exists "team update" on public.fixed_assets;
create policy "team update" on public.fixed_assets for update to authenticated
  using ((select public.is_member((select auth.uid())))) with check ((select public.is_member((select auth.uid()))));
drop policy if exists "admin delete" on public.fixed_assets;
create policy "admin delete" on public.fixed_assets for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

drop policy if exists "team select" on public.asset_depreciation;
create policy "team select" on public.asset_depreciation for select to authenticated
  using ((select public.is_member((select auth.uid()))));

-- Depreciation for one asset and one month, posted through the ledger exactly once.
-- Dr Depreciation Expense (5300); Cr Accumulated Depreciation (1310).
create or replace function public.post_asset_depreciation(_asset_id uuid, _period date, _amount numeric)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _month date := date_trunc('month', _period)::date;
  _asset public.fixed_assets;
  _entry uuid;
  _existing uuid;
  _accum numeric(14,2);
begin
  if auth.uid() is not null and not public.is_member(auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into _asset from public.fixed_assets where id = _asset_id for update;
  if not found then raise exception 'asset % not found', _asset_id; end if;
  if _asset.status <> 'active' then raise exception 'asset % is disposed', _asset.asset_code; end if;

  select ledger_entry_id into _existing from public.asset_depreciation where asset_id = _asset_id and period_month = _month;
  if found then return _existing; end if;

  _accum := round(_asset.accumulated_depreciation + _amount, 2);
  _entry := public.post_journal(
    'depreciation:' || _asset_id::text || ':' || _month::text, _month, 'depreciation', _asset_id::text,
    'Depreciation ' || _asset.asset_code || ' ' || to_char(_month, 'YYYY-MM'),
    jsonb_build_array(
      jsonb_build_object('account_code', '5300', 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', '1310', 'debit', 0, 'credit', _amount)));

  insert into public.asset_depreciation (asset_id, period_month, amount, accumulated_after, ledger_entry_id)
  values (_asset_id, _month, _amount, _accum, _entry);
  update public.fixed_assets set accumulated_depreciation = _accum where id = _asset_id;
  return _entry;
end $$;

revoke execute on function public.post_asset_depreciation(uuid, date, numeric) from public, anon;
grant execute on function public.post_asset_depreciation(uuid, date, numeric) to authenticated, service_role;
