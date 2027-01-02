-- Undo of 16-shareholder-equity.sql: removes the new rules and columns and puts back the old functions.
-- Run 04's old screen version with it (redeploy the previous build). Investments recorded AFTER part 16 stay as
-- plain records: reverse them on the site first if they should not count.
begin;
do $$
begin
  if exists (select 1 from public.investments where entry_type = 'loan' or status in ('Pending','Confirmed') and entry_type = 'new' and confirm_seq is not null) then
    raise exception 'There are investments or loans made with the new rules. Reverse or cancel them first. Nothing was changed.';
  end if;
end $$;
drop trigger if exists guard_ownership on public.shareholders;
drop trigger if exists investment_defaults on public.investments;
drop trigger if exists guard_investment_loan on public.payables;
drop function if exists public.guard_ownership(), public.investment_defaults(), public.guard_investment_loan(),
  public.approve_opening_ownership(), public.investment_preview(uuid, text, text, numeric, numeric),
  public.record_investment(uuid, text, text, text, numeric, date, uuid, text, boolean, numeric, numeric, text),
  public.confirm_investment(uuid, numeric, numeric, text), public.cancel_investment(uuid, text), public.reverse_investment(uuid, text),
  public.equity_owners(uuid, numeric, numeric, text), public.investment_snapshot(text, text, jsonb);

create or replace function public.void_investment(_id uuid, _reason text default null) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if exists (select 1 from public.investments where id = _id and entry_type = 'opening') then raise exception 'Opening investments are protected. Use Correct opening investment instead.'; end if;
  if not exists (select 1 from public.investments where id = _id and voided_at is null) then raise exception 'Investment not found or already void'; end if;
  perform public.wt_reverse_ref('investment', _id, _reason);
  update public.investments set voided_at = now() where id = _id;
end $$;

create or replace function public.post_investment(_shareholder uuid, _type text, _amount numeric, _date date, _wallet uuid, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid := gen_random_uuid();
begin
  perform public.require_admin();
  if _type not in ('opening','new') then raise exception 'Investment must be opening or new'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if not exists (select 1 from public.shareholders where id = _shareholder) then raise exception 'Shareholder not found'; end if;
  if _type = 'new' and _wallet is null then raise exception 'Choose the wallet that received the money'; end if;
  insert into public.investments (id, txn_no, shareholder_id, entry_type, amount, inv_date, wallet_id, note)
  values (_id, public.next_txn_id('INV'), _shareholder, _type, _amount, coalesce(_date,current_date), case when _type='new' then _wallet end, _note);
  if _type = 'new' then perform public.wt_post(_wallet, 'in', _amount, 'investment', _date, coalesce(_note,'Shareholder investment'), 'investment', _id); end if;
  return _id;
end $$;

create or replace function public.add_shareholder(_name text, _pct numeric, _type text default 'old', _amount numeric default 0, _date date default null, _wallet uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  perform public.require_admin();
  if length(trim(coalesce(_name,''))) = 0 then raise exception 'Shareholder name is required'; end if;
  if exists (select 1 from public.shareholders where lower(trim(name)) = lower(trim(_name))) then raise exception 'This shareholder already exists'; end if;
  if _type not in ('old','new') then raise exception 'Choose OLD or NEW'; end if;
  insert into public.shareholders (name, ownership_pct) values (trim(_name), _pct) returning id into _id;
  if coalesce(_amount,0) > 0 then perform public.post_investment(_id, case _type when 'old' then 'opening' else 'new' end, _amount, _date, _wallet, null); end if;
  return _id;
end $$;

create or replace function public.correct_opening_investment(_id uuid, _amount numeric, _reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o record; _new uuid := gen_random_uuid();
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'A reason is required'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  select * into o from public.investments where id = _id and entry_type = 'opening' and voided_at is null;
  if not found then raise exception 'Opening investment not found'; end if;
  update public.investments set voided_at = now(), note = coalesce(note,'') || ' | Corrected: ' || _reason where id = _id;
  insert into public.investments (id, txn_no, shareholder_id, entry_type, amount, inv_date, note)
  values (_new, public.next_txn_id('INV'), o.shareholder_id, 'opening', _amount, o.inv_date, 'Correction of ' || o.txn_no || ': ' || _reason);
  return _new;
end $$;

drop view public.shareholder_summary;
create view public.shareholder_summary with (security_invoker = true) as
with c as (select s.id, s.name, s.shares, s.ownership_pct, s.is_active, s.note, s.created_at,
    coalesce((select sum(amount) from public.investments i where i.shareholder_id = s.id and i.voided_at is null), 0) as capital
  from public.shareholders s where s.is_active), t as (select sum(capital) as cap, sum(shares) as sh from c)
select c.id, c.name, c.shares, c.ownership_pct as recorded_pct, c.capital,
  case when t.cap > 0 then round(c.capital / t.cap * 100, 4) else 0 end as capital_ratio_pct,
  case when t.sh > 0 and c.shares is not null then round(c.shares / t.sh * 100, 4) end as share_pct, c.ownership_pct
from c cross join t;
grant select on public.shareholder_summary to authenticated;

drop table public.ownership_history;
delete from public.valuation_snapshots where source = 'investment';
alter table public.valuation_snapshots drop constraint valuation_snapshots_source_check;
alter table public.valuation_snapshots add constraint valuation_snapshots_source_check check (source in ('manual','scheduled'));
delete from public.investments where status in ('Pending','Cancelled');
alter table public.investments drop constraint investments_entry_type_check;
alter table public.investments add constraint investments_entry_type_check check (entry_type in ('opening','new'));
alter table public.investments alter column shareholder_id set not null,
  drop column investor_name, drop column investor_info, drop column investor_type, drop column status, drop column pre_value, drop column post_value,
  drop column pct_before, drop column pct_added, drop column pct_after, drop column valuation_basis, drop column approval_note, drop column confirm_seq,
  drop column confirmed_at, drop column confirmed_by, drop column reversed_at, drop column reversed_by, drop column reverse_reason;
drop sequence public.investment_confirm_seq;
alter table public.shareholders drop column opening_pct;
alter table public.business_settings drop column opening_locked_at;
create policy "admin delete" on public.shareholders for delete using ((select public.has_role((select auth.uid()), 'admin'::app_role)));
commit;
notify pgrst, 'reload schema';
