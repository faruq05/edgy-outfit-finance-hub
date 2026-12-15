-- Edgy Outfit V2: reset transaction data for the accounting period starting 01 January 2027.
-- RUN ONCE, in the Supabase SQL editor of the owner's own project, AFTER taking a Supabase backup.
--
-- What it does, in order:
--   1. Refuses to run if the backup schema already exists (so it cannot wipe data twice).
--   2. Copies every transaction table into schema reset_backup_20261215 (a full copy, kept for recovery).
--   3. Empties the transaction tables and the ledger (ledger_entries / ledger_lines), restarting identities.
-- What it keeps: products, wallets, shareholders, suppliers, customers, business settings, expense categories,
-- DTF sizes, commission people, formula settings and history, the chart of accounts, users and roles,
-- invitations, the activity log, documents, reminders and import logs.
--
-- Recovery: copy rows back from reset_backup_20261215 (the tables keep their names).

do $$
declare
  _backup constant text := 'reset_backup_20261215';
  _transactional text[] := array[
    'orders', 'expenses', 'dues', 'inventory_purchases', 'accessory_purchases', 'asset_purchases', 'capital_log',
    'sales_orders', 'sales_order_items', 'sales_order_payments', 'sales_order_packaging', 'sales_order_ledger', 'sales_order_state',
    'order_ledger_entries', 'order_ledger_state', 'expense_ledger', 'purchase_ledger', 'due_ledger_entries', 'due_ledger_state',
    'fixed_assets', 'asset_depreciation', 'dtf_batches', 'dtf_batch_lines', 'dtf_usage', 'dtf_sales',
    'commission_entries', 'shareholder_entries', 'valuation_snapshots', 'report_snapshots',
    'ledger_lines', 'ledger_entries'];
  _t text;
  _present text[] := array[]::text[];
begin
  if exists (select 1 from pg_namespace where nspname = _backup) then
    raise exception 'reset already ran: schema % exists. Nothing was changed.', _backup;
  end if;

  execute format('create schema %I', _backup);
  foreach _t in array _transactional loop
    if to_regclass('public.' || _t) is not null then
      execute format('create table %I.%I as table public.%I', _backup, _t, _t);
      _present := _present || _t;
    end if;
  end loop;

  -- One statement, so tables that reference each other are emptied together.
  if array_length(_present, 1) > 0 then
    execute (select 'truncate table ' || string_agg(format('public.%I', t), ', ') || ' restart identity'
             from unnest(_present) as t);
  end if;

  raise notice 'Backed up and emptied % tables. Backup schema: %', array_length(_present, 1), _backup;
end $$;
