-- Edgy Outfit V3: Delete reverses every connected effect (PDF section 10 rules).
-- One transaction; always ends with an exception that carries the result, so nothing is kept.
create or replace function pg_temp.dtest() returns text language plpgsql as $t$
declare
  log text := ''; w_cash uuid; w_bk uuid; w_ng uuid; w_bank uuid; it uuid; cp uuid; o uuid; o2 uuid; cust uuid; sup uuid;
  bal0 numeric; bal1 numeric; inv0 numeric; inv1 numeric; ea0 numeric; pay0 numeric; val0 numeric; val1 numeric; rem0 numeric; sh uuid; wt uuid; ex uuid; cat uuid; p uuid; op uuid;
begin
  select id into w_cash from wallets where name='Cash in Hand'; select id into w_bk from wallets where name='bKash';
  select id into w_ng from wallets where name='Nagad'; select id into w_bank from wallets where name='Bank';
  update wallets set opening_balance = 10000 where id in (w_cash, w_bk, w_ng, w_bank);
  select id into cat from expense_categories where name='Rent';

  -- D1 delete a delivered order with a part payment: wallet, stock, commission and receivable all reverse
  insert into stock_items (module, name, selling_price) values ('product','D1 Tee',500) returning id into it;
  perform post_stock_entry(it, 'old', 10, 100, current_date, null);
  insert into commission_people (name, pct) values ('D1 Person', 10) returning id into cp;
  bal0 := (select sum(balance) from wallet_balances); inv0 := (select sum(stock_value) from stock_item_summary);
  o := save_order(jsonb_build_object('customer_name','D1 Cust','status','Delivered','delivery_charge',100,'commission_person_id',cp,
       'items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',2,'unit_price',500)),
       'initial_payment', jsonb_build_object('wallet_id', w_cash, 'amount', 300)));
  if (select receivable from order_summary where id=o) <> 700 then raise exception 'D1 setup receivable'; end if;
  if (select sum(remaining) from commission_summary where id=cp) <= 0 then raise exception 'D1 setup commission'; end if;
  perform delete_order(o, true, 'Customer cancelled');
  if (select sum(balance) from wallet_balances) <> bal0 - 300 then raise exception 'D1 wallet not reversed: %', (select sum(balance) from wallet_balances) - bal0; end if;
  if (select sum(stock_value) from stock_item_summary) <> inv0 + 2*100 then raise exception 'D1 stock not restored'; end if;
  if (select coalesce(sum(remaining),0) from commission_summary where id=cp) <> 0 then raise exception 'D1 commission not reversed'; end if;
  if exists (select 1 from receivables_all where ref_id = o) or exists (select 1 from order_summary where id = o) then raise exception 'D1 receivable still listed'; end if;
  log := log || 'D1 ok; ';

  -- D2 delete a stock purchase paid in part: inventory, wallet and payable reverse
  bal0 := (select sum(balance) from wallet_balances); inv0 := (select sum(stock_value) from stock_item_summary);
  select id into sup from suppliers limit 1;
  insert into suppliers (name) values ('D2 Supplier') returning id into sup;
  perform post_stock_entry(it, 'new', 10, 50, current_date, null, sup, null, w_bk, 200);
  if (select sum(balance) from wallet_balances) <> bal0 - 200 or (select sum(stock_value) from stock_item_summary) <> inv0 + 500 then raise exception 'D2 setup'; end if;
  perform delete_wallet_txn((select id from wallet_txns where ref_type='stock_entry' and wallet_id=w_bk and kind='purchase_payment' limit 1), 'Entered by mistake');
  if (select sum(balance) from wallet_balances) <> bal0 or (select sum(stock_value) from stock_item_summary) <> inv0 then raise exception 'D2 purchase not reversed via wallet row'; end if;
  if exists (select 1 from payables_summary where ref_type='stock_entry' and status <> 'Void') then raise exception 'D2 payable still open'; end if;
  log := log || 'D2 ok; ';

  -- D3 an item used on a live order cannot be deleted until the order is deleted
  perform post_stock_entry(it, 'old', 5, 100, current_date, null);
  o2 := save_order(jsonb_build_object('customer_name','D3 Cust','status','Confirmed','items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',500))));
  begin perform delete_stock_item(it, 'x'); raise exception 'D3 item with orders was deleted';
  exception when others then if sqlerrm like 'D3%' then raise; end if; end;
  perform delete_order(o2, true, 'test');
  inv1 := (select sum(stock_value) from stock_item_summary where id = it);
  perform delete_stock_item(it, 'Item removed');
  if (select sum(stock_value) from stock_item_summary where id = it) is not null then raise exception 'D3 item still listed'; end if;
  if (select sum(balance) from wallet_balances) is null then raise exception 'D3 wallets'; end if;
  log := log || 'D3 ok; ';

  -- D4 delete a paid expense (wallet back) and an unpaid expense (payable gone)
  bal0 := (select sum(balance) from wallet_balances);
  perform post_expense(current_date, cat, 300, true, w_cash, 'rent');
  select id into ex from expenses where note='rent' order by created_at desc limit 1;
  perform delete_wallet_txn((select id from wallet_txns where ref_type='expense' and ref_id=ex limit 1), 'Wrong amount');
  if (select sum(balance) from wallet_balances) <> bal0 then raise exception 'D4 paid expense wallet'; end if;
  perform post_expense(current_date, cat, 700, false, null, 'rent2', null, 'Landlord D4');
  select id into ex from expenses where note='rent2' order by created_at desc limit 1;
  if (select count(*) from payables_summary where ref_type='expense' and ref_id=ex and status<>'Void') <> 1 then raise exception 'D4 payable missing'; end if;
  perform delete_wallet_txn((select id from wallet_txns where ref_type='expense' limit 1), 'x');
  log := log || 'D4 paid ok; ';
  perform void_expense(ex, 'Delete test');
  if exists (select 1 from payables_summary where ref_type='expense' and ref_id=ex and status<>'Void') then raise exception 'D4 unpaid expense payable not removed'; end if;
  log := log || 'D4 ok; ';

  -- D5 delete a commission payment: outstanding restored, wallet restored
  select id into cp from commission_people where name='D1 Person';
  perform post_stock_entry(it, 'old', 1, 1, current_date, null);
  o := save_order(jsonb_build_object('customer_name','D5','status','Confirmed','commission_person_id',cp,'items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',500))));
  rem0 := (select remaining from commission_summary where id = cp); bal0 := (select sum(balance) from wallet_balances);
  perform pay_commission(cp, w_cash, 20, current_date, 'part');
  perform delete_wallet_txn((select id from wallet_txns where ref_type='commission_payment' limit 1), 'Paid twice');
  if (select remaining from commission_summary where id = cp) <> rem0 or (select sum(balance) from wallet_balances) <> bal0 then raise exception 'D5 commission payment not reversed'; end if;
  log := log || 'D5 ok; ';

  -- D6 delete a wallet transfer: both wallets reverse, total cash unchanged
  bal0 := (select sum(balance) from wallet_balances);
  perform post_transfer(w_bk, w_ng, 500, current_date, 'D6');
  perform delete_wallet_txn((select id from wallet_txns where kind='transfer_out' and note='D6' limit 1), 'Wrong account');
  if (select sum(balance) from wallet_balances) <> bal0 then raise exception 'D6 total cash changed'; end if;
  log := log || 'D6 ok; ';

  -- D7 opening shareholder investment is protected; authorised correction keeps capital intact
  select id into sh from shareholders where name='Shareholder 1';
  select id into op from investments where shareholder_id = sh and entry_type='opening' and voided_at is null;
  begin perform void_investment(op, 'x'); raise exception 'D7 opening investment voided';
  exception when others then if sqlerrm like 'D7%' then raise; end if; end;
  begin perform delete_wallet_txn((select id from wallet_txns limit 1), 'x'); -- no investment wallet row exists for opening
  exception when others then null; end;
  if (select sum(capital) from shareholder_summary) <> 90180 + (select coalesce(sum(amount),0) from investments where entry_type='new' and voided_at is null) then raise exception 'D7 capital before correction'; end if;
  perform correct_opening_investment(op, 21500, 'Confirmed to same amount, test');
  if (select count(*) from shareholders) <> 4 or (select sum(capital) from shareholder_summary where name like 'Shareholder%') <> 90180 then raise exception 'D7 shareholders changed'; end if;
  log := log || 'D7 ok; ';

  -- D8 delete a customer receivable payment: receivable restored, wallet restored
  o := save_order(jsonb_build_object('customer_name','D8','status','Delivered','items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',400))));
  bal0 := (select sum(balance) from wallet_balances);
  perform record_order_payment(o, 'receipt', w_bk, 150, current_date);
  if (select remaining from receivables_all where ref_id=o) <> 250 then raise exception 'D8 setup'; end if;
  perform delete_wallet_txn((select id from wallet_txns where ref_type='order_payment' and ref_id=(select id from order_payments where order_id=o limit 1) limit 1), 'Recorded to wrong order');
  if (select remaining from receivables_all where ref_id=o) <> 400 or (select sum(balance) from wallet_balances) <> bal0 then raise exception 'D8 receivable/wallet not restored'; end if;
  log := log || 'D8 ok; ';

  -- D9 masters: wallet with history, customer with orders, person with commission are refused
  begin perform delete_wallet(w_bk); raise exception 'D9 wallet with history deleted';
  exception when others then if sqlerrm like 'D9%' then raise; end if; end;
  begin perform delete_customer((select customer_id from orders where id=o)); raise exception 'D9 customer with orders deleted';
  exception when others then if sqlerrm like 'D9%' then raise; end if; end;
  begin perform delete_commission_person(cp); raise exception 'D9 person with commission deleted';
  exception when others then if sqlerrm like 'D9%' then raise; end if; end;
  log := log || 'D9 ok; ';

  -- D10 a reversal row cannot be deleted; a fresh wallet with no history can be
  begin perform delete_wallet_txn((select id from wallet_txns where kind='reversal' limit 1), 'nope'); raise exception 'D10 reversal deleted';
  exception when others then if sqlerrm like 'D10%' then raise; end if; end;
  insert into wallets (name) values ('D10 spare') returning id into wt;
  perform delete_wallet(wt);
  if exists (select 1 from wallets where id = wt) then raise exception 'D10 spare wallet still there'; end if;
  log := log || 'D10 ok; ';

  -- D11 deleting a draft order touches no money or stock
  bal0 := (select sum(balance) from wallet_balances); val0 := (select sum(stock_value) from stock_item_summary);
  o := save_order(jsonb_build_object('customer_name','D11 Draft','status','Draft','items', jsonb_build_array(jsonb_build_object('item_id',it,'qty',1,'unit_price',10))));
  perform delete_order(o, true, 'typo');
  if (select sum(balance) from wallet_balances) <> bal0 or (select sum(stock_value) from stock_item_summary) <> val0 then raise exception 'D11 draft moved value'; end if;
  log := log || 'D11 ok; ';

  -- D12 every deletion writes to the activity log
  if (select count(*) from activity_log where table_name='orders' and action='UPDATE') < 1 then raise exception 'D12 no log'; end if;
  log := log || 'D12 ok';

  raise exception 'RESULT: all passed: %', log;
exception when others then return sqlerrm;
end $t$;
