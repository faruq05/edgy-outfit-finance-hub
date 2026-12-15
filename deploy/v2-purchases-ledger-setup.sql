-- Edgy Outfit V2: connects the existing purchase tables to the central ledger.
-- Run once in the Supabase SQL editor, after deploy/v2-ledger-setup.sql and deploy/v2-expense-ledger-setup.sql. Safe to re-run.
--
-- Mapping (no change to the Purchases page is needed):
--   inventory_purchases: amount            Dr 1200 Product Inventory
--   accessory_purchases: qty × rate        Dr 1220 Supplies Inventory
--   asset_purchases:     qty × rate        Dr 1300 Fixed Assets at Cost (not an expense)
--   Credit: the paid-from wallet when paid_from is set; otherwise a payable
--           (2000 Supplier Payable, or 2010 Asset Payable for assets).
--
-- Edits post a reversal and a new journal only when the posted amount, date or accounts change.
-- Deletes reverse. Assumption to confirm: a blank paid_from means the purchase is on credit.

create table if not exists public.purchase_ledger (
  source_table text not null,
  source_id uuid not null,
  -- No foreign key: the delete trigger must still see these rows.
  entry_id uuid not null references public.ledger_entries(id),
  amount numeric(14,2) not null,
  debit_account text not null,
  credit_account text not null,
  purchase_date date not null,
  version integer not null default 1,
  primary key (source_table, source_id)
);

alter table public.purchase_ledger enable row level security;
drop policy if exists "team read" on public.purchase_ledger;
create policy "team read" on public.purchase_ledger for select to authenticated
  using ((select public.is_member((select auth.uid()))));
grant select on public.purchase_ledger to authenticated;
grant all on public.purchase_ledger to service_role;

create or replace function public.purchase_ledger_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  _cur public.purchase_ledger;
  _amount numeric(14,2);
  _debit text;
  _credit text;
  _date date;
  _label text;
  _entry uuid;
  _version integer;
  _row_id uuid;
begin
  if tg_table_name = 'inventory_purchases' then
    _amount := round(coalesce(case when tg_op = 'DELETE' then old.amount else new.amount end, 0), 2);
    _debit := '1200';
    _label := 'Inventory purchase';
  elsif tg_table_name = 'accessory_purchases' then
    _amount := round(coalesce(case when tg_op = 'DELETE' then old.qty * old.rate else new.qty * new.rate end, 0), 2);
    _debit := '1220';
    _label := 'Supplies purchase';
  else
    _amount := round(coalesce(case when tg_op = 'DELETE' then old.qty * old.rate else new.qty * new.rate end, 0), 2);
    _debit := '1300';
    _label := 'Asset purchase';
  end if;

  _row_id := case when tg_op = 'DELETE' then old.id else new.id end;
  _date := case when tg_op = 'DELETE' then old.purchase_date else new.purchase_date end;
  select * into _cur from public.purchase_ledger where source_table = tg_table_name and source_id = _row_id;

  if tg_op = 'DELETE' then
    if found then
      perform public.post_journal_internal(
        'purchase-reverse:' || tg_table_name || ':' || _row_id::text || ':' || _cur.version, current_date, 'reversal',
        _row_id::text, 'Reversal of deleted purchase',
        (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
           from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
      delete from public.purchase_ledger where source_table = tg_table_name and source_id = _row_id;
    end if;
    return old;
  end if;

  _credit := case when new.paid_from is null or btrim(new.paid_from) = ''
                  then (case when tg_table_name = 'asset_purchases' then '2010' else '2000' end)
                  else public.expense_account_code(new.paid_from) end;

  -- Unchanged posting: keep the existing journal.
  if found and _cur.amount = _amount and _cur.debit_account = _debit and _cur.credit_account = _credit
     and _cur.purchase_date = _date then
    return new;
  end if;

  if found then
    perform public.post_journal_internal(
      'purchase-reverse:' || tg_table_name || ':' || _row_id::text || ':' || _cur.version, current_date, 'reversal',
      _row_id::text, 'Correction of purchase',
      (select jsonb_agg(jsonb_build_object('account_code', account_code, 'debit', credit, 'credit', debit) order by line_no)
         from public.ledger_lines where entry_id = _cur.entry_id), _cur.entry_id);
    _version := _cur.version + 1;
    delete from public.purchase_ledger where source_table = tg_table_name and source_id = _row_id;
  else
    _version := 1;
  end if;

  if _amount > 0 then
    _entry := public.post_journal_internal(
      'purchase:' || tg_table_name || ':' || _row_id::text || ':' || _version, _date, 'purchase', _row_id::text,
      _label,
      jsonb_build_array(
        jsonb_build_object('account_code', _debit, 'debit', _amount, 'credit', 0),
        jsonb_build_object('account_code', _credit, 'debit', 0, 'credit', _amount)),
      null);
    insert into public.purchase_ledger (source_table, source_id, entry_id, amount, debit_account, credit_account, purchase_date, version)
    values (tg_table_name, _row_id, _entry, _amount, _debit, _credit, _date, _version);
  end if;
  return new;
end $$;

drop trigger if exists inventory_purchases_ledger_sync on public.inventory_purchases;
create trigger inventory_purchases_ledger_sync
  after insert or update or delete on public.inventory_purchases
  for each row execute function public.purchase_ledger_sync();

drop trigger if exists accessory_purchases_ledger_sync on public.accessory_purchases;
create trigger accessory_purchases_ledger_sync
  after insert or update or delete on public.accessory_purchases
  for each row execute function public.purchase_ledger_sync();

drop trigger if exists asset_purchases_ledger_sync on public.asset_purchases;
create trigger asset_purchases_ledger_sync
  after insert or update or delete on public.asset_purchases
  for each row execute function public.purchase_ledger_sync();

revoke execute on function public.purchase_ledger_sync() from public, anon, authenticated;
