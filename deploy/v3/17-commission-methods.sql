-- Edgy Outfit V3 part 17: three commission methods per person.
--   gross: rate x order gross profit (the existing rule; every existing person and order stays on it)
--   net:   rate x net profit, where net = gross - commission, so commission = gross x rate / (100 + rate)
--   fixed: the same amount for every confirmed or delivered order, whatever its profit
-- A percentage method pays nothing on a loss. An order keeps the method and rate it was first saved with.
-- One transaction. Changes no recorded amount. Undo: 17-rollback.sql.
begin;

alter table public.commission_people
  add column method text not null default 'gross' check (method in ('net','gross','fixed')),
  add column fixed_amount numeric not null default 0 check (fixed_amount >= 0);
alter table public.commission_people add constraint commission_fixed_needs_amount check (method <> 'fixed' or fixed_amount > 0);
alter table public.orders
  add column commission_method text check (commission_method in ('net','gross','fixed')),
  add column commission_fixed numeric;
alter table public.commission_entries
  add column method text not null default 'gross' check (method in ('net','gross','fixed')),
  add column fixed_amount numeric not null default 0;
update public.orders set commission_method = 'gross', commission_fixed = 0 where commission_person_id is not null;

create or replace function public.commission_value(_method text, _pct numeric, _fixed numeric, _gross numeric) returns numeric
language sql immutable set search_path = public as $$
  select round(case _method when 'fixed' then coalesce(_fixed, 0)
    when 'net' then greatest(_gross, 0) * _pct / (100 + _pct)
    else greatest(_gross, 0) * _pct / 100 end, 2)
$$;

-- The order takes the person's method when the person is first put on it.
create or replace function public.order_commission_terms() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.commission_person_id is null then
    new.commission_method := null; new.commission_fixed := null;
  elsif tg_op = 'INSERT' or new.commission_person_id is distinct from old.commission_person_id or new.commission_method is null then
    select method, case when method = 'fixed' then fixed_amount else 0 end into new.commission_method, new.commission_fixed
      from public.commission_people where id = new.commission_person_id;
    -- the percentage belongs to the person just chosen; a fixed amount has none
    select case when method = 'fixed' then 0 else pct end into new.commission_pct from public.commission_people where id = new.commission_person_id;
  end if;
  return new;
end $$;
create trigger order_commission_terms before insert or update of commission_person_id, commission_pct on public.orders
  for each row execute function public.order_commission_terms();

-- Every earned commission is worked out from the order's own terms.
create or replace function public.commission_entry_terms() returns trigger language plpgsql security definer set search_path = public as $$
begin
  select coalesce(commission_method, 'gross'), coalesce(commission_fixed, 0), coalesce(commission_pct, 0)
    into new.method, new.fixed_amount, new.pct from public.orders where id = new.order_id;
  new.amount := public.commission_value(new.method, new.pct, new.fixed_amount, new.gross_profit);
  return new;
end $$;
create trigger commission_entry_terms before insert on public.commission_entries for each row execute function public.commission_entry_terms();

-- after a refund
create or replace function public.refresh_commission(_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e record; g numeric;
begin
  select * into e from public.commission_entries where order_id = _order and voided_at is null;
  if not found then return; end if;
  select gross_profit into g from public.order_summary where id = _order and is_sale;
  if g is null or public.commission_value(e.method, e.pct, e.fixed_amount, g) = e.amount then return; end if;
  update public.commission_entries set voided_at = now() where id = e.id;
  insert into public.commission_entries (order_id, person_id, gross_profit, pct, amount) values (_order, e.person_id, g, e.pct, 0);
end $$;

create or replace view public.commission_summary with (security_invoker = true) as
select p.id, p.code, p.name, p.pct, p.is_active,
  coalesce(e.earned,0) as earned, coalesce(c.paid,0) as paid, coalesce(e.earned,0) - coalesce(c.paid,0) as remaining,
  p.method, p.fixed_amount
from (select * from public.commission_people where voided_at is null) p
left join lateral (select sum(amount) as earned from public.commission_entries x where x.person_id = p.id and x.voided_at is null) e on true
left join lateral (select sum(amount) as paid from public.commission_payments x where x.person_id = p.id and x.voided_at is null) c on true;

revoke execute on function public.order_commission_terms(), public.commission_entry_terms(), public.refresh_commission(uuid) from public, anon, authenticated;
revoke execute on function public.commission_value(text, numeric, numeric, numeric) from public, anon;
grant execute on function public.commission_value(text, numeric, numeric, numeric) to authenticated, service_role;
grant select on public.commission_summary to authenticated, service_role;

commit;
notify pgrst, 'reload schema';

select (select count(*) from public.commission_people) as people, (select count(*) from public.commission_people where method = 'gross') as on_gross_profit,
  (select count(*) from public.orders where commission_method is not null) as orders_with_commission,
  (select coalesce(sum(amount), 0) from public.commission_entries where voided_at is null) as commission_earned_unchanged;
