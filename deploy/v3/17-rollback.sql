-- Undo of 17-commission-methods.sql. Commission already earned stays as recorded; new orders go back to the percentage rule.
-- Redeploy the previous build with it.
begin;
drop trigger if exists order_commission_terms on public.orders;
drop trigger if exists commission_entry_terms on public.commission_entries;
drop function if exists public.order_commission_terms(), public.commission_entry_terms();
create or replace function public.refresh_commission(_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e record; g numeric; a numeric;
begin
  select * into e from public.commission_entries where order_id = _order and voided_at is null;
  if not found then return; end if;
  select gross_profit into g from public.order_summary where id = _order and is_sale;
  if g is null then return; end if;
  a := round(greatest(g,0) * e.pct / 100, 2);
  if a = e.amount then return; end if;
  update public.commission_entries set voided_at = now() where id = e.id;
  insert into public.commission_entries (order_id, person_id, gross_profit, pct, amount) values (_order, e.person_id, g, e.pct, a);
end $$;
revoke execute on function public.refresh_commission(uuid) from public, anon, authenticated;
drop view public.commission_summary;
drop function public.commission_value(text, numeric, numeric, numeric);
alter table public.commission_people drop constraint commission_fixed_needs_amount, drop column method, drop column fixed_amount;
alter table public.orders drop column commission_method, drop column commission_fixed;
alter table public.commission_entries drop column method, drop column fixed_amount;
create view public.commission_summary with (security_invoker = true) as
select p.id, p.code, p.name, p.pct, p.is_active,
  coalesce(e.earned,0) as earned, coalesce(c.paid,0) as paid, coalesce(e.earned,0) - coalesce(c.paid,0) as remaining
from (select * from public.commission_people where voided_at is null) p
left join lateral (select sum(amount) as earned from public.commission_entries x where x.person_id = p.id and x.voided_at is null) e on true
left join lateral (select sum(amount) as paid from public.commission_payments x where x.person_id = p.id and x.voided_at is null) c on true;
revoke all on public.commission_summary from anon, authenticated;
grant select on public.commission_summary to authenticated, service_role;
commit;
notify pgrst, 'reload schema';
