-- V3: let signed-in team members run the posting and delete functions the screens call.
-- 05 removed EXECUTE from every definer function, which also blocked these screen calls
-- ("permission denied for function post_stock_entry"). Only the functions below are opened;
-- internal helpers (wt_post, sm_post, pb_create, next_txn_id, ...) stay closed.
-- Safe to re-run.
do $$
declare r record;
  names text[] := array[
    'adjust_stock','archive_record','business_valuation','cancel_order','correct_opening_investment','correct_wallet','dashboard_summary',
    'delete_commission_person','delete_customer','delete_expense_category','delete_order','delete_stock_item',
    'delete_supplier','delete_wallet','delete_wallet_txn','import_opening','pay_commission','post_asset',
    'post_expense','post_investment','post_stock_entry','post_transfer','receive_payment','record_order_payment',
    'repay_payable','save_order','take_valuation_snapshot','void_asset','void_commission_payment','void_expense',
    'void_investment','void_order_payment','void_payable','void_stock_entry','add_payable','add_opening_receivable',
    'record_loan','post_investment','edit_stock_entry','edit_expense','edit_asset','void_payable_payment','void_receivable_payment','void_transfer'];
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any(names) loop
    execute 'grant execute on function ' || r.sig || ' to authenticated';
  end loop;
end $$;
