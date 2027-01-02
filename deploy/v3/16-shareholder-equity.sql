-- Edgy Outfit V3 part 16: shareholder and investment rules (Developer Implementation Guide v1.1).
-- Opening ownership is permanent; equity investments dilute ownership by valuation; shareholder loans never do.
-- One transaction. Changes no existing amount or wallet entry. A copy of the touched tables is saved first.
-- Undo: 16-rollback.sql.
begin;

do $$
declare t text; s text := 'backup_equity_' || to_char(now() at time zone 'Asia/Dhaka', 'YYYYMMDD_HH24MISS');
begin
  execute format('create schema %I', s);
  execute format('revoke all on schema %I from public, anon, authenticated', s);
  foreach t in array array['shareholders','investments','valuation_snapshots','payables','business_settings','wallet_txns'] loop
    execute format('create table %I.%I as table public.%I', s, t, t);
  end loop;
end $$;

-- ---------- columns ----------
alter table public.shareholders add column opening_pct numeric check (opening_pct is null or opening_pct between 0 and 100);
alter table public.business_settings add column opening_locked_at timestamptz;

alter table public.investments
  alter column shareholder_id drop not null,
  add column investor_name text,
  add column investor_info text,
  add column investor_type text check (investor_type in ('new','existing')),
  add column status text not null default 'Confirmed' check (status in ('Pending','Confirmed','Reversed','Cancelled')),
  add column pre_value numeric, add column post_value numeric,
  add column pct_before numeric, add column pct_added numeric, add column pct_after numeric,
  add column valuation_basis text check (valuation_basis in ('records','manual')),
  add column approval_note text,
  add column confirm_seq bigint,
  add column confirmed_at timestamptz, add column confirmed_by uuid,
  add column reversed_at timestamptz, add column reversed_by uuid, add column reverse_reason text;
alter table public.investments drop constraint investments_entry_type_check;
alter table public.investments add constraint investments_entry_type_check check (entry_type in ('opening','new','loan'));
create sequence public.investment_confirm_seq;

update public.investments i set investor_name = s.name, investor_type = 'existing',
  status = case when i.voided_at is null then 'Confirmed' else 'Reversed' end,
  confirmed_at = i.created_at, confirmed_by = i.created_by, reversed_at = i.voided_at
from public.shareholders s where s.id = i.shareholder_id;

create table public.ownership_history (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  shareholder_id uuid not null references public.shareholders(id) on delete cascade,
  investment_id uuid references public.investments(id) on delete cascade,
  event text not null check (event in ('opening','investment','dilution','reversal')),
  event_date date not null default current_date,
  pct_before numeric not null, pct_after numeric not null,
  pre_value numeric, post_value numeric,
  created_at timestamptz not null default now(), created_by uuid default auth.uid()
);
alter table public.ownership_history enable row level security;
create policy "team select" on public.ownership_history for select using ((select public.is_member((select auth.uid()))));
revoke all on public.ownership_history from public, anon, authenticated;
grant select on public.ownership_history to authenticated;
grant all on public.ownership_history to service_role;

alter table public.valuation_snapshots drop constraint valuation_snapshots_source_check;
alter table public.valuation_snapshots add constraint valuation_snapshots_source_check check (source in ('manual','scheduled','investment'));

-- ---------- opening ownership ----------
-- The percentages already recorded for shareholders with opening capital become the permanent baseline.
update public.shareholders s set opening_pct = coalesce(s.ownership_pct, 0)
where exists (select 1 from public.investments i where i.shareholder_id = s.id and i.entry_type = 'opening' and i.status = 'Confirmed');
update public.business_settings set opening_locked_at = now()
where id = 1 and (select coalesce(sum(opening_pct), 0) from public.shareholders) = 100;
insert into public.ownership_history (shareholder_id, event, event_date, pct_before, pct_after)
select s.id, 'opening', coalesce((select min(inv_date) from public.investments i where i.shareholder_id = s.id and i.entry_type = 'opening'), current_date), 0, s.opening_pct
from public.shareholders s where s.opening_pct is not null;

-- Rows added by the opening import or by hand are filled in the same way.
create or replace function public.investment_defaults() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.investor_name is null then select name into new.investor_name from public.shareholders where id = new.shareholder_id; end if;
  if new.investor_type is null then new.investor_type := 'existing'; end if;
  if new.status = 'Confirmed' and new.confirmed_at is null then new.confirmed_at := now(); new.confirmed_by := auth.uid(); end if;
  return new;
end $$;
revoke execute on function public.investment_defaults() from public, anon, authenticated;
create trigger investment_defaults before insert on public.investments for each row execute function public.investment_defaults();

-- Ownership can only be changed by the functions below (or while the opening ownership is still being set up).
create or replace function public.guard_ownership() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('edgy.equity', true), '') = 'on'
     or (select opening_locked_at from public.business_settings where id = 1) is null then return new; end if;
  if tg_op = 'INSERT' and (coalesce(new.ownership_pct, 0) <> 0 or new.opening_pct is not null) then
    raise exception 'Opening ownership is approved. New ownership comes only from a New Investment.';
  elsif tg_op = 'UPDATE' and (new.ownership_pct is distinct from old.ownership_pct or new.opening_pct is distinct from old.opening_pct) then
    raise exception 'Ownership changes only through a New Investment or its reversal.';
  end if;
  return new;
end $$;
revoke execute on function public.guard_ownership() from public, anon, authenticated;
create trigger guard_ownership before insert or update on public.shareholders for each row execute function public.guard_ownership();
drop policy if exists "admin delete" on public.shareholders;

create or replace function public.approve_opening_ownership() returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if (select opening_locked_at from public.business_settings where id = 1) is not null then raise exception 'Opening ownership is already approved'; end if;
  if (select coalesce(sum(ownership_pct), 0) from public.shareholders where is_active) <> 100 then raise exception 'Opening ownership must total 100%% before it can be approved'; end if;
  perform set_config('edgy.equity', 'on', true);
  update public.shareholders set opening_pct = coalesce(ownership_pct, 0) where is_active;
  insert into public.ownership_history (shareholder_id, event, pct_before, pct_after)
    select id, 'opening', 0, opening_pct from public.shareholders where is_active;
  update public.business_settings set opening_locked_at = now() where id = 1;
  perform set_config('edgy.equity', '', true);
end $$;

-- ---------- one calculation, used by the preview and by the confirmation ----------
create or replace function public.equity_owners(_investor uuid, _amount numeric, _pre numeric, _name text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with post as (select _pre + _amount as v),
  rows as (
    select s.id, s.name, coalesce(s.ownership_pct, 0) as before, s.created_at from public.shareholders s
     where s.is_active or s.id = _investor
    union all select null, coalesce(nullif(trim(_name), ''), 'New investor'), 0, 'infinity'::timestamptz where _investor is null
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'investor', r.id is not distinct from _investor, 'before', r.before,
      'added', case when r.id is not distinct from _investor then _amount / p.v * 100 else 0 end,
      -- the investor takes what is left of 100, so rounding can never make the total drift
      'after', case when r.id is not distinct from _investor then 100 - r.others else r.diluted end) order by r.created_at, r.name), '[]'::jsonb)
  from (select x.*, coalesce(sum(x.diluted) filter (where x.id is distinct from _investor) over (), 0) as others
        from (select rows.*, rows.before * _pre / post.v as diluted from rows cross join post) x) r cross join post p
$$;
revoke execute on function public.equity_owners(uuid, numeric, numeric, text) from public, anon, authenticated;

create or replace function public.investment_preview(_shareholder uuid, _name text, _type text, _amount numeric, _manual_pre numeric default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb := public.business_valuation(); net numeric; pre numeric; total numeric; blocked text; manual boolean;
begin
  perform public.require_admin();
  net := (v->>'net_business_value')::numeric;
  manual := _type = 'new' and net <= 0;
  pre := case when manual then _manual_pre else net end;
  select coalesce(sum(ownership_pct), 0) into total from public.shareholders where is_active or id = _shareholder;
  if _type = 'new' then
    if (select opening_locked_at from public.business_settings where id = 1) is null then blocked := 'Approve the opening ownership first.';
    elsif abs(total - 100) > 0.000001 then blocked := 'Current ownership does not total 100%.';
    elsif manual and coalesce(pre, 0) <= 0 then blocked := 'Net Business Value is zero or negative. Enter an approved manual valuation.';
    end if;
  end if;
  return jsonb_build_object('total_assets', v->'total_assets', 'total_liabilities', v->'total_liabilities', 'net', net, 'needs_manual', manual,
    'pre', case when _type = 'loan' then net else pre end,
    'post', case when _type = 'loan' then net else pre + _amount end,
    'blocked', blocked,
    'owners', case when blocked is null and _type = 'new' and coalesce(_amount, 0) > 0 then public.equity_owners(_shareholder, _amount, pre, _name)
      else coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'investor', id = _shareholder, 'before', coalesce(ownership_pct, 0), 'added', 0, 'after', coalesce(ownership_pct, 0)) order by created_at, name)
        from public.shareholders where is_active or id = _shareholder), '[]'::jsonb) end);
end $$;

create or replace function public.investment_snapshot(_txn text, _label text, _v jsonb) returns void language sql security definer set search_path = public as $$
  insert into public.valuation_snapshots (snap_date, source, data, note, shareholders)
  select current_date, 'investment', _v, _label || ' ' || _txn,
    coalesce(jsonb_agg(jsonb_build_object('name', name, 'capital', capital, 'ownership_pct', ownership_pct,
      'value', round(coalesce(ownership_pct, 0) / 100 * (_v->>'net_business_value')::numeric, 2))), '[]'::jsonb)
  from public.shareholder_summary
$$;
revoke execute on function public.investment_snapshot(text, text, jsonb) from public, anon, authenticated;

create or replace function public.confirm_investment(_id uuid, _expected_pre numeric default null, _manual_pre numeric default null, _approval_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare i public.investments; v jsonb; v2 jsonb; net numeric; pre numeric; post numeric; total numeric; _sh uuid; o jsonb; me jsonb; basis text := 'records'; label text;
begin
  perform public.require_admin();
  -- one investment at a time, so each one is valued after the previous one is in
  perform pg_advisory_xact_lock(hashtext('edgy.investment'));
  select * into i from public.investments where id = _id for update;
  if not found or i.status <> 'Pending' then raise exception 'Only a pending investment can be confirmed'; end if;
  v := public.business_valuation(); net := (v->>'net_business_value')::numeric;
  if _expected_pre is not null and round(_expected_pre, 2) <> round(net, 2) then
    raise exception 'The business figures changed since this preview. Check the new preview and confirm again.'; end if;
  perform set_config('edgy.equity', 'on', true);
  _sh := i.shareholder_id;
  label := i.txn_no || ' · ' || case i.entry_type when 'loan' then 'Shareholder loan' else 'Shareholder investment' end || coalesce(' · ' || i.note, '');
  perform public.investment_snapshot(i.txn_no, 'Before', v);

  if i.entry_type = 'loan' then
    if _sh is null then raise exception 'A shareholder loan needs an existing shareholder'; end if;
    perform public.wt_post(i.wallet_id, 'in', i.amount, 'loan_received', i.inv_date, label, 'investment', i.id);
    perform public.pb_create('loan', null, i.investor_name, i.amount, i.inv_date, label, 'investment', i.id, null);
    select coalesce(ownership_pct, 0) into total from public.shareholders where id = _sh;
    v2 := public.business_valuation();
    update public.investments set pre_value = net, post_value = (v2->>'net_business_value')::numeric, pct_before = total, pct_added = 0, pct_after = total, valuation_basis = 'records' where id = _id;
  else
    if (select opening_locked_at from public.business_settings where id = 1) is null then raise exception 'Approve the opening ownership first'; end if;
    pre := net;
    if net <= 0 then
      if coalesce(_manual_pre, 0) <= 0 or length(trim(coalesce(_approval_note, ''))) < 3 then
        raise exception 'Net Business Value is zero or negative. Automatic ownership is stopped: enter a manual valuation and an approval note.'; end if;
      pre := _manual_pre; basis := 'manual';
    end if;
    if _sh is null then
      select id into _sh from public.shareholders where lower(trim(name)) = lower(trim(i.investor_name));
      if _sh is not null then
        if (select is_active from public.shareholders where id = _sh) then raise exception 'This shareholder already exists. Choose Existing Shareholder.'; end if;
        update public.shareholders set is_active = true, ownership_pct = 0 where id = _sh;
      else
        insert into public.shareholders (name, ownership_pct, note) values (trim(i.investor_name), 0, i.investor_info) returning id into _sh;
      end if;
    end if;
    select coalesce(sum(ownership_pct), 0) into total from public.shareholders where is_active;
    if abs(total - 100) > 0.000001 then raise exception 'Current ownership totals %, not 100. It has to be put right before a new investment.', round(total, 2); end if;
    post := pre + i.amount;
    perform public.wt_post(i.wallet_id, 'in', i.amount, 'investment', i.inv_date, label, 'investment', i.id);
    v2 := public.business_valuation();
    if basis = 'records' then
      if abs((v2->>'net_business_value')::numeric - post) > 0.005 then raise exception 'Other records changed while saving. Nothing was saved: try again.'; end if;
      post := (v2->>'net_business_value')::numeric;
    end if;
    o := public.equity_owners(_sh, i.amount, pre);
    for me in select * from jsonb_array_elements(o) loop
      update public.shareholders set ownership_pct = (me->>'after')::numeric where id = (me->>'id')::uuid;
      if (me->>'before')::numeric <> 0 or (me->>'after')::numeric <> 0 then
        insert into public.ownership_history (shareholder_id, investment_id, event, event_date, pct_before, pct_after, pre_value, post_value)
        values ((me->>'id')::uuid, i.id, case when (me->>'investor')::boolean then 'investment' else 'dilution' end, i.inv_date, (me->>'before')::numeric, (me->>'after')::numeric, pre, post);
      end if;
      if (me->>'investor')::boolean then
        update public.investments set pct_before = (me->>'before')::numeric, pct_added = (me->>'added')::numeric, pct_after = (me->>'after')::numeric where id = _id;
      end if;
    end loop;
    update public.investments set shareholder_id = _sh, pre_value = pre, post_value = post, valuation_basis = basis, approval_note = nullif(trim(coalesce(_approval_note, '')), '') where id = _id;
  end if;
  update public.investments set status = 'Confirmed', confirm_seq = nextval('public.investment_confirm_seq'), confirmed_at = now(), confirmed_by = auth.uid() where id = _id;
  perform public.investment_snapshot(i.txn_no, 'After', public.business_valuation());
  perform set_config('edgy.equity', '', true);
end $$;

-- Saves an investment as Pending, or confirms it in the same step.
create or replace function public.record_investment(_shareholder uuid, _name text, _info text, _type text, _amount numeric, _date date, _wallet uuid, _note text,
  _confirm boolean, _expected_pre numeric default null, _manual_pre numeric default null, _approval_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid(); n text;
begin
  perform public.require_admin();
  if _type not in ('new','loan') then raise exception 'Choose New Equity Investment or Shareholder Loan'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _wallet is null then raise exception 'Choose the wallet that received the money'; end if;
  if _shareholder is null then
    if _type = 'loan' then raise exception 'A shareholder loan needs an existing shareholder'; end if;
    n := trim(coalesce(_name, ''));
    if n = '' then raise exception 'Enter the new investor''s name'; end if;
    if exists (select 1 from public.shareholders where lower(trim(name)) = lower(n) and is_active) then raise exception 'This shareholder already exists. Choose Existing Shareholder.'; end if;
  else
    select name into n from public.shareholders where id = _shareholder and is_active;
    if n is null then raise exception 'Shareholder not found'; end if;
  end if;
  insert into public.investments (id, txn_no, shareholder_id, investor_name, investor_info, investor_type, entry_type, amount, inv_date, wallet_id, note, status)
  values (_id, public.next_txn_id('INV'), _shareholder, n, nullif(trim(coalesce(_info, '')), ''), case when _shareholder is null then 'new' else 'existing' end,
    _type, _amount, coalesce(_date, current_date), _wallet, nullif(trim(coalesce(_note, '')), ''), 'Pending');
  if _confirm then perform public.confirm_investment(_id, _expected_pre, _manual_pre, _approval_note); end if;
  return _id;
end $$;

create or replace function public.cancel_investment(_id uuid, _reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason, ''))) < 3 then raise exception 'A reason is required'; end if;
  update public.investments set status = 'Cancelled', voided_at = now(), reversed_at = now(), reversed_by = auth.uid(), reverse_reason = _reason where id = _id and status = 'Pending';
  if not found then raise exception 'Only a pending investment can be cancelled'; end if;
end $$;

-- Reversal of a confirmed equity investment or shareholder loan. The record and its history stay.
create or replace function public.reverse_investment(_id uuid, _reason text) returns void language plpgsql security definer set search_path = public as $$
declare i public.investments; later text; bal numeric; h record;
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason, ''))) < 3 then raise exception 'A reason is required'; end if;
  perform pg_advisory_xact_lock(hashtext('edgy.investment'));
  select * into i from public.investments where id = _id for update;
  if not found or i.status <> 'Confirmed' then raise exception 'Only a confirmed investment can be reversed'; end if;
  if i.entry_type = 'opening' then raise exception 'Opening investments are protected. Use Correct opening investment instead.'; end if;
  if i.entry_type = 'new' and i.confirm_seq is not null then
    select txn_no into later from public.investments where entry_type = 'new' and status = 'Confirmed' and confirm_seq > i.confirm_seq order by confirm_seq desc limit 1;
    if later is not null then raise exception 'Reverse % first: its ownership was worked out after this one.', later; end if;
  end if;
  select balance into bal from public.wallet_balances where wallet_id = i.wallet_id;
  if coalesce(bal, 0) < i.amount then raise exception 'The wallet does not hold enough money to give this back (balance %).', round(coalesce(bal, 0), 2); end if;
  perform set_config('edgy.equity', 'on', true);
  if i.entry_type = 'loan' then
    if exists (select 1 from public.payables p join public.payable_payments x on x.payable_id = p.id and x.voided_at is null where p.ref_type = 'investment' and p.ref_id = i.id) then
      raise exception 'Part of this loan was already repaid. Delete the repayment first.'; end if;
    update public.payables set voided_at = now() where ref_type = 'investment' and ref_id = i.id and voided_at is null;
  end if;
  perform public.wt_reverse_ref('investment', _id, _reason);
  for h in select * from public.ownership_history where investment_id = _id and event in ('investment','dilution') order by seq loop
    update public.shareholders set ownership_pct = h.pct_before where id = h.shareholder_id;
    insert into public.ownership_history (shareholder_id, investment_id, event, pct_before, pct_after) values (h.shareholder_id, _id, 'reversal', h.pct_after, h.pct_before);
  end loop;
  update public.investments set status = 'Reversed', voided_at = now(), reversed_at = now(), reversed_by = auth.uid(), reverse_reason = _reason where id = _id;
  -- a new investor with nothing else left is hidden; the history keeps the name
  if i.investor_type = 'new' then
    update public.shareholders s set is_active = false where s.id = i.shareholder_id and coalesce(s.ownership_pct, 0) = 0
      and not exists (select 1 from public.investments x where x.shareholder_id = s.id and x.status in ('Confirmed','Pending'));
  end if;
  perform public.investment_snapshot(i.txn_no, 'Reversed', public.business_valuation());
  perform set_config('edgy.equity', '', true);
end $$;

-- Deleting the wallet line of an investment (Cash & Accounts) goes through the same reversal.
create or replace function public.void_investment(_id uuid, _reason text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.reverse_investment(_id, coalesce(nullif(trim(coalesce(_reason, '')), ''), 'Deleted'));
end $$;

-- Only historical (opening) capital is recorded this way now. Money received today goes through record_investment.
create or replace function public.post_investment(_shareholder uuid, _type text, _amount numeric, _date date, _wallet uuid, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid();
begin
  perform public.require_admin();
  if _type <> 'opening' then raise exception 'Use New Investment for money received now'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if not exists (select 1 from public.shareholders where id = _shareholder) then raise exception 'Shareholder not found'; end if;
  insert into public.investments (id, txn_no, shareholder_id, entry_type, amount, inv_date, note)
  values (_id, public.next_txn_id('INV'), _shareholder, 'opening', _amount, coalesce(_date, current_date), _note);
  return _id;
end $$;

-- Setting up a fresh business only: partners who invested before the system started.
create or replace function public.add_shareholder(_name text, _pct numeric, _type text default 'old', _amount numeric default 0, _date date default null, _wallet uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  perform public.require_admin();
  if (select opening_locked_at from public.business_settings where id = 1) is not null then raise exception 'Opening ownership is approved. Add new people with New Investment.'; end if;
  if length(trim(coalesce(_name, ''))) = 0 then raise exception 'Shareholder name is required'; end if;
  if _type <> 'old' then raise exception 'Use New Investment for money received now'; end if;
  if exists (select 1 from public.shareholders where lower(trim(name)) = lower(trim(_name))) then raise exception 'This shareholder already exists'; end if;
  insert into public.shareholders (name, ownership_pct) values (trim(_name), _pct) returning id into _id;
  if coalesce(_amount, 0) > 0 then perform public.post_investment(_id, 'opening', _amount, _date, null, null); end if;
  return _id;
end $$;

create or replace function public.correct_opening_investment(_id uuid, _amount numeric, _reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o public.investments; _new uuid := gen_random_uuid();
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason, ''))) < 3 then raise exception 'A reason is required'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  select * into o from public.investments where id = _id and entry_type = 'opening' and status = 'Confirmed' for update;
  if not found then raise exception 'Opening investment not found'; end if;
  update public.investments set voided_at = now(), status = 'Reversed', reversed_at = now(), reversed_by = auth.uid(), reverse_reason = _reason,
    note = coalesce(note, '') || ' | Corrected: ' || _reason where id = _id;
  insert into public.investments (id, txn_no, shareholder_id, entry_type, amount, inv_date, note)
  values (_new, public.next_txn_id('INV'), o.shareholder_id, 'opening', _amount, o.inv_date, 'Correction of ' || o.txn_no || ': ' || _reason);
  return _new;
end $$;

-- A shareholder loan is removed only through its reversal, so that the cash goes back with it.
create or replace function public.guard_investment_loan() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.ref_type = 'investment' and old.voided_at is null and new.voided_at is not null and coalesce(current_setting('edgy.equity', true), '') <> 'on' then
    raise exception 'This is a shareholder loan. Reverse it on the Shareholders page.';
  end if;
  return new;
end $$;
revoke execute on function public.guard_investment_loan() from public, anon, authenticated;
create trigger guard_investment_loan before update on public.payables for each row execute function public.guard_investment_loan();

-- ---------- view: capital is opening + equity (never loans) ----------
create or replace view public.shareholder_summary with (security_invoker = true) as
with c as (
  select s.*,
    coalesce((select sum(amount) from public.investments i where i.shareholder_id = s.id and i.status = 'Confirmed' and i.entry_type = 'opening'), 0) as opening_capital,
    coalesce((select sum(amount) from public.investments i where i.shareholder_id = s.id and i.status = 'Confirmed' and i.entry_type = 'new'), 0) as equity_capital,
    (select max(h.event_date) from public.ownership_history h where h.shareholder_id = s.id) as changed_on
  from public.shareholders s where s.is_active
), t as (select sum(opening_capital + equity_capital) as cap, sum(shares) as sh from c)
select c.id, c.name, c.shares, c.ownership_pct as recorded_pct, c.opening_capital + c.equity_capital as capital,
  case when t.cap > 0 then round((c.opening_capital + c.equity_capital) / t.cap * 100, 4) else 0 end as capital_ratio_pct,
  case when t.sh > 0 and c.shares is not null then round(c.shares / t.sh * 100, 4) end as share_pct,
  c.ownership_pct, c.opening_capital, c.equity_capital, c.opening_pct, c.changed_on
from c cross join t;
grant select on public.shareholder_summary to authenticated;

-- ---------- rights ----------
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('approve_opening_ownership','investment_preview','confirm_investment','record_investment','cancel_investment',
      'reverse_investment','void_investment','post_investment','add_shareholder','correct_opening_investment') loop
    execute 'revoke execute on function ' || r.sig || ' from public, anon';
    execute 'grant execute on function ' || r.sig || ' to authenticated, service_role';
  end loop;
  -- dates are the Dhaka day, as everywhere else
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('approve_opening_ownership','investment_preview','confirm_investment','record_investment','cancel_investment',
      'reverse_investment','void_investment','post_investment','add_shareholder','correct_opening_investment','investment_snapshot','investment_defaults') loop
    execute 'alter function ' || r.sig || ' set "TimeZone" to ''Asia/Dhaka''';
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';

select (select count(*) from public.shareholders where opening_pct is not null) as partners,
  (select coalesce(sum(opening_pct), 0) from public.shareholders) as opening_total_pct,
  (select opening_locked_at is not null from public.business_settings where id = 1) as opening_locked,
  (select count(*) from public.investments) as investment_records,
  (select max(nspname::text) from pg_namespace where nspname ~ '^backup_equity_[0-9]{8}_[0-9]{6}$') as backup_saved_in;
