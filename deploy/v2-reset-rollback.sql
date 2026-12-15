-- Edgy Outfit: undo the 01 Jan 2027 reset by copying transaction rows back from reset_backup_20261215.
-- Use only if the reset must be reversed. Run once in the Supabase SQL editor of the owner's project.
-- It empties the same transaction tables the reset emptied, then copies the backed-up rows into them.
-- Master data (products, wallets, shareholders, customers, settings, formulas) was never touched and is not changed here.

do $$
declare
  _backup constant text := 'reset_backup_20261215';
  _tables text[] := array[
    'orders', 'expenses', 'dues', 'inventory_purchases', 'accessory_purchases', 'asset_purchases', 'capital_log',
    'sales_orders', 'sales_order_items', 'sales_order_payments', 'sales_order_packaging', 'sales_order_ledger', 'sales_order_state',
    'order_ledger_entries', 'order_ledger_state', 'expense_ledger', 'purchase_ledger', 'due_ledger_entries', 'due_ledger_state',
    'fixed_assets', 'asset_depreciation', 'dtf_batches', 'dtf_batch_lines', 'dtf_usage', 'dtf_sales',
    'commission_entries', 'shareholder_entries', 'valuation_snapshots', 'report_snapshots',
    'ledger_lines', 'ledger_entries'];
  _restore text[] := array[]::text[];
  _t text;
begin
  if not exists (select 1 from pg_namespace where nspname = _backup) then
    raise exception 'no backup schema % found. Nothing was changed.', _backup;
  end if;
  foreach _t in array _tables loop
    if to_regclass(_backup || '.' || _t) is not null and to_regclass('public.' || _t) is not null then
      _restore := _restore || _t;
    end if;
  end loop;
  if array_length(_restore, 1) is null then raise exception 'backup has no tables to restore'; end if;

  -- Restored rows already carry their journals. Triggers must not post them again. Lasts for this transaction only.
  set local session_replication_role = replica;

  execute (select 'truncate table ' || string_agg(format('public.%I', t), ', ') || ' restart identity' from unnest(_restore) as t);
  -- Parents before children, so references and the balance check see complete journals.
  foreach _t in array array['ledger_entries', 'ledger_lines'] loop
    if _t = any(_restore) then execute format('insert into public.%I overriding system value select * from %I.%I', _t, _backup, _t); end if;
  end loop;
  foreach _t in array _restore loop
    if _t not in ('ledger_entries', 'ledger_lines') then
      execute format('insert into public.%I overriding system value select * from %I.%I', _t, _backup, _t);
    end if;
  end loop;
  raise notice 'Restored % tables from %', array_length(_restore, 1), _backup;
end $$;
