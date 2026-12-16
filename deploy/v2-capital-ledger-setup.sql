-- Edgy Outfit V2: shareholder capital posts to the central ledger.
-- Run after deploy/v2-ledger-setup.sql. Safe to re-run.
--
-- Investment:  Dr wallet account (cash, bank, bKash...)   Cr 3000 Share Capital
-- Withdrawal:  Dr 3100 Owner Drawings                      Cr wallet account
-- Edits post a reversal and a new journal when amount, date, type or wallet change. Deletes reverse.
-- A blank or unknown wallet has no ledger account, so the row is not posted (reported by the check query).

create table if not exists public.capital_ledger (
  source_id uuid primary key,
  entry_id uuid not null references public.ledger_entries(id),
  version integer not null default 1,
  amount numeric(14,2) not null,
  debit_account text not null,
  credit_account text not null,
  entry_date date not null
);
alter table public.capital_ledger enable row level security;
drop policy if exists "team read" on public.capital_ledger;
create policy "team read" on public.capital_ledger for select to authenticated
  using ((select public.is_member((select auth.uid()))));
grant select on public.capital_ledger to authenticated;
grant all on public.capital_ledger to service_role;

create or replace function public.capital_ledger_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  _cur public.capital_ledger;
  _amount numeric(14,2);
  _wallet_code text;
  _debit text;
  _credit text;
  _date date;
  _version integer;
  _entry uuid;
  _row_id uuid;
  _had boolean;
begin
  _row_id := case when tg_op = 'DELETE' then old.id else new.id end;
  select * into _cur from public.capital_ledger where source_id = _row_id;
  _had := found; -- read before any other query resets FOUND

  if tg_op = 'DELETE' then
    if _had then
      perform public.post_journal_internal(
        'capital-reverse:' || _row_id::text || ':' || _cur.version, current_date, 'reversal', _row_id::text,
        'Reversal of deleted capital entry',
        (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
           from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
      delete from public.capital_ledger where source_id = _row_id;
    end if;
    return old;
  end if;

  _amount := round(coalesce(new.amount, 0), 2);
  _date := new.entry_date;
  select ledger_code into _wallet_code from public.wallets
    where name = new.wallet and ledger_code is not null limit 1;
  if new.entry_type = 'Investment' then
    _debit := _wallet_code; _credit := '3000';
  elsif new.entry_type = 'Withdrawal' then
    _debit := '3100'; _credit := _wallet_code;
  else
    _debit := null; _credit := null;
  end if;

  -- Nothing to post yet (no wallet account, or unknown type): remove any old posting.
  if _amount <= 0 or _debit is null or _credit is null then
    if _had then
      perform public.post_journal_internal(
        'capital-reverse:' || new.id::text || ':' || _cur.version, current_date, 'reversal', new.id::text,
        'Correction of capital entry',
        (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
           from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
      delete from public.capital_ledger where source_id = new.id;
    end if;
    return new;
  end if;

  if _had and _cur.amount = _amount and _cur.debit_account = _debit and _cur.credit_account = _credit
     and _cur.entry_date = _date then
    return new;
  end if;

  if _had then
    perform public.post_journal_internal(
      'capital-reverse:' || new.id::text || ':' || _cur.version, current_date, 'reversal', new.id::text,
      'Correction of capital entry',
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
    _version := _cur.version + 1;
    delete from public.capital_ledger where source_id = new.id;
  else
    _version := 1;
  end if;

  _entry := public.post_journal_internal(
    'capital:' || new.id::text || ':' || _version, _date, 'capital', new.id::text,
    'Capital ' || new.entry_type || ': ' || coalesce(new.shareholder, ''),
    jsonb_build_array(
      jsonb_build_object('account_code', _debit, 'debit', _amount, 'credit', 0),
      jsonb_build_object('account_code', _credit, 'debit', 0, 'credit', _amount)),
    null);
  insert into public.capital_ledger (source_id, entry_id, version, amount, debit_account, credit_account, entry_date)
  values (new.id, _entry, _version, _amount, _debit, _credit, _date);
  return new;
end $$;

drop trigger if exists capital_log_ledger_sync on public.capital_log;
create trigger capital_log_ledger_sync
  after insert or update or delete on public.capital_log
  for each row execute function public.capital_ledger_sync();

revoke execute on function public.capital_ledger_sync() from public, anon, authenticated;
