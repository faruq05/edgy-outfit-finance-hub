-- Edgy Outfit V3 developer acceptance tests (PDF section 11) plus extra rules.
-- Runs everything inside one transaction and always ends with an exception, so nothing is kept.
-- Result is returned in the error text: "RESULT: ..." (all passed) or "FAILED: <test>".
create or replace function pg_temp.acceptance() returns text language plpgsql as $test$
declare
  log text := ''; w_cash uuid; w_bk uuid; w_ng uuid; w_bank uuid; it uuid; it2 uuid; acc uuid; cp uuid; sup uuid;
  cash0 numeric; inv0 numeric; pay0 numeric; v numeric; o uuid; o2 uuid; o3 uuid; s record; st record; pid uuid; recid uuid; d jsonb; cat uuid;
  profit0 numeric; sh uuid; cap0 numeric; heat0 numeric; exp0 numeric; c0 numeric; msg text;
begin
  select id into w_cash from wallets where name='Cash in Hand'; select id into w_bk from wallets where name='bKash';
  select id into w_ng from wallets where name='Nagad'; select id into w_bank from wallets where name='Bank';
  update wallets set opening_balance = 10000 where id in (w_cash, w_bk, w_ng, w_bank);

  -- T1 Old stock worth 5,000: inventory +5,000, cash unchanged
  insert into stock_items (module, sku, name, selling_price) values ('product','SKU-1','Tee Black',800) returning id into it;
  cash0 := (select sum(balance) from wallet_balances); inv0 := (select sum(stock_value) from stock_item_summary);
  perform post_stock_entry(it, 'old', 50, 100, current_date, 'opening');
  if (select sum(stock_value) from stock_item_summary) - inv0 <> 5000 then raise exception 'FAILED: T1 inventory'; end if;
  if (select sum(balance) from wallet_balances) <> cash0 then raise exception 'FAILED: T1 cash changed'; end if;
  if exists (select 1 from payables) or exists (select 1 from expenses) then raise exception 'FAILED: T1 created payable/expense'; end if;
  log := log || 'T1 ok; ';

  -- T2 New stock 2,000 paid from bKash
  inv0 := (select sum(stock_value) from stock_item_summary);
  perform post_stock_entry(it, 'new', 20, 100, current_date, null, null, null, w_bk, null);
  if (select sum(stock_value) from stock_item_summary) - inv0 <> 2000 then raise exception 'FAILED: T2 inventory'; end if;
  if (select balance from wallet_balances where wallet_id = w_bk) <> 8000 then raise exception 'FAILED: T2 bKash'; end if;
  log := log || 'T2 ok; ';

  -- T3 New 3,000, pay 1,000: wallet -1,000, payable +2,000
  insert into stock_items (module, name) values ('accessory','Poly bag') returning id into acc;
  insert into suppliers (name) values ('Test Supplier') returning id into sup;
  inv0 := (select sum(stock_value) from stock_item_summary); cash0 := (select sum(balance) from wallet_balances);
  perform post_stock_entry(acc, 'new', 300, 10, current_date, null, sup, null, w_cash, 1000);
  if (select sum(stock_value) from stock_item_summary) - inv0 <> 3000 then raise exception 'FAILED: T3 inventory'; end if;
  if cash0 - (select sum(balance) from wallet_balances) <> 1000 then raise exception 'FAILED: T3 wallet'; end if;
  if (select sum(remaining) from payables_summary where kind='purchase') <> 2000 then raise exception 'FAILED: T3 payable'; end if;
  log := log || 'T3 ok; ';

  -- T4 Transfer 500 bKash -> Nagad
  cash0 := (select sum(balance) from wallet_balances);
  perform post_transfer(w_bk, w_ng, 500, current_date, 'x');
  if (select balance from wallet_balances where wallet_id=w_bk) <> 7500 or (select balance from wallet_balances where wallet_id=w_ng) <> 10500 then raise exception 'FAILED: T4 wallets'; end if;
  if (select sum(balance) from wallet_balances) <> cash0 then raise exception 'FAILED: T4 total cash'; end if;
  log := log || 'T4 ok; ';

  -- T5 COD 1,000; order costs 600; commission 10% => gross 400, commission 40, net 360
  insert into commission_people (name, pct) values ('Rafi', 10) returning id into cp;
  insert into stock_items (module, name, selling_price) values ('product','Cost300 Tee',800) returning id into it2;
  perform post_stock_entry(it2, 'old', 5, 300, current_date, null);
  o := save_order(jsonb_build_object('customer_name','Cust A','phone','01700000001','status','Confirmed','delivery_charge',200,
     'courier_cost',150,'design_cost',50,'printing_cost',50,'heat_press_amount',0,'commission_person_id',cp,
     'items', jsonb_build_array(jsonb_build_object('item_id',it2,'qty',1,'unit_price',800)),
     'other_costs', jsonb_build_array(jsonb_build_object('label','Misc','amount',50))));
  select * into s from order_summary where id = o;
  if s.total_cod <> 1000 then raise exception 'FAILED: T5 total cod %', s.total_cod; end if;
  if s.gross_profit <> 400 then raise exception 'FAILED: T5 gross % ', s.gross_profit; end if;
  if s.commission_earned <> 40 then raise exception 'FAILED: T5 commission %', s.commission_earned; end if;
  if s.net_profit <> 360 then raise exception 'FAILED: T5 net %', s.net_profit; end if;
  if (select remaining from commission_summary where id = cp) <> 40 then raise exception 'FAILED: T5 outstanding'; end if;
  if (select qty_on_hand from stock_item_summary where id = it2) <> 4 then raise exception 'FAILED: T5 stock'; end if;
  log := log || 'T5 ok; ';

  -- T6 Pay 25 commission
  cash0 := (select sum(balance) from wallet_balances);
  perform pay_commission(cp, w_cash, 25, current_date, 'part');
  if cash0 - (select sum(balance) from wallet_balances) <> 25 then raise exception 'FAILED: T6 wallet'; end if;
  select * into st from commission_summary where id = cp;
  if st.earned <> 40 or st.paid <> 25 or st.remaining <> 15 then raise exception 'FAILED: T6 summary'; end if;
  begin perform pay_commission(cp, w_cash, 100, current_date); raise exception 'FAILED: T6 overpay allowed';
  exception when others then if sqlerrm like 'FAILED%' then raise; end if; end;
  log := log || 'T6 ok; ';

  -- T7 Customer owes 700, later pays 300 => receivable 700 then 400, wallet +300
  insert into stock_items (module, name, selling_price) values ('product','Cheap tee',700) returning id into it;
  perform post_stock_entry(it, 'old', 3, 100, current_date, null);
  o2 := save_order(jsonb_build_object('customer_name','Cust B','status','Delivered','delivery_charge',0,
     'items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',700))));
  select * into recid from (select ref_id from receivables_all where source='order' and ref_id = o2) x;
  if (select remaining from receivables_all where ref_id = o2) <> 700 then raise exception 'FAILED: T7 first receivable'; end if;
  cash0 := (select sum(balance) from wallet_balances);
  perform receive_payment('order', o2, w_ng, 300, current_date);
  if (select remaining from receivables_all where ref_id = o2) <> 400 then raise exception 'FAILED: T7 remaining'; end if;
  if (select sum(balance) from wallet_balances) - cash0 <> 300 then raise exception 'FAILED: T7 wallet'; end if;
  if (select status from receivables_all where ref_id = o2) <> 'Part-paid' then raise exception 'FAILED: T7 status'; end if;
  perform receive_payment('order', o2, w_ng, 400, current_date);
  if (select status from receivables_all where ref_id = o2) <> 'Paid' then raise exception 'FAILED: T7 paid'; end if;
  log := log || 'T7 ok; ';

  -- T8 Loan 5,000
  profit0 := (select sum(net_profit) from order_summary where is_sale); cash0 := (select sum(balance) from wallet_balances);
  perform record_loan('Mr Lender', 5000, w_bank, current_date, 'loan');
  if (select sum(balance) from wallet_balances) - cash0 <> 5000 then raise exception 'FAILED: T8 wallet'; end if;
  if (select sum(remaining) from payables_summary where kind='loan') <> 5000 then raise exception 'FAILED: T8 payable'; end if;
  if (select sum(net_profit) from order_summary where is_sale) <> profit0 then raise exception 'FAILED: T8 profit'; end if;
  if (select coalesce(sum(amount),0) from expenses) <> 0 then raise exception 'FAILED: T8 expense'; end if;
  perform repay_payable((select id from payables where kind='loan'), w_bank, 1000, current_date);
  if (select sum(remaining) from payables_summary where kind='loan') <> 4000 or (select coalesce(sum(amount),0) from expenses) <> 0 then raise exception 'FAILED: T8 repay'; end if;
  log := log || 'T8 ok; ';

  -- T9 Shareholder investment 10,000 into bank
  select id into sh from shareholders where name='Shareholder 1';
  cash0 := (select sum(balance) from wallet_balances); cap0 := (select capital from shareholder_summary where id = sh); profit0 := (select sum(net_profit) from order_summary where is_sale);
  v := (select balance from wallet_balances where wallet_id = w_bank);
  c0 := (business_valuation()->>'net_business_value')::numeric;  -- value before the money (part 16)
  perform record_investment(sh, null, null, 'new', 10000, current_date, w_bank, null, true);
  if (select balance from wallet_balances where wallet_id = w_bank) - v <> 10000 then raise exception 'FAILED: T9 bank'; end if;
  if (select capital from shareholder_summary where id = sh) - cap0 <> 10000 then raise exception 'FAILED: T9 capital'; end if;
  if (select sum(net_profit) from order_summary where is_sale) <> profit0 then raise exception 'FAILED: T9 profit'; end if;
  if (select sum(capital) from shareholder_summary) <> 100180 then raise exception 'FAILED: T9 total capital %', (select sum(capital) from shareholder_summary); end if;
  if abs((select ownership_pct from shareholder_summary where id = sh) - (25 * c0 + 1000000) / (c0 + 10000)) > 0.000001 or (select sum(ownership_pct) from shareholder_summary) <> 100 then raise exception 'FAILED: T9 ownership by valuation'; end if;
  log := log || 'T9 ok; ';

  -- T10 Heat press 100 on an order
  insert into stock_items (module, name, selling_price) values ('product','Heat tee',500) returning id into it;
  perform post_stock_entry(it, 'old', 3, 100, current_date, null);
  cash0 := (select sum(balance) from wallet_balances); exp0 := (select coalesce(sum(amount),0) from expenses);
  heat0 := (select coalesce(sum(heat_press_amount),0) from orders where status in ('Confirmed','Delivered'));
  o3 := save_order(jsonb_build_object('customer_name','Cust C','status','Confirmed','items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',500))));
  profit0 := (select gross_profit from order_summary where id = o3);
  o3 := save_order(jsonb_build_object('id',o3,'customer_name','Cust C','status','Confirmed','heat_press_amount',100,'items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',500))));
  if profit0 - (select gross_profit from order_summary where id = o3) <> 100 then raise exception 'FAILED: T10 profit'; end if;
  if (select sum(heat_press_amount) from orders where status in ('Confirmed','Delivered')) - heat0 <> 100 then raise exception 'FAILED: T10 heat total'; end if;
  if (select sum(balance) from wallet_balances) <> cash0 or (select coalesce(sum(amount),0) from expenses) <> exp0 then raise exception 'FAILED: T10 cash/expense changed'; end if;
  if (select qty_on_hand from stock_item_summary where id = it) <> 2 then raise exception 'FAILED: T10 re-save stock must not double count'; end if;
  log := log || 'T10 ok; ';

  -- T11 Cancel a confirmed order and restock
  select qty_on_hand into v from stock_item_summary where id = it;
  perform cancel_order(o3, true, 'customer returned');
  if (select qty_on_hand from stock_item_summary where id = it) <> v + 1 then raise exception 'FAILED: T11 restock'; end if;
  if (select status from orders where id = o3) <> 'Cancelled' then raise exception 'FAILED: T11 status'; end if;
  if exists (select 1 from order_summary where id = o3 and is_sale) then raise exception 'FAILED: T11 still a sale'; end if;
  if (select qty_used from stock_item_summary where id = it) <> 0 then raise exception 'FAILED: T11 used qty'; end if;
  -- cancel without restock keeps stock removed
  o3 := save_order(jsonb_build_object('customer_name','Cust C','status','Confirmed','items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',500))));
  select qty_on_hand into v from stock_item_summary where id = it;
  perform cancel_order(o3, false, 'lost');
  if (select qty_on_hand from stock_item_summary where id = it) <> v then raise exception 'FAILED: T11 no-restock changed stock'; end if;
  log := log || 'T11 ok; ';

  -- Extra: courier COD held, then settled
  insert into stock_items (module, name, selling_price) values ('product','Cod tee',1000) returning id into it;
  perform post_stock_entry(it, 'old', 2, 400, current_date, null);
  cash0 := (select sum(balance) from wallet_balances);
  o := save_order(jsonb_build_object('customer_name','Cust D','status','Delivered','collection_mode','courier','items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',1000))));
  select * into s from order_summary where id = o;
  if s.cod_held <> 1000 or s.receivable <> 0 then raise exception 'FAILED: COD held %/%', s.cod_held, s.receivable; end if;
  if (select sum(balance) from wallet_balances) <> cash0 then raise exception 'FAILED: held COD counted as cash'; end if;
  perform record_order_payment(o, 'cod_settlement', w_bk, 1000, current_date);
  select * into s from order_summary where id = o;
  if s.cod_held <> 0 or (select sum(balance) from wallet_balances) - cash0 <> 1000 or s.payment_status <> 'Paid' then raise exception 'FAILED: COD settlement'; end if;
  log := log || 'COD ok; ';

  -- Extra: stock guard, ledger append-only, correction needs reason
  begin perform save_order(jsonb_build_object('customer_name','Z','status','Confirmed','items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',99,'unit_price',1)))); raise exception 'FAILED: oversell allowed';
  exception when others then if sqlerrm like 'FAILED%' then raise; end if; end;
  begin update wallet_txns set amount = 1; raise exception 'FAILED: ledger editable';
  exception when others then if sqlerrm like 'FAILED%' then raise; end if; end;
  begin perform correct_wallet(w_cash, 10, ''); raise exception 'FAILED: correction without reason';
  exception when others then if sqlerrm like 'FAILED%' then raise; end if; end;
  begin perform post_stock_entry(it, 'new', 1, 10, current_date, null, null, null, null, null); raise exception 'FAILED: paid purchase without wallet';
  exception when others then if sqlerrm like 'FAILED%' then raise; end if; end;
  log := log || 'guards ok; ';

  -- Extra: unpaid expense creates payable, no cash; paid expense reduces wallet
  select id into cat from expense_categories where name='Rent'; cash0 := (select sum(balance) from wallet_balances);
  perform post_expense(current_date, cat, 700, false, null, 'rent', null, 'Landlord');
  if (select sum(balance) from wallet_balances) <> cash0 then raise exception 'FAILED: unpaid expense moved cash'; end if;
  perform post_expense(current_date, cat, 300, true, w_cash, 'rent2');
  if cash0 - (select sum(balance) from wallet_balances) <> 300 then raise exception 'FAILED: paid expense'; end if;
  log := log || 'expense ok; ';

  -- Extra: void purchase reverses stock/cash/payable; valuation and dashboard run
  d := dashboard_summary(); if d->'valuation' is null then raise exception 'FAILED: dashboard'; end if;
  v := (business_valuation()->>'net_business_value')::numeric;
  if (business_valuation()->>'total_assets')::numeric - (business_valuation()->>'total_liabilities')::numeric <> v then raise exception 'FAILED: valuation'; end if;
  d := import_opening(jsonb_build_object('items', jsonb_build_array(jsonb_build_object('module','product','sku','SKU-1','name','Dup','qty',1,'unit_cost',1),
        jsonb_build_object('module','product','sku','NEW-9','name','Imported','qty',2,'unit_cost',5)),'wallets',jsonb_build_array(jsonb_build_object('name','Bank','opening_balance',-5))), 'test.xlsx', false);
  if (d->>'accepted')::int <> 1 or (d->>'rejected')::int <> 2 then raise exception 'FAILED: import validation %', d; end if;
  log := log || 'valuation/dashboard/import ok; ';

  raise exception 'RESULT: all passed: %', log;
exception when others then return sqlerrm;
end $test$;
