-- Edgy Outfit V2: connects the existing Expenses table to the central ledger.
-- Run once in the Supabase SQL editor, after deploy/v2-ledger-setup.sql. Safe to re-run.
--
-- How it works (no change to the Expenses page is needed):
--   * Each expense row posts one journal: Dr Operating Expenses; Cr the wallet's ledger account.
--   * Editing an expense reverses its current journal and posts the corrected one (never edits history).
--   * Deleting an expense reverses its journal.
--   * Wallets map to ledger accounts through wallets.ledger_code. Unmapped wallets post to 1400 Other Assets
--     so the owner can see and reconcile them; nothing is silently lost.
--
-- Assumptions to confirm with the owner: every expense category posts to 5100 for now, and unmapped wallets go to 1400.

alter table public.wallets add column if not exists ledger_code text references public.ledger_accounts(code);

-- Default mapping for the standard wallets (only where not already set).
update public.wallets set ledger_code = '1000' where ledger_code is null and lower(name) in ('cash in hand', 'cash');
update public.wallets set ledger_code = '1010' where ledger_code is null and lower(name) = 'bank';
update public.wallets set ledger_code = '1020' where ledger_code is null and lower(name) = 'bkash';
update public.wallets set ledger_code = '1030' where ledger_code is null and lower(name) = 'nagad';
update public.wallets set ledger_code = '1040' where ledger_code is null and lower(name) = 'rocket';
update public.wallets set ledger_code = '1050' where ledger_code is null and lower(name) like '%courier%';

-- Which journal currently stands for each expense row.
create table if not exists public.expense_ledger (
  -- No foreign key on purpose: a cascade would remove this row before the delete trigger can reverse the journal.
  expense_id uuid primary key,
  version integer not null default 1,
  entry_id uuid not null references public.ledger_entries(id),
  updated_at timestamptz not null default now()
);

alter table public.expense_ledger enable row level security;
drop policy if exists "team read" on public.expense_ledger;
create policy "team read" on public.expense_ledger for select to authenticated
  using ((select public.is_member((select auth.uid()))));
grant select on public.expense_ledger to authenticated;
grant all on public.expense_ledger to service_role;

create or replace function public.expense_account_code(_paid_from text)
returns text language sql stable set search_path = public as $$
  select coalesce(
    (select w.ledger_code from public.wallets w where w.name = _paid_from and w.ledger_code is not null limit 1),
    '1400')
$$;

create or replace function public.expense_ledger_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  _cur public.expense_ledger;
  _ver integer;
  _entry uuid;
  _amount numeric(14,2);
  _credit text;
begin
  if tg_op = 'DELETE' then
    select * into _cur from public.expense_ledger where expense_id = old.id;
    if found then
      perform public.post_journal_internal(
        'expense-reverse:' || old.id::text || ':' || _cur.version, current_date, 'reversal', old.id::text,
        'Reversal of deleted expense', (select jsonb_agg(jsonb_build_object('account_code', account_code,
            'debit', credit, 'credit', debit) order by line_no)
          from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
      delete from public.expense_ledger where expense_id = old.id;
    end if;
    return old;
  end if;

  _amount := round(coalesce(new.amount, 0), 2);
  _credit := public.expense_account_code(new.paid_from);
  select * into _cur from public.expense_ledger where expense_id = new.id;

  if found then
    -- Nothing that affects the ledger changed: keep the current journal.
    if _cur.entry_id is not null and not (tg_op = 'UPDATE' and (
         old.amount is distinct from new.amount or old.expense_date is distinct from new.expense_date
         or old.paid_from is distinct from new.paid_from or old.category is distinct from new.category)) then
      return new;
    end if;
    perform public.post_journal_internal(
      'expense-reverse:' || new.id::text || ':' || _cur.version, current_date, 'reversal', new.id::text,
      'Correction of expense', (select jsonb_agg(jsonb_build_object('account_code', account_code,
          'debit', credit, 'credit', debit) order by line_no)
        from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
    _ver := _cur.version + 1;
  else
    _ver := 1;
  end if;

  if _amount > 0 then
    _entry := public.post_journal_internal(
      'expense:' || new.id::text || ':' || _ver, new.expense_date, 'expense', new.id::text,
      'Expense: ' || coalesce(new.category, ''),
      jsonb_build_array(
        jsonb_build_object('account_code', '5100', 'debit', _amount, 'credit', 0),
        jsonb_build_object('account_code', _credit, 'debit', 0, 'credit', _amount)),
      null);
    insert into public.expense_ledger (expense_id, version, entry_id) values (new.id, _ver, _entry)
    on conflict (expense_id) do update set version = excluded.version, entry_id = excluded.entry_id, updated_at = now();
  else
    -- Zero-value expenses have no journal; drop any prior one (already reversed above).
    delete from public.expense_ledger where expense_id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists expenses_ledger_sync on public.expenses;
create trigger expenses_ledger_sync
  after insert or update or delete on public.expenses
  for each row execute function public.expense_ledger_sync();

revoke execute on function public.expense_ledger_sync() from public, anon, authenticated;
revoke execute on function public.expense_account_code(text) from public, anon;
grant execute on function public.expense_account_code(text) to authenticated, service_role;
