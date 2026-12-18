-- Edgy Outfit V3 / part 1: access control, settings, parties, wallets, wallet ledger.
-- Run on a FRESH Supabase project. Files 01..05 in order. Each is one transaction.

create extension if not exists pg_cron;
insert into storage.buckets (id, name, public) values ('documents','documents',false)
  on conflict (id) do update set public = false;

-- ---------- roles ----------
create type public.app_role as enum ('admin','staff');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null, role public.app_role not null,
  created_at timestamptz not null default now(), unique (user_id, role));
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null, role public.app_role not null default 'staff',
  used_at timestamptz, created_at timestamptz not null default now());

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select (_user_id = auth.uid() or coalesce(auth.role(),'') not in ('authenticated','anon'))
     and exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
create or replace function public.is_member(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (_user_id = auth.uid() or coalesce(auth.role(),'') not in ('authenticated','anon'))
     and exists (select 1 from public.user_roles where user_id = _user_id) $$;
create or replace function public.acting_as_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then coalesce(auth.role(),'') not in ('authenticated','anon')
              else public.has_role(auth.uid(),'admin') end $$;
create or replace function public.acting_as_member()
returns boolean language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then coalesce(auth.role(),'') not in ('authenticated','anon')
              else public.is_member(auth.uid()) end $$;
create or replace function public.require_member() returns void language plpgsql stable security definer set search_path = public as $$
begin if not public.acting_as_member() then raise exception 'Not allowed: sign in as a team member'; end if; end $$;
create or replace function public.require_admin() returns void language plpgsql stable security definer set search_path = public as $$
begin if not public.acting_as_admin() then raise exception 'Not allowed: administrator only'; end if; end $$;
revoke execute on function public.has_role(uuid,public.app_role), public.is_member(uuid), public.acting_as_admin(), public.acting_as_member(), public.require_member(), public.require_admin() from public, anon;
grant execute on function public.has_role(uuid,public.app_role), public.is_member(uuid), public.acting_as_admin(), public.acting_as_member(), public.require_member(), public.require_admin() to authenticated, service_role;

create or replace function public.claim_my_invitations() returns setof public.app_role
language plpgsql security definer set search_path = public as $$
declare _uid uuid := auth.uid(); _email text; inv record;
begin
  if _uid is null then return; end if;
  select u.email into _email from auth.users u where u.id = _uid and u.email is not null and u.email_confirmed_at is not null;
  if _email is null then return; end if;
  for inv in update public.invitations i set used_at = now()
      where i.used_at is null and lower(trim(i.email)) = lower(trim(_email)) returning i.id, i.role loop
    insert into public.user_roles (user_id, role) values (_uid, inv.role) on conflict (user_id, role) do nothing;
    return next inv.role;
  end loop;
end $$;
revoke all on function public.claim_my_invitations() from public, anon;
grant execute on function public.claim_my_invitations() to authenticated;

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- transaction ids ----------
create table public.txn_counters (prefix text primary key, last_no bigint not null default 0);
create or replace function public.next_txn_id(_prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  insert into public.txn_counters (prefix, last_no) values (_prefix, 1)
    on conflict (prefix) do update set last_no = public.txn_counters.last_no + 1 returning last_no into n;
  return _prefix || '-' || lpad(n::text, 6, '0');
end $$;
revoke execute on function public.next_txn_id(text) from public, anon, authenticated;

-- ---------- settings ----------
create table public.business_settings (
  id int primary key default 1 check (id = 1),
  business_name text not null default 'Edgy Outfit',
  currency text not null default 'BDT',
  -- Ownership method must be confirmed by the owner before percentages change automatically.
  ownership_method text not null default 'unconfirmed' check (ownership_method in ('unconfirmed','shares','capital_ratio')),
  low_stock_default numeric not null default 5,
  reminder_days_ahead int not null default 7,
  updated_at timestamptz not null default now());
insert into public.business_settings (id) values (1);

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(), name text not null unique, sort int not null default 0,
  is_active boolean not null default true);
insert into public.expense_categories (name, sort) values
 ('Transportation',1),('Salary',2),('Rent',3),('Internet',4),('Phone',5),('Design Payment',6),
 ('Office/Shop',7),('Marketing',8),('Maintenance',9),('Other',10);

-- ---------- parties ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null, phone text, address text, note text,
  archived_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index customers_phone_uidx on public.customers (phone) where phone is not null and phone <> '';
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, phone text, address text, note text,
  archived_at timestamptz, created_at timestamptz not null default now());

-- ---------- wallets and the wallet ledger (single source of truth for cash) ----------
create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, kind text not null default 'Wallet',
  opening_balance numeric not null default 0, -- starting balance, not income
  is_active boolean not null default true, sort int not null default 0,
  created_at timestamptz not null default now());
insert into public.wallets (name, kind, sort) values
 ('Cash in Hand','Cash',1),('bKash','Mobile wallet',2),('Nagad','Mobile wallet',3),('Bank','Bank',4);

create table public.wallet_txns (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  wallet_id uuid not null references public.wallets(id),
  direction text not null check (direction in ('in','out')),
  amount numeric not null check (amount > 0),
  kind text not null check (kind in ('order_receipt','cod_settlement','customer_receipt','refund','purchase_payment','asset_payment',
    'expense','commission_payment','payable_repayment','loan_received','investment','transfer_in','transfer_out','correction','reversal')),
  txn_date date not null default current_date,
  note text, ref_type text, ref_id uuid,
  reverses uuid references public.wallet_txns(id),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  check (kind <> 'correction' or length(trim(coalesce(note,''))) >= 3));
create unique index wallet_txns_one_reversal on public.wallet_txns (reverses) where reverses is not null;
create index wallet_txns_wallet_idx on public.wallet_txns (wallet_id, txn_date);
create index wallet_txns_ref_idx on public.wallet_txns (ref_type, ref_id);

create or replace function public.wallet_txns_append_only() returns trigger language plpgsql as $$
begin raise exception 'The wallet ledger is append-only: record a reversal instead'; end $$;
create trigger wallet_txns_no_change before update or delete on public.wallet_txns
  for each row execute function public.wallet_txns_append_only();

-- Post one wallet movement. Internal: callers check permissions.
create or replace function public.wt_post(_wallet uuid, _dir text, _amount numeric, _kind text, _date date, _note text, _ref_type text, _ref_id uuid, _prefix text default 'WT')
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid; w record;
begin
  if _wallet is null then raise exception 'Choose a wallet: cash moved but no wallet was selected'; end if;
  select * into w from public.wallets where id = _wallet;
  if not found then raise exception 'Wallet not found'; end if;
  if not w.is_active then raise exception 'Wallet "%" is inactive', w.name; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  insert into public.wallet_txns (txn_no, wallet_id, direction, amount, kind, txn_date, note, ref_type, ref_id)
  values (public.next_txn_id(_prefix), _wallet, _dir, _amount, _kind, coalesce(_date, current_date), _note, _ref_type, _ref_id)
  returning id into _id;
  return _id;
end $$;

-- Reverse every not-yet-reversed wallet movement that belongs to one record.
create or replace function public.wt_reverse_ref(_ref_type text, _ref_id uuid, _reason text default null)
returns int language plpgsql security definer set search_path = public as $$
declare t record; n int := 0;
begin
  for t in select * from public.wallet_txns x where x.ref_type = _ref_type and x.ref_id = _ref_id and x.reverses is null
      and x.kind <> 'reversal' and not exists (select 1 from public.wallet_txns r where r.reverses = x.id) loop
    insert into public.wallet_txns (txn_no, wallet_id, direction, amount, kind, txn_date, note, ref_type, ref_id, reverses)
    values (public.next_txn_id('WT'), t.wallet_id, case t.direction when 'in' then 'out' else 'in' end, t.amount, 'reversal',
            current_date, coalesce(_reason, 'Reversal of ' || t.txn_no), t.ref_type, t.ref_id, t.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.wt_post(uuid,text,numeric,text,date,text,text,uuid,text), public.wt_reverse_ref(text,uuid,text) from public, anon, authenticated;

-- Wallet balance = opening + in - out. Reversal rows are ordinary opposite rows, so they net out.
create or replace view public.wallet_balances with (security_invoker = true) as
select w.id as wallet_id, w.name, w.kind, w.is_active, w.opening_balance,
  coalesce(sum(t.amount) filter (where t.direction = 'in' and t.kind not in ('transfer_in','correction','reversal')),0) as money_in,
  coalesce(sum(t.amount) filter (where t.direction = 'out' and t.kind not in ('transfer_out','correction','reversal')),0) as money_out,
  coalesce(sum(t.amount) filter (where t.kind = 'transfer_in'),0) as transfers_in,
  coalesce(sum(t.amount) filter (where t.kind = 'transfer_out'),0) as transfers_out,
  coalesce(sum(case t.direction when 'in' then t.amount else -t.amount end) filter (where t.kind in ('correction','reversal')),0) as corrections,
  w.opening_balance + coalesce(sum(case t.direction when 'in' then t.amount else -t.amount end),0) as balance
from public.wallets w left join public.wallet_txns t on t.wallet_id = w.id
group by w.id;

-- Manual correction: reason required (db check) and logged by the activity trigger.
create or replace function public.correct_wallet(_wallet uuid, _delta numeric, _reason text)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if _delta is null or _delta = 0 then raise exception 'Correction amount cannot be zero'; end if;
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'A reason is required for a manual correction'; end if;
  return public.wt_post(_wallet, case when _delta > 0 then 'in' else 'out' end, abs(_delta), 'correction', current_date, _reason, 'correction', null);
end $$;

-- ---------- activity log ----------
create table public.activity_log (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
  actor_id uuid, actor_email text, table_name text not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  record_id text, old_data jsonb, new_data jsonb);
create index activity_log_created_idx on public.activity_log (created_at desc);
create or replace function public.log_activity() returns trigger language plpgsql security definer set search_path = public as $$
declare _row jsonb;
begin
  if tg_op = 'DELETE' then _row := to_jsonb(old); else _row := to_jsonb(new); end if;
  insert into public.activity_log (actor_id, actor_email, table_name, action, record_id, old_data, new_data)
  values (auth.uid(), auth.jwt() ->> 'email', tg_table_name, tg_op, _row ->> 'id',
    case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
revoke execute on function public.log_activity() from public, anon, authenticated;

-- ---------- other shared tables ----------
create table public.reminders (
  id uuid primary key default gen_random_uuid(), title text not null, remind_date date not null,
  category text not null default 'General', recurrence text not null default 'none' check (recurrence in ('none','weekly','monthly','yearly')),
  done boolean not null default false, note text, created_at timestamptz not null default now());
create table public.documents (
  id uuid primary key default gen_random_uuid(), name text not null, storage_path text not null unique,
  category text not null default 'Other', linked_type text, linked_ref text, mime_type text, size_bytes bigint,
  uploaded_by uuid, created_at timestamptz not null default now());
create table public.import_logs (
  id uuid primary key default gen_random_uuid(), file_name text not null,
  inserted int not null default 0, updated int not null default 0, skipped int not null default 0,
  issues jsonb not null default '[]', summary jsonb not null default '{}',
  imported_by uuid default auth.uid(), created_at timestamptz not null default now());
create table public.report_snapshots (
  id uuid primary key default gen_random_uuid(), period_start date not null unique, data jsonb not null,
  created_at timestamptz not null default now());

create policy "team read docs" on storage.objects for select to authenticated using (bucket_id = 'documents' and (select public.is_member((select auth.uid()))));
create policy "team upload docs" on storage.objects for insert to authenticated with check (bucket_id = 'documents' and (select public.is_member((select auth.uid()))));
create policy "admin delete docs" on storage.objects for delete to authenticated using (bucket_id = 'documents' and (select public.has_role((select auth.uid()), 'admin')));

insert into public.invitations (email, role) values ('infoedgyoutfit@gmail.com','admin');
