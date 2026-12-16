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

-- Cash flow statement (ledger based). Each entry that moves cash is put in one section by the
-- non-cash accounts it touches: investing (fixed assets), financing (share capital, owner
-- drawings, owner and loan balances), otherwise operating. Transfers between money accounts net to zero.
create or replace function public.ledger_cash_flow(_from date, _to date)
returns table (section text, source_type text, net numeric)
language sql stable security invoker set search_path = public as $$
  with cash_entries as (
    select l.entry_id, sum(l.debit - l.credit) as cash_net
    from public.ledger_lines l
    join public.ledger_entries e on e.id = l.entry_id
    where l.account_code in ('1000', '1010', '1020', '1030', '1040', '1050')
      and e.entry_date between _from and _to
    group by l.entry_id
  ),
  classed as (
    select c.entry_id, c.cash_net,
      case
        when exists (select 1 from public.ledger_lines x where x.entry_id = c.entry_id and x.account_code in ('1300', '1310')) then 'investing'
        when exists (select 1 from public.ledger_lines x where x.entry_id = c.entry_id and x.account_code in ('3000', '3010', '3100', '2100', '2210')) then 'financing'
        else 'operating'
      end as section
    from cash_entries c
    where c.cash_net <> 0
  )
  select k.section, e.source_type, sum(k.cash_net)::numeric(14,2)
  from classed k
  join public.ledger_entries e on e.id = k.entry_id
  group by k.section, e.source_type
  order by k.section, e.source_type
$$;

revoke execute on function public.ledger_cash_flow(date, date) from public, anon;
grant execute on function public.ledger_cash_flow(date, date) to authenticated, service_role;
