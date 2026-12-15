-- Edgy Outfit V2: Formula Chamber storage.
-- Run once in the Supabase SQL editor, after deploy/new-supabase-setup.sql and the V2 ledger file.
-- Safe to re-run.
--
-- Rules enforced here:
--   * Every change is a new numbered version. Versions are never edited or deleted.
--   * "Restore default" is also a new version, so the history keeps every change.
--   * Only administrators change formulas. Members can read them.
--   * Stored amounts (postings, depreciation rows, commission rows) keep the values they were calculated with.
--     A formula change never rewrites them. Recalculating older records is a separate, explicit action.

create table if not exists public.formula_defaults (
  formula_key text primary key,
  name text not null,
  description text not null,
  default_params jsonb not null
);

create table if not exists public.formula_versions (
  id uuid primary key default gen_random_uuid(),
  formula_key text not null references public.formula_defaults(formula_key),
  version integer not null check (version >= 1),
  params jsonb not null,
  reason text not null,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now(),
  unique (formula_key, version)
);

create table if not exists public.formula_current (
  formula_key text primary key references public.formula_defaults(formula_key),
  version_id uuid not null references public.formula_versions(id)
);

-- Append-only history.
create or replace function public.formula_block_change() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'formula history is append-only: % on % is not allowed', tg_op, tg_table_name
    using errcode = 'insufficient_privilege';
end $$;

drop trigger if exists formula_versions_append_only on public.formula_versions;
create trigger formula_versions_append_only before update or delete on public.formula_versions
  for each row execute function public.formula_block_change();

-- Seed defaults. These are the brief's rules, with the settings the brief leaves to the owner.
insert into public.formula_defaults (formula_key, name, description, default_params) values
  ('depreciation.reducing_balance', 'Reducing balance depreciation',
   'Monthly charge = opening net book value × annual rate ÷ periods_per_year. Never below salvage.',
   '{"periods_per_year": 12}'),
  ('commission.profit_base', 'Commission: profit base',
   'Commissionable order profit = net product sales + delivery income − product COGS − the direct costs ticked here.',
   '{"deduct_courier": true, "deduct_packaging": true, "deduct_boosting": true, "deduct_design": false, "deduct_other": true}'),
  ('commission.sales_base', 'Commission: sales base',
   'Commissionable net sales = product sales − discount. Delivery charge is included only if include_delivery is true.',
   '{"include_delivery": false}')
on conflict (formula_key) do nothing;

-- Seed version 1 of each default, once.
insert into public.formula_versions (formula_key, version, params, reason)
select d.formula_key, 1, d.default_params, 'Default from the V2 brief'
from public.formula_defaults d
where not exists (select 1 from public.formula_versions v where v.formula_key = d.formula_key);

insert into public.formula_current (formula_key, version_id)
select v.formula_key, v.id from public.formula_versions v where v.version = 1
on conflict (formula_key) do nothing;

-- Save a new version. Administrators only. Returns the new version number.
create or replace function public.save_formula_version(_key text, _params jsonb, _reason text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  _next integer;
  _id uuid;
  _default jsonb;
begin
  if not public.acting_as_admin() then
    raise exception 'only an administrator can change a formula' using errcode = 'insufficient_privilege';
  end if;
  if _reason is null or btrim(_reason) = '' then
    raise exception 'write a short reason for the change';
  end if;
  select default_params into _default from public.formula_defaults where formula_key = _key;
  if not found then raise exception 'unknown formula %', _key; end if;
  if jsonb_typeof(_params) <> 'object' then raise exception 'formula settings must be an object'; end if;
  -- Only the keys that the default defines may be set, and their types must match.
  if exists (select 1 from jsonb_object_keys(_params) k where not (_default ? k)) then
    raise exception 'unknown setting for %', _key;
  end if;
  if exists (select 1 from jsonb_each(_default) d
             where (_params ? d.key) and jsonb_typeof(_params -> d.key) <> jsonb_typeof(d.value)) then
    raise exception 'a setting has the wrong type for %', _key;
  end if;

  select coalesce(max(version), 0) + 1 into _next from public.formula_versions where formula_key = _key;
  insert into public.formula_versions (formula_key, version, params, reason)
  values (_key, _next, _default || _params, _reason)
  returning id into _id;

  insert into public.formula_current (formula_key, version_id) values (_key, _id)
  on conflict (formula_key) do update set version_id = excluded.version_id;
  return _next;
end $$;

-- Restore the default values. Recorded as a new version, so nothing is lost.
create or replace function public.restore_formula_default(_key text, _reason text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  _default jsonb;
begin
  select default_params into _default from public.formula_defaults where formula_key = _key;
  if not found then raise exception 'unknown formula %', _key; end if;
  return public.save_formula_version(_key, _default, coalesce(_reason, 'Restored default'));
end $$;

-- Current settings for one formula.
create or replace function public.current_formula(_key text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select v.params from public.formula_current c join public.formula_versions v on v.id = c.version_id
  where c.formula_key = _key
$$;

-- Access: members read; only the functions above write.
alter table public.formula_defaults enable row level security;
alter table public.formula_versions enable row level security;
alter table public.formula_current enable row level security;

drop policy if exists "members read formulas" on public.formula_defaults;
create policy "members read formulas" on public.formula_defaults for select to authenticated
  using ((select public.is_member((select auth.uid()))));
drop policy if exists "members read formula history" on public.formula_versions;
create policy "members read formula history" on public.formula_versions for select to authenticated
  using ((select public.is_member((select auth.uid()))));
drop policy if exists "members read formula current" on public.formula_current;
create policy "members read formula current" on public.formula_current for select to authenticated
  using ((select public.is_member((select auth.uid()))));

grant select on public.formula_defaults, public.formula_versions, public.formula_current to authenticated;
grant all on public.formula_defaults, public.formula_versions, public.formula_current to service_role;

revoke execute on function public.save_formula_version(text, jsonb, text) from public, anon;
grant execute on function public.save_formula_version(text, jsonb, text) to authenticated, service_role;
revoke execute on function public.restore_formula_default(text, text) from public, anon;
grant execute on function public.restore_formula_default(text, text) to authenticated, service_role;
revoke execute on function public.current_formula(text) from public, anon;
grant execute on function public.current_formula(text) to authenticated, service_role;
