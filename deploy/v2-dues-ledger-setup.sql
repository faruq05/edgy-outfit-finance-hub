-- Edgy Outfit V2: connects the existing Dues table to the central ledger.
-- Run once in the Supabase SQL editor, after deploy/v2-expense-ledger-setup.sql (it uses expense_account_code). Safe to re-run.
--
-- Mapping (no change to the Dues page is needed):
--   Receivable, money moved at start (we lent cash):  Dr 1100 Accounts Receivable; Cr the wallet
--   Receivable, no money moved, dated before 01 Jan 2027 (opening balance): Dr 1100; Cr 3200 Retained Earnings (opening equity)
--   Receivable, no money moved, dated 01 Jan 2027 or later (e.g. a refund owed to us): Dr 1100; Cr 4900 Sales Discount (contra-revenue)
--   Payable, money moved at start (we borrowed cash): Dr the wallet; Cr 2100 Loan Payable
--   Payable, no money moved (opening balance):        Dr 3200 Retained Earnings (opening equity); Cr 2000 Supplier Payable
--   Settlement of a receivable: Dr the wallet; Cr 1100.  Settlement of a payable: Dr 2100 or 2000; Cr the wallet.
--   Settlements never create revenue or expense. Loan principal is never income.
--
-- Changing the amount, type, money-moved flag, wallet or date reverses everything posted for that due and reposts it.
-- Assumptions to confirm: opening payables without cash go to Supplier Payable, and opening balances go to 3200.

create table if not exists public.due_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  -- No foreign key: the delete trigger must still see these rows.
  due_id uuid not null,
  kind text not null check (kind in ('principal', 'settlement')),
  entry_id uuid not null references public.ledger_entries(id),
  reversed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists due_ledger_entries_due_idx on public.due_ledger_entries (due_id);

create table if not exists public.due_ledger_state (
  due_id uuid primary key,
  posted_settled numeric(14,2) not null default 0,
  step integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.due_ledger_entries enable row level security;
alter table public.due_ledger_state enable row level security;
drop policy if exists "team read" on public.due_ledger_entries;
create policy "team read" on public.due_ledger_entries for select to authenticated
  using ((select public.is_member((select auth.uid()))));
drop policy if exists "team read" on public.due_ledger_state;
create policy "team read" on public.due_ledger_state for select to authenticated
  using ((select public.is_member((select auth.uid()))));
grant select on public.due_ledger_entries, public.due_ledger_state to authenticated;
grant all on public.due_ledger_entries, public.due_ledger_state to service_role;

-- Posts Dr/Cr for one amount, under a unique key, and records it against the due.
-- A negative amount posts the mirror image (used when a settlement is corrected downwards).
create or replace function public.due_post(_due uuid, _kind text, _key text, _date date,
  _debit text, _credit text, _amount numeric, _description text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  _entry uuid;
  _dr text := case when _amount >= 0 then _debit else _credit end;
  _cr text := case when _amount >= 0 then _credit else _debit end;
  _abs numeric(14,2) := abs(_amount);
begin
  if _abs = 0 then return null; end if;
  _entry := public.post_journal_internal(_key, _date, 'due', _due::text, _description,
    jsonb_build_array(
      jsonb_build_object('account_code', _dr, 'debit', _abs, 'credit', 0),
      jsonb_build_object('account_code', _cr, 'debit', 0, 'credit', _abs)), null);
  insert into public.due_ledger_entries (due_id, kind, entry_id) values (_due, _kind, _entry);
  return _entry;
end $$;

-- Reverses every entry still standing for a due.
create or replace function public.due_reverse_all(_due uuid, _tag text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select * from public.due_ledger_entries where due_id = _due and not reversed loop
    perform public.post_journal_internal(
      'due-reverse:' || r.id::text || ':' || _tag, current_date, 'reversal', _due::text,
      'Correction of due',
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = r.entry_id),
      r.entry_id);
    update public.due_ledger_entries set reversed = true where id = r.id;
  end loop;
end $$;

create or replace function public.dues_ledger_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  _cash text;
  _state public.due_ledger_state;
  _amount numeric(14,2);
  _delta numeric(14,2);
  _principal_changed boolean := false;
  _tag text;
  _settle_from text;
  _settle_to text;
begin
  if tg_op = 'DELETE' then
    perform public.due_reverse_all(old.id, 'delete');
    delete from public.due_ledger_state where due_id = old.id;
    return old;
  end if;

  _amount := round(coalesce(new.amount, 0), 2);
  _cash := public.expense_account_code(new.wallet);
  if tg_op = 'UPDATE' then
    _principal_changed := old.amount is distinct from new.amount or old.due_type is distinct from new.due_type
      or old.money_moved is distinct from new.money_moved or old.wallet is distinct from new.wallet
      or old.due_created is distinct from new.due_created;
  end if;

  insert into public.due_ledger_state (due_id) values (new.id) on conflict (due_id) do nothing;
  select * into _state from public.due_ledger_state where due_id = new.id for update;

  if tg_op = 'INSERT' or _principal_changed then
    if tg_op = 'UPDATE' then
      -- Reverse everything for this due, then post again with a fresh step number.
      perform public.due_reverse_all(new.id, 'step' || _state.step::text);
      _state.step := _state.step + 1;
      _state.posted_settled := 0;
    end if;
    perform public.due_post(new.id, 'principal',
      'due-principal:' || new.id::text || ':' || _state.step::text, new.due_created,
      case when new.due_type = 'Receivable' then '1100' when new.money_moved then _cash else '3200' end,
      case when new.due_type = 'Receivable' then (case when new.money_moved then _cash when new.due_created < date '2027-01-01' then '3200' else '4900' end)
           when new.money_moved then '2100' else '2000' end,
      _amount, 'Due: ' || coalesce(new.person, ''));
  end if;

  -- Settlement: whatever is newly settled since the last posting.
  _delta := round(coalesce(new.settled, 0) - _state.posted_settled, 2);
  if _delta <> 0 then
    if new.due_type = 'Receivable' then
      _settle_from := _cash; _settle_to := '1100';
    else
      _settle_from := case when new.money_moved then '2100' else '2000' end; _settle_to := _cash;
    end if;
    _tag := _state.step::text || ':' || _state.posted_settled::text || ':' || round(coalesce(new.settled, 0), 2)::text;
    perform public.due_post(new.id, 'settlement', 'due-settle:' || new.id::text || ':' || _tag, current_date,
      _settle_from, _settle_to, _delta, 'Settlement: ' || coalesce(new.person, ''));
  end if;

  update public.due_ledger_state
     set posted_settled = round(coalesce(new.settled, 0), 2), step = _state.step, updated_at = now()
   where due_id = new.id;
  return new;
end $$;

drop trigger if exists dues_ledger_sync on public.dues;
create trigger dues_ledger_sync
  after insert or update or delete on public.dues
  for each row execute function public.dues_ledger_sync();

revoke execute on function public.dues_ledger_sync() from public, anon, authenticated;
revoke execute on function public.due_post(uuid, text, text, date, text, text, numeric, text) from public, anon, authenticated;
revoke execute on function public.due_reverse_all(uuid, text) from public, anon, authenticated;
