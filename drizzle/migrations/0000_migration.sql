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