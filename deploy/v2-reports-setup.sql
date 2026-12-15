-- Edgy Outfit V2: period reports read from the ledger.
-- Run once in the Supabase SQL editor, after deploy/v2-orders-upgrade-setup.sql. Safe to re-run.
-- Read-only functions. They run as the signed-in user, so the ledger's member-only read rules apply.

-- Debit and credit totals per account for entries dated between _from and _to (inclusive).
create or replace function public.ledger_balances_between(_from date, _to date)
returns table (code text, name text, account_type text, total_debit numeric, total_credit numeric, net_debit numeric)
language sql stable security invoker set search_path = public as $$
  select a.code, a.name, a.account_type,
         coalesce(s.d, 0)::numeric(14,2),
         coalesce(s.c, 0)::numeric(14,2),
         (coalesce(s.d, 0) - coalesce(s.c, 0))::numeric(14,2)
  from public.ledger_accounts a
  left join (
    select l.account_code, sum(l.debit) as d, sum(l.credit) as c
    from public.ledger_lines l
    join public.ledger_entries e on e.id = l.entry_id
    where e.entry_date between _from and _to
    group by l.account_code
  ) s on s.account_code = a.code
  order by a.code
$$;

-- Net cash movement in money accounts (1000 to 1050) for entries dated between _from and _to, grouped by source.
create or replace function public.ledger_cash_by_source(_from date, _to date)
returns table (source_type text, net_in numeric)
language sql stable security invoker set search_path = public as $$
  select e.source_type, sum(l.debit - l.credit)::numeric(14,2)
  from public.ledger_lines l
  join public.ledger_entries e on e.id = l.entry_id
  where l.account_code in ('1000', '1010', '1020', '1030', '1040', '1050')
    and e.entry_date between _from and _to
  group by e.source_type
  order by e.source_type
$$;

revoke execute on function public.ledger_balances_between(date, date) from public, anon;
grant execute on function public.ledger_balances_between(date, date) to authenticated, service_role;
revoke execute on function public.ledger_cash_by_source(date, date) from public, anon;
grant execute on function public.ledger_cash_by_source(date, date) to authenticated, service_role;
