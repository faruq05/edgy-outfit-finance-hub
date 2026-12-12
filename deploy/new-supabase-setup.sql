-- ============================================================================
-- Edgy Outfit Finance Hub: full database setup for a NEW Supabase project
-- Paste this WHOLE file into the new project's SQL editor (Dashboard -> SQL Editor
-- -> New query) on a brand-new, empty project and press Run. Run it once.
-- It builds every table, rule, security policy and the private "documents" storage
-- bucket, and invites infoedgyoutfit@gmail.com as the only admin.
-- After it finishes, see DEPLOYMENT.md (Own Supabase project) for the next steps.
-- ============================================================================

create extension if not exists pg_cron;
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do update set public = false;


-- ---------- 0000_migration.sql ----------
create type public.app_role as enum ('admin', 'staff');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select, insert, delete on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create or replace function public.is_member(_user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id) $$;

revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
revoke execute on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated, service_role;

create policy "read own or admin" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "admin insert" on public.user_roles for insert to authenticated
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "admin delete" on public.user_roles for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  role public.app_role not null default 'staff',
  used_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.invitations to authenticated;
grant all on public.invitations to service_role;
alter table public.invitations enable row level security;
create policy "admin all invitations" on public.invitations for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

-- business tables
create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort int not null default 0,
  starting_balance numeric not null default 0,
  correction numeric not null default 0,
  created_at timestamptz not null default now()
);
create table public.business_settings (
  id int primary key default 1 check (id = 1),
  inventory_opening numeric not null default 0,
  accessories_opening numeric not null default 0,
  assets_opening numeric not null default 0,
  receivable_opening numeric not null default 0,
  payable_opening numeric not null default 0,
  prior_net_profit numeric not null default 0,
  start_month date not null default '2027-01-01',
  reminder_days_ahead int not null default 7,
  updated_at timestamptz not null default now()
);
create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort int not null default 0
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sku text,
  usual_price numeric,
  old_cost numeric,
  earlier_investment numeric,
  created_at timestamptz not null default now()
);
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_date date not null,
  order_no text not null unique,
  customer_name text,
  phone text,
  address text,
  product_name text not null,
  qty numeric not null default 1,
  unit_price numeric not null default 0,
  delivery_charge numeric not null default 0,
  status text not null default 'Pending' check (status in ('Delivered','Pending','Returned','Cancelled')),
  payment_received boolean not null default false,
  wallet text,
  courier_cost numeric not null default 0,
  design_cost numeric not null default 0,
  packaging_cost numeric not null default 0,
  boosting_cost numeric not null default 0,
  other_cost numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_date_idx on public.orders (order_date desc);
create table public.inventory_purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_date date not null,
  product_name text not null,
  pieces numeric not null default 0,
  amount numeric not null default 0,
  paid_from text,
  note text,
  fingerprint text unique,
  created_at timestamptz not null default now()
);
create table public.accessory_purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_date date not null,
  item text not null,
  qty numeric not null default 0,
  rate numeric not null default 0,
  paid_from text,
  note text,
  fingerprint text unique,
  created_at timestamptz not null default now()
);
create table public.asset_purchases (
  id uuid primary key default gen_random_uuid(),
  purchase_date date not null,
  item text not null,
  qty numeric not null default 0,
  rate numeric not null default 0,
  paid_from text,
  note text,
  fingerprint text unique,
  created_at timestamptz not null default now()
);
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  category text not null,
  description text,
  amount numeric not null default 0,
  paid_from text,
  fingerprint text unique,
  created_at timestamptz not null default now()
);
create index expenses_date_idx on public.expenses (expense_date desc);
create table public.dues (
  id uuid primary key default gen_random_uuid(),
  due_created date not null,
  person text not null,
  due_type text not null check (due_type in ('Receivable','Payable')),
  reason text,
  amount numeric not null default 0,
  money_moved boolean not null default false,
  wallet text,
  settled numeric not null default 0,
  due_date date,
  fingerprint text unique,
  created_at timestamptz not null default now()
);
create table public.shareholders (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  initial_investment numeric not null default 0,
  share_pct numeric not null default 0,
  created_at timestamptz not null default now()
);
create table public.capital_log (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null,
  shareholder text not null,
  entry_type text not null check (entry_type in ('Investment','Withdrawal')),
  amount numeric not null default 0,
  wallet text,
  note text,
  fingerprint text unique,
  created_at timestamptz not null default now()
);
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  remind_date date not null,
  category text not null default 'General',
  recurrence text not null default 'none' check (recurrence in ('none','weekly','monthly','yearly')),
  done boolean not null default false,
  note text,
  created_at timestamptz not null default now()
);
create index reminders_date_idx on public.reminders (remind_date);
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  storage_path text not null unique,
  category text not null default 'Other',
  linked_type text,
  linked_ref text,
  mime_type text,
  size_bytes bigint,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);
create table public.import_logs (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  inserted int not null default 0,
  updated int not null default 0,
  skipped int not null default 0,
  issues jsonb not null default '[]',
  summary jsonb not null default '{}',
  imported_by uuid,
  created_at timestamptz not null default now()
);
create table public.report_snapshots (
  id uuid primary key default gen_random_uuid(),
  period_start date not null unique,
  data jsonb not null,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['wallets','business_settings','expense_categories','products','orders','inventory_purchases','accessory_purchases','asset_purchases','expenses','dues','shareholders','capital_log','reminders','documents','import_logs','report_snapshots'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "team select" on public.%I for select to authenticated using ((select public.is_member((select auth.uid()))))', t);
    execute format('create policy "team insert" on public.%I for insert to authenticated with check ((select public.is_member((select auth.uid()))))', t);
    execute format('create policy "team update" on public.%I for update to authenticated using ((select public.is_member((select auth.uid())))) with check ((select public.is_member((select auth.uid()))))', t);
    execute format('create policy "admin delete" on public.%I for delete to authenticated using ((select public.has_role((select auth.uid()), ''admin'')))', t);
  end loop;
end $$;

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

-- seeds from the workbook Settings / Shareholders tabs
insert into public.business_settings (id) values (1);
insert into public.wallets (name, sort) values ('Cash in Hand',1),('bKash',2),('Nagad',3),('Bank',4),('Other Wallet (rename me)',5);
insert into public.expense_categories (name, sort) values ('Transport',1),('Boosting/Ads (not per order)',2),('Design Payment',3),('Salary',4),('Rent',5),('Internet/Phone',6),('Website/Software',7),('Other',8);
insert into public.shareholders (name, initial_investment, share_pct) values
 ('Shareholder 1',21500,25),('Shareholder 2',21500,25),('Shareholder 3',21500,25),('Shareholder 4 (joined later)',25680,25);

-- automation: monthly snapshot + recurring reminders
create or replace function public.run_monthly_automation() returns void language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', current_date - interval '1 month')::date;
begin
  insert into public.report_snapshots (period_start, data)
  select m, jsonb_build_object(
    'sales', coalesce((select sum(qty*unit_price) from orders where status='Delivered' and order_date >= m and order_date < m + interval '1 month'),0),
    'orders_delivered', (select count(*) from orders where status='Delivered' and order_date >= m and order_date < m + interval '1 month'),
    'expenses', coalesce((select sum(amount) from expenses where expense_date >= m and expense_date < m + interval '1 month'),0))
  on conflict (period_start) do update set data = excluded.data, created_at = now();
end $$;

create or replace function public.roll_recurring_reminders() returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.reminders (title, remind_date, category, recurrence, note)
  select r.title,
    case r.recurrence when 'weekly' then r.remind_date + 7 when 'monthly' then (r.remind_date + interval '1 month')::date else (r.remind_date + interval '1 year')::date end,
    r.category, r.recurrence, r.note
  from public.reminders r
  where r.recurrence <> 'none' and (r.done or r.remind_date < current_date)
    and not exists (select 1 from public.reminders n where n.title = r.title and n.recurrence = r.recurrence and n.remind_date > r.remind_date);
end $$;
revoke execute on function public.run_monthly_automation() from public, anon, authenticated;
revoke execute on function public.roll_recurring_reminders() from public, anon, authenticated;
grant execute on function public.run_monthly_automation() to service_role;
grant execute on function public.roll_recurring_reminders() to service_role;

create extension if not exists pg_cron;
select cron.schedule('edgy-monthly-report', '5 0 1 * *', 'select public.run_monthly_automation()');
select cron.schedule('edgy-recurring-reminders', '15 0 * * *', 'select public.roll_recurring_reminders()');

-- ---------- 0001_migration.sql ----------
create policy "team read docs" on storage.objects for select to authenticated using (bucket_id = 'documents' and (select public.is_member((select auth.uid()))));
create policy "team upload docs" on storage.objects for insert to authenticated with check (bucket_id = 'documents' and (select public.is_member((select auth.uid()))));
create policy "admin delete docs" on storage.objects for delete to authenticated using (bucket_id = 'documents' and (select public.has_role((select auth.uid()), 'admin')));

-- ---------- 0002_migration.sql ----------
insert into public.invitations (email, role) values ('infoedgyoutfit@gmail.com', 'admin');

-- ---------- 0003_add_transactional_excel_import.sql ----------
create or replace function public.import_workbook(_payload jsonb, _file_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  config record;
  columns_sql text;
  assignments_sql text;
  inserted_count integer;
  updated_count integer;
  total_inserted integer := 0;
  total_updated integer := 0;
  result_summary jsonb := '{}'::jsonb;
begin
  if not public.is_member((select auth.uid())) then
    raise exception 'Not authorized to import workbook data';
  end if;
  if _file_name is null or length(_file_name) > 255 then
    raise exception 'Invalid file name';
  end if;

  for config in
    select * from (values
      ('settings','business_settings','id','id,inventory_opening,accessories_opening,assets_opening,receivable_opening,payable_opening,prior_net_profit,start_month,reminder_days_ahead,updated_at'),
      ('wallets','wallets','name','id,name,sort,starting_balance,correction,created_at'),
      ('expense_categories','expense_categories','name','id,name,sort'),
      ('products','products','name','id,name,sku,usual_price,old_cost,earlier_investment,created_at'),
      ('orders','orders','order_no','id,order_date,order_no,customer_name,phone,address,product_name,qty,unit_price,delivery_charge,status,payment_received,wallet,courier_cost,design_cost,packaging_cost,boosting_cost,other_cost,created_at,updated_at'),
      ('inventory','inventory_purchases','fingerprint','id,purchase_date,product_name,pieces,amount,paid_from,note,fingerprint,created_at'),
      ('accessories','accessory_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at'),
      ('assets','asset_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at'),
      ('expenses','expenses','fingerprint','id,expense_date,category,description,amount,paid_from,fingerprint,created_at'),
      ('dues','dues','fingerprint','id,due_created,person,due_type,reason,amount,money_moved,wallet,settled,due_date,fingerprint,created_at'),
      ('shareholders','shareholders','name','id,name,initial_investment,share_pct,created_at'),
      ('capital','capital_log','fingerprint','id,entry_date,shareholder,entry_type,amount,wallet,note,fingerprint,created_at')
    ) as c(section,table_name,conflict_column,column_names)
  loop
    if coalesce(jsonb_array_length(_payload -> config.section), 0) = 0 then
      continue;
    end if;
    select
      string_agg(format('%I', c), ',' order by c),
      string_agg(case when c <> config.conflict_column and c not in ('id','created_at') then format('%I = excluded.%I', c, c) end, ',' order by c)
    into columns_sql, assignments_sql
    from unnest(string_to_array(config.column_names, ',')) as c;

    execute format(
      'with upserted as (insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1 -> %L) on conflict (%I) do update set %s returning (xmax = 0) as is_new) select count(*) filter (where is_new), count(*) filter (where not is_new) from upserted',
      config.table_name, columns_sql, columns_sql, config.table_name, config.section, config.conflict_column, assignments_sql
    ) into inserted_count, updated_count using _payload;

    total_inserted := total_inserted + inserted_count;
    total_updated := total_updated + updated_count;
    result_summary := result_summary || jsonb_build_object(config.section, jsonb_build_object('inserted', inserted_count, 'updated', updated_count));
  end loop;

  insert into public.import_logs (file_name, inserted, updated, skipped, issues, summary, imported_by)
  values (_file_name, total_inserted, total_updated, coalesce((_payload ->> 'skipped')::integer, 0), coalesce(_payload -> 'issues', '[]'::jsonb), result_summary, auth.uid());

  return jsonb_build_object('inserted', total_inserted, 'updated', total_updated, 'skipped', coalesce((_payload ->> 'skipped')::integer, 0), 'summary', result_summary);
end $$;

revoke execute on function public.import_workbook(jsonb, text) from public, anon;
grant execute on function public.import_workbook(jsonb, text) to authenticated;

-- ---------- 0004_configurable_report_automation.sql ----------
ALTER TABLE public.business_settings
  ADD COLUMN report_frequency text NOT NULL DEFAULT 'monthly',
  ADD COLUMN report_day integer NOT NULL DEFAULT 1;

ALTER TABLE public.business_settings
  ADD CONSTRAINT business_settings_report_frequency_check
    CHECK (report_frequency IN ('monthly', 'yearly', 'off')),
  ADD CONSTRAINT business_settings_report_day_check
    CHECK (report_day BETWEEN 1 AND 28);

CREATE OR REPLACE FUNCTION public.run_monthly_automation()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  cfg public.business_settings%rowtype;
  period_begin date;
  period_end date;
begin
  select * into cfg from public.business_settings where id = 1;
  if not found or cfg.report_frequency = 'off' or extract(day from current_date) <> cfg.report_day then
    return;
  end if;

  if cfg.report_frequency = 'monthly' then
    period_begin := date_trunc('month', current_date - interval '1 month')::date;
    period_end := date_trunc('month', current_date)::date;
  else
    if extract(month from current_date) <> 1 then
      return;
    end if;
    period_begin := date_trunc('year', current_date - interval '1 year')::date;
    period_end := date_trunc('year', current_date)::date;
  end if;

  insert into public.report_snapshots (period_start, data)
  values (
    period_begin,
    jsonb_build_object(
      'frequency', cfg.report_frequency,
      'period_start', period_begin,
      'period_end', period_end,
      'sales', coalesce((
        select sum(o.qty * o.unit_price) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ), 0),
      'order_profit', coalesce((
        select sum(
          o.qty * o.unit_price + o.delivery_charge
          - o.qty * coalesce(
              (select sum(ip.amount) / nullif(sum(ip.pieces), 0) from public.inventory_purchases ip where ip.product_name = o.product_name),
              (select p.old_cost from public.products p where p.name = o.product_name),
              0
            )
          - o.courier_cost - o.design_cost - o.packaging_cost - o.boosting_cost - o.other_cost
        ) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ), 0),
      'expenses', coalesce((
        select sum(e.amount) from public.expenses e
        where e.expense_date >= period_begin and e.expense_date < period_end
      ), 0),
      'orders_delivered', (
        select count(*) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ),
      'categories', coalesce((
        select jsonb_object_agg(category, amount) from (
          select e.category, sum(e.amount)::numeric as amount from public.expenses e
          where e.expense_date >= period_begin and e.expense_date < period_end
          group by e.category order by e.category
        ) category_totals
      ), '{}'::jsonb)
    )
  )
  on conflict (period_start) do update set data = excluded.data, created_at = now();
end
$function$;

REVOKE ALL ON FUNCTION public.run_monthly_automation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_monthly_automation() TO service_role;

COMMENT ON FUNCTION public.roll_recurring_reminders() IS 'DEPRECATED: calendar recurrence is expanded virtually; do not schedule duplicate-creating recurrence jobs.';

-- ---------- 0005_report_snapshots_per_frequency.sql ----------
ALTER TABLE public.report_snapshots
  ADD COLUMN frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly','yearly'));
ALTER TABLE public.report_snapshots DROP CONSTRAINT report_snapshots_period_start_key;
ALTER TABLE public.report_snapshots ADD CONSTRAINT report_snapshots_period_frequency_key UNIQUE (period_start, frequency);

CREATE OR REPLACE FUNCTION public.run_monthly_automation()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cfg public.business_settings%rowtype;
  period_begin date;
  period_end date;
begin
  select * into cfg from public.business_settings where id = 1;
  if not found or cfg.report_frequency = 'off' or extract(day from current_date) <> cfg.report_day then
    return;
  end if;

  if cfg.report_frequency = 'monthly' then
    period_begin := date_trunc('month', current_date - interval '1 month')::date;
    period_end := date_trunc('month', current_date)::date;
  else
    if extract(month from current_date) <> 1 then
      return;
    end if;
    period_begin := date_trunc('year', current_date - interval '1 year')::date;
    period_end := date_trunc('year', current_date)::date;
  end if;

  insert into public.report_snapshots (period_start, frequency, data)
  values (
    period_begin,
    cfg.report_frequency,
    jsonb_build_object(
      'frequency', cfg.report_frequency,
      'period_start', period_begin,
      'period_end', period_end,
      'sales', coalesce((
        select sum(o.qty * o.unit_price) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ), 0),
      'order_profit', coalesce((
        select sum(
          o.qty * o.unit_price + o.delivery_charge
          - o.qty * coalesce(
              (select sum(ip.amount) / nullif(sum(ip.pieces), 0) from public.inventory_purchases ip where ip.product_name = o.product_name),
              (select p.old_cost from public.products p where p.name = o.product_name),
              0
            )
          - o.courier_cost - o.design_cost - o.packaging_cost - o.boosting_cost - o.other_cost
        ) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ), 0),
      'expenses', coalesce((
        select sum(e.amount) from public.expenses e
        where e.expense_date >= period_begin and e.expense_date < period_end
      ), 0),
      'orders_delivered', (
        select count(*) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ),
      'categories', coalesce((
        select jsonb_object_agg(category, amount) from (
          select e.category, sum(e.amount)::numeric as amount from public.expenses e
          where e.expense_date >= period_begin and e.expense_date < period_end
          group by e.category order by e.category
        ) category_totals
      ), '{}'::jsonb)
    )
  )
  on conflict (period_start, frequency) do update set data = excluded.data, created_at = now();
end
$function$;

-- ---------- 0006_shareholder_valuation_and_share_ledger.sql ----------
ALTER TABLE public.shareholders
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS joined_on date,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.shareholders.share_pct IS 'Derived from the share ledger once shares are issued; kept in sync by record_share_transaction/reverse_share_transaction.';

-- Manual assets and liabilities that are not derived from other records
CREATE TABLE public.valuation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('asset','liability')),
  category text NOT NULL,
  description text NOT NULL,
  amount numeric NOT NULL,
  currency text NOT NULL DEFAULT 'BDT',
  effective_date date NOT NULL DEFAULT current_date,
  valuation_basis text NOT NULL DEFAULT 'Book value',
  reference text,
  note text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','void')),
  created_by uuid DEFAULT auth.uid(),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.valuation_items TO authenticated;
GRANT ALL ON public.valuation_items TO service_role;
ALTER TABLE public.valuation_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team select" ON public.valuation_items FOR SELECT TO authenticated
  USING ((SELECT public.is_member((SELECT auth.uid()))));
CREATE POLICY "admin insert" ON public.valuation_items FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "admin update" ON public.valuation_items FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.stamp_valuation_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END $$;
CREATE TRIGGER valuation_items_stamp BEFORE UPDATE ON public.valuation_items
  FOR EACH ROW EXECUTE FUNCTION public.stamp_valuation_item();

-- Share ledger
CREATE TABLE public.share_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tx_date date NOT NULL,
  tx_type text NOT NULL CHECK (tx_type IN ('opening','issuance','transfer','reversal')),
  from_shareholder_id uuid REFERENCES public.shareholders(id) ON DELETE RESTRICT,
  to_shareholder_id uuid REFERENCES public.shareholders(id) ON DELETE RESTRICT,
  shares numeric(20,4) NOT NULL CHECK (shares > 0),
  price_per_share numeric,
  amount numeric,
  currency text NOT NULL DEFAULT 'BDT',
  wallet text,
  investment_type text,
  pre_money_valuation numeric,
  capital_log_id uuid,
  reference text,
  note text,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','reversed')),
  reverses_id uuid REFERENCES public.share_transactions(id),
  reversed_by uuid,
  reversed_at timestamptz,
  request_id uuid UNIQUE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.share_transactions TO authenticated;
GRANT ALL ON public.share_transactions TO service_role;
ALTER TABLE public.share_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team select" ON public.share_transactions FOR SELECT TO authenticated
  USING ((SELECT public.is_member((SELECT auth.uid()))));

-- Valuation history
CREATE TABLE public.valuation_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  method text NOT NULL DEFAULT 'asset_based',
  currency text NOT NULL DEFAULT 'BDT',
  total_assets numeric NOT NULL,
  total_liabilities numeric NOT NULL,
  net_valuation numeric NOT NULL,
  total_shares numeric NOT NULL,
  value_per_share numeric,
  breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  ownership jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL,
  source_ref uuid,
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.valuation_snapshots TO authenticated;
GRANT ALL ON public.valuation_snapshots TO service_role;
ALTER TABLE public.valuation_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "team select" ON public.valuation_snapshots FOR SELECT TO authenticated
  USING ((SELECT public.is_member((SELECT auth.uid()))));

-- Internal helpers
CREATE OR REPLACE FUNCTION public.share_balance(_sid uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(SUM(CASE WHEN to_shareholder_id = _sid THEN shares ELSE 0 END), 0)
       - COALESCE(SUM(CASE WHEN from_shareholder_id = _sid THEN shares ELSE 0 END), 0)
  FROM public.share_transactions
  WHERE status = 'confirmed' AND tx_type <> 'reversal'
$$;
REVOKE EXECUTE ON FUNCTION public.share_balance(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_share_pct() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _total numeric;
BEGIN
  SELECT COALESCE(SUM(shares), 0) INTO _total FROM public.share_transactions
   WHERE status = 'confirmed' AND tx_type IN ('opening','issuance');
  IF _total > 0 THEN
    UPDATE public.shareholders s SET share_pct = round(public.share_balance(s.id) / _total * 100, 6);
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_share_pct() FROM PUBLIC, anon, authenticated;

-- Record an opening balance, a new-share issuance, or a transfer: all or nothing
CREATE OR REPLACE FUNCTION public.record_share_transaction(_p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _type text := _p->>'tx_type';
  _date date := COALESCE(NULLIF(_p->>'tx_date','')::date, current_date);
  _shares numeric := round(NULLIF(_p->>'shares','')::numeric, 4);
  _price numeric := NULLIF(_p->>'price_per_share','')::numeric;
  _amount numeric := round(NULLIF(_p->>'amount','')::numeric, 2);
  _wallet text := NULLIF(btrim(COALESCE(_p->>'wallet','')), '');
  _req uuid := NULLIF(_p->>'request_id','')::uuid;
  _to uuid := NULLIF(_p->>'to_shareholder_id','')::uuid;
  _from uuid := NULLIF(_p->>'from_shareholder_id','')::uuid;
  _new_name text := NULLIF(btrim(COALESCE(_p->>'new_name','')), '');
  _to_name text;
  _total numeric;
  _cap uuid;
  _id uuid;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can record share transactions.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('edgy_share_ledger'));
  IF _req IS NOT NULL THEN
    SELECT id INTO _id FROM public.share_transactions WHERE request_id = _req;
    IF _id IS NOT NULL THEN RETURN _id; END IF;
  END IF;
  IF _type IS NULL OR _type NOT IN ('opening','issuance','transfer') THEN
    RAISE EXCEPTION 'Unknown share transaction type.';
  END IF;
  IF _shares IS NULL OR _shares <= 0 THEN RAISE EXCEPTION 'The number of shares must be greater than zero.'; END IF;
  IF _date > current_date + 1 THEN RAISE EXCEPTION 'The transaction date cannot be in the future.'; END IF;

  SELECT COALESCE(SUM(shares), 0) INTO _total FROM public.share_transactions
   WHERE status = 'confirmed' AND tx_type IN ('opening','issuance');

  IF _type = 'opening' THEN
    IF EXISTS (SELECT 1 FROM public.share_transactions WHERE status = 'confirmed' AND tx_type IN ('issuance','transfer')) THEN
      RAISE EXCEPTION 'Opening shares can only be set before any issuance or transfer is recorded.';
    END IF;
    _price := NULL; _amount := NULL; _wallet := NULL; _from := NULL;
  ELSIF _type = 'issuance' THEN
    IF _total <= 0 THEN RAISE EXCEPTION 'Set up the opening share structure before issuing new shares.'; END IF;
    IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'The investment amount must be greater than zero.'; END IF;
    IF _price IS NULL OR _price <= 0 THEN RAISE EXCEPTION 'The issue price must be greater than zero.'; END IF;
    IF abs(_shares * _price - _amount) > greatest(0.01, _price * 0.0001) THEN
      RAISE EXCEPTION 'Shares × issue price does not match the investment amount.';
    END IF;
    IF _wallet IS NULL OR NOT EXISTS (SELECT 1 FROM public.wallets WHERE name = _wallet) THEN
      RAISE EXCEPTION 'Choose the wallet that received the money.';
    END IF;
    _from := NULL;
  ELSE
    IF _from IS NULL THEN RAISE EXCEPTION 'Choose the selling shareholder.'; END IF;
    IF _price IS NOT NULL AND _price < 0 THEN RAISE EXCEPTION 'The agreed price cannot be negative.'; END IF;
    IF public.share_balance(_from) < _shares THEN
      RAISE EXCEPTION 'The seller does not own enough shares for this transfer.';
    END IF;
    _amount := CASE WHEN _price IS NULL THEN NULL ELSE round(_shares * _price, 2) END;
    _wallet := NULL;
  END IF;

  IF _to IS NULL THEN
    IF _new_name IS NULL THEN RAISE EXCEPTION 'Choose a shareholder or enter the new investor''s name.'; END IF;
    IF EXISTS (SELECT 1 FROM public.shareholders WHERE lower(name) = lower(_new_name)) THEN
      RAISE EXCEPTION 'A shareholder named "%" already exists. Select them from the list instead.', _new_name;
    END IF;
    INSERT INTO public.shareholders (name, initial_investment, share_pct, phone, email, joined_on, active)
    VALUES (_new_name, 0, 0, NULLIF(btrim(COALESCE(_p->>'new_phone','')), ''), NULLIF(btrim(COALESCE(_p->>'new_email','')), ''), _date, true)
    RETURNING id INTO _to;
  END IF;
  SELECT name INTO _to_name FROM public.shareholders WHERE id = _to;
  IF _to_name IS NULL THEN RAISE EXCEPTION 'The receiving shareholder was not found.'; END IF;
  IF _from IS NOT NULL AND _from = _to THEN RAISE EXCEPTION 'Seller and buyer must be different.'; END IF;

  IF _type = 'issuance' THEN
    INSERT INTO public.capital_log (entry_date, shareholder, entry_type, amount, wallet, note)
    VALUES (_date, _to_name, 'Investment', _amount, _wallet, 'New shares issued: ' || _shares::text || ' @ ' || _price::text)
    RETURNING id INTO _cap;
  END IF;

  INSERT INTO public.share_transactions (tx_date, tx_type, from_shareholder_id, to_shareholder_id, shares, price_per_share,
    amount, wallet, investment_type, pre_money_valuation, capital_log_id, reference, note, request_id, created_by)
  VALUES (_date, _type, _from, _to, _shares, _price, _amount, _wallet, NULLIF(_p->>'investment_type',''),
    NULLIF(_p->>'pre_money_valuation','')::numeric, _cap, NULLIF(_p->>'reference',''), NULLIF(_p->>'note',''), _req, _uid)
  RETURNING id INTO _id;

  PERFORM public.sync_share_pct();
  RETURN _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_share_transaction(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_share_transaction(jsonb) TO authenticated, service_role;

-- Reverse a finalized share transaction with an adjustment record instead of deleting it
CREATE OR REPLACE FUNCTION public.reverse_share_transaction(_id uuid, _reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _t public.share_transactions%ROWTYPE;
  _rev uuid;
  _name text;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can reverse share transactions.';
  END IF;
  IF _reason IS NULL OR length(btrim(_reason)) < 3 THEN RAISE EXCEPTION 'Enter a reason for the reversal.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('edgy_share_ledger'));
  SELECT * INTO _t FROM public.share_transactions WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction not found.'; END IF;
  IF _t.tx_type = 'reversal' OR _t.status <> 'confirmed' THEN RAISE EXCEPTION 'This transaction cannot be reversed.'; END IF;
  IF public.share_balance(_t.to_shareholder_id) < _t.shares THEN
    RAISE EXCEPTION 'These shares have since moved on; reverse the later transactions first.';
  END IF;
  UPDATE public.share_transactions SET status = 'reversed', reversed_by = _uid, reversed_at = now() WHERE id = _id;
  INSERT INTO public.share_transactions (tx_date, tx_type, from_shareholder_id, to_shareholder_id, shares, price_per_share,
    amount, wallet, reverses_id, note, created_by)
  VALUES (current_date, 'reversal', _t.to_shareholder_id, _t.from_shareholder_id, _t.shares, _t.price_per_share,
    _t.amount, _t.wallet, _id, btrim(_reason), _uid)
  RETURNING id INTO _rev;
  IF _t.capital_log_id IS NOT NULL THEN
    SELECT name INTO _name FROM public.shareholders WHERE id = _t.to_shareholder_id;
    INSERT INTO public.capital_log (entry_date, shareholder, entry_type, amount, wallet, note)
    VALUES (current_date, _name, 'Withdrawal', _t.amount, _t.wallet, 'Reversal of share issuance: ' || btrim(_reason));
  END IF;
  PERFORM public.sync_share_pct();
  RETURN _rev;
END $$;
REVOKE EXECUTE ON FUNCTION public.reverse_share_transaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_share_transaction(uuid, text) TO authenticated, service_role;

-- ---------- 0007_setup_opening_shares.sql ----------
CREATE OR REPLACE FUNCTION public.setup_opening_shares(_rows jsonb, _date date) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _r jsonb;
  _n integer := 0;
BEGIN
  IF _uid IS NULL OR NOT public.has_role(_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can set up the share structure.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('edgy_share_ledger'));
  IF EXISTS (SELECT 1 FROM public.share_transactions WHERE status = 'confirmed' AND tx_type IN ('opening','issuance')) THEN
    RAISE EXCEPTION 'The share structure is already set up.';
  END IF;
  IF _rows IS NULL OR jsonb_typeof(_rows) <> 'array' THEN RAISE EXCEPTION 'Enter the opening shares.'; END IF;
  FOR _r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    IF COALESCE(NULLIF(_r->>'shares','')::numeric, 0) > 0 THEN
      PERFORM public.record_share_transaction(jsonb_build_object(
        'tx_type', 'opening', 'tx_date', _date, 'to_shareholder_id', _r->>'shareholder_id',
        'shares', _r->>'shares', 'note', 'Opening share structure'));
      _n := _n + 1;
    END IF;
  END LOOP;
  IF _n = 0 THEN RAISE EXCEPTION 'Enter at least one shareholder''s opening shares.'; END IF;
  RETURN _n;
END $$;
REVOKE EXECUTE ON FUNCTION public.setup_opening_shares(jsonb, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.setup_opening_shares(jsonb, date) TO authenticated, service_role;

-- ---------- 0008_fix_sync_share_pct.sql ----------
CREATE OR REPLACE FUNCTION public.sync_share_pct() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _total numeric;
BEGIN
  SELECT COALESCE(SUM(shares), 0) INTO _total FROM public.share_transactions
   WHERE status = 'confirmed' AND tx_type IN ('opening','issuance');
  IF _total > 0 THEN
    UPDATE public.shareholders s SET share_pct = round(public.share_balance(s.id) / _total * 100, 6) WHERE s.id IS NOT NULL;
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.sync_share_pct() FROM PUBLIC, anon, authenticated;

-- ---------- phase2-database-changes.sql ----------
-- Edgy Outfit Finance Hub: Phase 2 database changes (NOT YET RUN, NOT TESTED against your database)
-- Run once in the Supabase / Lovable Cloud SQL editor. Back up first. Each block is independent.

-- 2.1 Product category and SKU/product links ---------------------------------
alter table public.products add column if not exists category text;

-- Fails if two products already share a SKU; fix those rows first.
create unique index if not exists products_sku_unique on public.products (lower(sku)) where sku is not null;

alter table public.orders add column if not exists product_id uuid references public.products(id) on delete restrict;
alter table public.inventory_purchases add column if not exists product_id uuid references public.products(id) on delete restrict;

update public.orders o set product_id = p.id from public.products p
  where o.product_id is null and o.product_name = p.name;
update public.inventory_purchases i set product_id = p.id from public.products p
  where i.product_id is null and i.product_name = p.name;

-- 2.2 Daily report scheduler (makes the Settings "report day" work) -----------
select cron.unschedule('edgy-monthly-report');
select cron.schedule('edgy-monthly-report', '5 0 * * *', 'select public.run_monthly_automation()');

-- 2.3 Only admins may change shareholders and capital log rows ----------------
-- (delete is already admin-only from the first migration)
drop policy if exists "team update" on public.shareholders;
create policy "admin update" on public.shareholders for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
drop policy if exists "team update" on public.capital_log;
create policy "admin update" on public.capital_log for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
-- Note: Excel Import runs as the signed-in user, so staff re-imports of shareholders will now be refused.

-- ---------- phase3-database-changes.sql ----------
-- Edgy Outfit Finance Hub: Phase 3 database changes (NOT YET RUN, NOT TESTED against your database)
-- Needed for: Suppliers page and Activity log page. Everything else in the app works without it.
-- Run once in the Lovable Cloud / Supabase SQL editor. Back up first.

-- Suppliers -------------------------------------------------------------------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  phone text,
  email text,
  address text,
  note text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.suppliers to authenticated;
grant all on public.suppliers to service_role;
alter table public.suppliers enable row level security;
create policy "team select" on public.suppliers for select to authenticated using ((select public.is_member((select auth.uid()))));
create policy "team insert" on public.suppliers for insert to authenticated with check ((select public.is_member((select auth.uid()))));
create policy "team update" on public.suppliers for update to authenticated using ((select public.is_member((select auth.uid())))) with check ((select public.is_member((select auth.uid()))));
create policy "admin delete" on public.suppliers for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- Activity log ----------------------------------------------------------------
create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  table_name text not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  record_id text,
  old_data jsonb,
  new_data jsonb
);
create index if not exists activity_log_created_idx on public.activity_log (created_at desc);
grant select on public.activity_log to authenticated;
grant all on public.activity_log to service_role;
alter table public.activity_log enable row level security;
create policy "admin read activity" on public.activity_log for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare _row jsonb;
begin
  if tg_op = 'DELETE' then _row := to_jsonb(old); else _row := to_jsonb(new); end if;
  insert into public.activity_log (actor_id, actor_email, table_name, action, record_id, old_data, new_data)
  values (auth.uid(), auth.jwt() ->> 'email', tg_table_name, tg_op, _row ->> 'id',
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
revoke execute on function public.log_activity() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['orders','products','inventory_purchases','accessory_purchases','asset_purchases','expenses','dues',
    'wallets','expense_categories','shareholders','capital_log','business_settings','valuation_items','reminders','suppliers','documents','invitations','user_roles'] loop
    execute format('drop trigger if exists activity_log_trg on public.%I', t);
    execute format('create trigger activity_log_trg after insert or update or delete on public.%I for each row execute function public.log_activity()', t);
  end loop;
end $$;

-- ---------- phase4-database-changes.sql ----------
-- Edgy Outfit Finance Hub: Phase 4 database change (NOT YET RUN, NOT TESTED against your database)
-- Needed for the optional product image. Run BEFORE merging the product-image pull request,
-- otherwise saving a product fails because the column does not exist yet.
-- Images are stored in the existing private "documents" storage bucket under product-images/.
alter table public.products add column if not exists image_path text;

-- ---------- phase5-archive.sql ----------
-- Edgy Outfit Finance Hub: Phase 5, archive (NOT YET RUN, NOT TESTED against your database)
-- Run BEFORE merging the archive pull request. Back up first.
-- Archived rows stay in every total; they are only hidden from the working lists.

alter table public.orders add column if not exists archived_at timestamptz;
alter table public.inventory_purchases add column if not exists archived_at timestamptz;
alter table public.accessory_purchases add column if not exists archived_at timestamptz;
alter table public.asset_purchases add column if not exists archived_at timestamptz;

-- Rules, enforced in the database so no screen can bypass them:
--  * only records more than 30 days old can be archived
--  * pending orders cannot be archived
--  * an archived record cannot be edited; restore it first
create or replace function public.enforce_archive_rules() returns trigger
language plpgsql set search_path = public as $$
declare _date date;
begin
  if tg_op = 'UPDATE' and old.archived_at is not null and new.archived_at is not null then
    raise exception 'This record is archived. Restore it before editing.';
  end if;
  if new.archived_at is not null and (tg_op = 'INSERT' or old.archived_at is null) then
    _date := (to_jsonb(new) ->> case when tg_table_name = 'orders' then 'order_date' else 'purchase_date' end)::date;
    if _date is null or _date > current_date - 30 then
      raise exception 'Records can only be archived once they are more than 30 days old.';
    end if;
    if tg_table_name = 'orders' and new.status = 'Pending' then
      raise exception 'Pending orders cannot be archived.';
    end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['orders','inventory_purchases','accessory_purchases','asset_purchases'] loop
    execute format('drop trigger if exists archive_rules_trg on public.%I', t);
    execute format('create trigger archive_rules_trg before insert or update on public.%I for each row execute function public.enforce_archive_rules()', t);
  end loop;
end $$;

-- ---------- phase6-security-fixes.sql ----------
-- Edgy Outfit Finance Hub: security fixes (NOT YET RUN, NOT TESTED against your database)
--
-- WHEN TO RUN: run this whole file once in the Lovable Cloud SQL editor BEFORE merging the
-- "Fix security scan findings" pull request. It is safe to run more than once.
-- The app keeps working if you run it first; the pull request's screens expect these rules.
-- Back up first.
--
-- What it changes, in plain words:
--   * Opening figures (Business settings), wallets (starting balance / correction), shareholders and
--     capital entries: only administrators can add or change them.
--   * Expenses: staff can still add them, but only administrators can edit saved ones.
--   * Accessory and asset purchases: staff can still add them and archive them, but only administrators
--     can change a saved one's figures.
--   * Expenses and all purchases saved by staff must name a real wallet in "Paid from", so the business
--     value and the cash balance always move together. Administrators may still leave it empty.
--   * Nobody can ask the database whether ANOTHER person is an administrator or member.
--   * Excel Import by staff skips the admin-only sheets (Settings, Wallets, Shareholders, Capital log)
--     and never overwrites saved expenses or accessory/asset purchases.
--   * The documents storage bucket is forced to private.

-- 1. Role checks only answer for yourself ------------------------------------------------------
-- RLS policies and database functions always pass auth.uid(), so nothing in the app changes.
-- The service role, scheduled jobs and the SQL editor (no signed-in user) are still answered.
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$
  select (_user_id = auth.uid() or coalesce(auth.role(), '') not in ('authenticated', 'anon'))
     and exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.is_member(_user_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select (_user_id = auth.uid() or coalesce(auth.role(), '') not in ('authenticated', 'anon'))
     and exists (select 1 from public.user_roles where user_id = _user_id)
$$;

revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
revoke execute on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated, service_role;

-- True for an administrator, and for trusted callers with no signed-in user (service role, jobs, SQL editor).
create or replace function public.acting_as_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select case when auth.uid() is null then coalesce(auth.role(), '') not in ('authenticated', 'anon')
              else public.has_role(auth.uid(), 'admin') end
$$;
revoke execute on function public.acting_as_admin() from public, anon;
grant execute on function public.acting_as_admin() to authenticated, service_role;

-- 2. Admin-only tables: opening figures, wallets, shareholders, capital entries -----------------
do $$
declare t text;
begin
  foreach t in array array['business_settings', 'wallets', 'shareholders', 'capital_log'] loop
    execute format('drop policy if exists "team insert" on public.%I', t);
    execute format('drop policy if exists "team update" on public.%I', t);
    execute format('drop policy if exists "admin insert" on public.%I', t);
    execute format('drop policy if exists "admin update" on public.%I', t);
    execute format('create policy "admin insert" on public.%I for insert to authenticated with check ((select public.has_role((select auth.uid()), ''admin'')))', t);
    execute format('create policy "admin update" on public.%I for update to authenticated using ((select public.has_role((select auth.uid()), ''admin''))) with check ((select public.has_role((select auth.uid()), ''admin'')))', t);
  end loop;
end $$;

-- 3. Expenses: staff add, only admins edit -------------------------------------------------------
drop policy if exists "team update" on public.expenses;
drop policy if exists "admin update" on public.expenses;
create policy "admin update" on public.expenses for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

-- 4. Purchases and expenses saved by staff must name a real wallet ------------------------------
--    trigger argument 'admin_edit': staff may only archive/restore a saved row, not change it.
--    trigger argument 'staff_edit': staff may edit, but the wallet rule still applies.
create or replace function public.enforce_staff_money_rules() returns trigger
language plpgsql set search_path = public as $$
declare _wallet text;
begin
  if public.acting_as_admin() then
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

drop trigger if exists staff_money_rules_trg on public.expenses;
create trigger staff_money_rules_trg before insert or update on public.expenses
  for each row execute function public.enforce_staff_money_rules('admin_edit');
drop trigger if exists staff_money_rules_trg on public.accessory_purchases;
create trigger staff_money_rules_trg before insert or update on public.accessory_purchases
  for each row execute function public.enforce_staff_money_rules('admin_edit');
drop trigger if exists staff_money_rules_trg on public.asset_purchases;
create trigger staff_money_rules_trg before insert or update on public.asset_purchases
  for each row execute function public.enforce_staff_money_rules('admin_edit');
drop trigger if exists staff_money_rules_trg on public.inventory_purchases;
create trigger staff_money_rules_trg before insert or update on public.inventory_purchases
  for each row execute function public.enforce_staff_money_rules('staff_edit');

-- 5. Excel Import: admin-only sheets need an admin; no caller text ever becomes SQL ----------
-- Table and column names come only from the fixed list below and are quoted with %I.
-- The caller's rows are passed as a bound parameter ($1), never concatenated into the command.
create or replace function public.import_workbook(_payload jsonb, _file_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _admin boolean;
  config record;
  _rows jsonb;
  columns_sql text;
  assignments_sql text;
  conflict_sql text;
  inserted_count integer;
  updated_count integer;
  total_inserted integer := 0;
  total_updated integer := 0;
  result_summary jsonb := '{}'::jsonb;
  admin_only_skipped text[] := '{}';
  _skipped integer;
begin
  if _uid is null or not public.is_member(_uid) then
    raise exception 'Not authorized to import workbook data';
  end if;
  _admin := public.has_role(_uid, 'admin');
  if _file_name is null or length(_file_name) > 255 then
    raise exception 'Invalid file name';
  end if;
  if _payload is null or jsonb_typeof(_payload) <> 'object' then
    raise exception 'The workbook payload is invalid.';
  end if;
  _skipped := case when jsonb_typeof(_payload -> 'skipped') = 'number' then (_payload ->> 'skipped')::numeric::integer else 0 end;

  -- access: 'admin' = administrators only; 'add_only' = staff add new rows but never overwrite; 'member' = staff add and update
  for config in
    select * from (values
      ('settings','business_settings','id','id,inventory_opening,accessories_opening,assets_opening,receivable_opening,payable_opening,prior_net_profit,start_month,reminder_days_ahead,updated_at','admin'),
      ('wallets','wallets','name','id,name,sort,starting_balance,correction,created_at','admin'),
      ('expense_categories','expense_categories','name','id,name,sort','member'),
      ('products','products','name','id,name,sku,usual_price,old_cost,earlier_investment,created_at','member'),
      ('orders','orders','order_no','id,order_date,order_no,customer_name,phone,address,product_name,qty,unit_price,delivery_charge,status,payment_received,wallet,courier_cost,design_cost,packaging_cost,boosting_cost,other_cost,created_at,updated_at','member'),
      ('inventory','inventory_purchases','fingerprint','id,purchase_date,product_name,pieces,amount,paid_from,note,fingerprint,created_at','member'),
      ('accessories','accessory_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at','add_only'),
      ('assets','asset_purchases','fingerprint','id,purchase_date,item,qty,rate,paid_from,note,fingerprint,created_at','add_only'),
      ('expenses','expenses','fingerprint','id,expense_date,category,description,amount,paid_from,fingerprint,created_at','add_only'),
      ('dues','dues','fingerprint','id,due_created,person,due_type,reason,amount,money_moved,wallet,settled,due_date,fingerprint,created_at','member'),
      ('shareholders','shareholders','name','id,name,initial_investment,share_pct,created_at','admin'),
      ('capital','capital_log','fingerprint','id,entry_date,shareholder,entry_type,amount,wallet,note,fingerprint,created_at','admin')
    ) as c(section, table_name, conflict_column, column_names, access)
  loop
    _rows := _payload -> config.section;
    if _rows is null or jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) = 0 then
      continue;
    end if;
    if config.access = 'admin' and not _admin then
      admin_only_skipped := admin_only_skipped || config.section;
      continue;
    end if;

    select
      string_agg(format('%I', c), ',' order by c),
      string_agg(case when c <> config.conflict_column and c not in ('id','created_at') then format('%I = excluded.%I', c, c) end, ',' order by c)
    into columns_sql, assignments_sql
    from unnest(string_to_array(config.column_names, ',')) as c;

    if config.access = 'add_only' and not _admin then
      conflict_sql := format('on conflict (%I) do nothing', config.conflict_column);
    else
      conflict_sql := format('on conflict (%I) do update set %s', config.conflict_column, assignments_sql);
    end if;

    execute format(
      'with upserted as (insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) %s returning (xmax = 0) as is_new) select count(*) filter (where is_new), count(*) filter (where not is_new) from upserted',
      config.table_name, columns_sql, columns_sql, config.table_name, conflict_sql
    ) into inserted_count, updated_count using _rows;

    total_inserted := total_inserted + inserted_count;
    total_updated := total_updated + updated_count;
    result_summary := result_summary || jsonb_build_object(config.section, jsonb_build_object('inserted', inserted_count, 'updated', updated_count));
  end loop;

  insert into public.import_logs (file_name, inserted, updated, skipped, issues, summary, imported_by)
  values (_file_name, total_inserted, total_updated, _skipped,
          case when jsonb_typeof(_payload -> 'issues') = 'array' then _payload -> 'issues' else '[]'::jsonb end,
          result_summary || jsonb_build_object('admin_only_skipped', to_jsonb(admin_only_skipped)), _uid);

  return jsonb_build_object('inserted', total_inserted, 'updated', total_updated, 'skipped', _skipped,
                            'summary', result_summary, 'admin_only_skipped', to_jsonb(admin_only_skipped));
end $$;

revoke execute on function public.import_workbook(jsonb, text) from public, anon;
grant execute on function public.import_workbook(jsonb, text) to authenticated;

-- 6. Fix: archiving purchases failed ------------------------------------------------------------
-- The archive rule read new.status on purchase tables, which have no status column, so archiving an
-- inventory, accessory or asset purchase raised "record new has no field status". Same rules, safe lookup.
create or replace function public.enforce_archive_rules() returns trigger
language plpgsql set search_path = public as $$
declare _date date; _row jsonb := to_jsonb(new);
begin
  if tg_op = 'UPDATE' and old.archived_at is not null and new.archived_at is not null then
    raise exception 'This record is archived. Restore it before editing.';
  end if;
  if new.archived_at is not null and (tg_op = 'INSERT' or old.archived_at is null) then
    _date := (_row ->> case when tg_table_name = 'orders' then 'order_date' else 'purchase_date' end)::date;
    if _date is null or _date > current_date - 30 then
      raise exception 'Records can only be archived once they are more than 30 days old.';
    end if;
    if tg_table_name = 'orders' and _row ->> 'status' = 'Pending' then
      raise exception 'Pending orders cannot be archived.';
    end if;
  end if;
  return new;
end $$;

-- 7. Private files ---------------------------------------------------------------------------
-- The app now opens documents and product images through the signed-in session instead of
-- shareable links, so every view re-checks team access. Make sure the bucket itself is private.
update storage.buckets set public = false where id = 'documents' and public;

-- Quick check after running (each should return one row):
--   select proname from pg_proc where proname in ('acting_as_admin','enforce_staff_money_rules');
--   select policyname from pg_policies where tablename = 'wallets' and policyname = 'admin update';

-- ---------- claim_my_invitations (email-code sign-in) ----------
create or replace function public.claim_my_invitations()
returns setof public.app_role
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _email text;
  inv record;
begin
  if _uid is null then
    return;
  end if;

  select u.email into _email
  from auth.users u
  where u.id = _uid
    and u.email is not null
    and u.email_confirmed_at is not null
    and u.email_confirmed_at is not null;

  if _email is null then
    return;
  end if;

  for inv in
    update public.invitations i
       set used_at = now()
     where i.used_at is null
       and lower(trim(i.email)) = lower(trim(_email))
    returning i.id, i.role
  loop
    insert into public.user_roles (user_id, role)
    values (_uid, inv.role)
    on conflict (user_id, role) do nothing;
    return next inv.role;
  end loop;
end;
$$;

revoke all on function public.claim_my_invitations() from public, anon;
grant execute on function public.claim_my_invitations() to authenticated;
