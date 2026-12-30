-- Client review changes (Dec 2026). Run once in the Supabase SQL editor, before the site update goes live.
-- Safe to re-run. Only adds columns and widens one check; no data is changed or removed.
--   * products.is_active: hide a product instead of deleting it.
--   * products.low_stock_level: pieces at or below which the product is flagged (empty = use the default).
--   * business_settings.default_low_stock: the default low stock level.
--   * fixed_assets.status accepts 'inactive' as well as 'active' and 'disposed'.

alter table public.products add column if not exists is_active boolean not null default true;
alter table public.products add column if not exists low_stock_level numeric;
alter table public.business_settings add column if not exists default_low_stock numeric not null default 5;

do $$
declare _c record;
begin
  for _c in
    select conname from pg_constraint
    where conrelid = 'public.fixed_assets'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%' and pg_get_constraintdef(oid) ilike '%disposed%'
  loop
    execute format('alter table public.fixed_assets drop constraint %I', _c.conname);
  end loop;
  alter table public.fixed_assets add constraint fixed_assets_status_check
    check (status in ('active', 'inactive', 'disposed'));
end $$;
