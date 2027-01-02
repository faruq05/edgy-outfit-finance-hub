-- Edgy Outfit V3: rules from the client's review meeting (part 9).
-- One transaction; always ends with an exception that carries the result, so nothing is kept.
create or replace function pg_temp.crtest() returns text language plpgsql as $t$
declare
  log text := ''; w_cash uuid; w_bk uuid; prod uuid; zip uuid; d4 uuid; cp uuid; o uuid; o2 uuid; a uuid; r uuid; s record; v jsonb; v2 jsonb;
  bal0 numeric; bal1 numeric; inv0 numeric; n int; msg text; sh uuid; wt uuid;
begin
  select id into w_cash from wallets where name='Cash in Hand'; select id into w_bk from wallets where name='bKash';
  update wallets set opening_balance = 10000 where id in (w_cash, w_bk);
  select balance into bal0 from wallet_balances where wallet_id = w_cash;

  -- C1 DTF: three sizes in one OLD entry, no cash
  n := post_stock_batch('dtf','old','[{"name":"CR 4 inch","qty":100,"total_cost":1000},{"name":"CR 3 inch","qty":50,"unit_cost":6},{"name":"CR 5 inch","qty":30,"total_cost":100}]'::jsonb, current_date, null);
  if n <> 3 then raise exception 'FAILED: C1 count'; end if;
  select * into s from stock_item_summary where name = 'CR 4 inch'; d4 := s.id;
  if s.avg_cost <> 10 or s.qty_on_hand <> 100 then raise exception 'FAILED: C1 total cost to unit cost'; end if;
  if (select stock_value from stock_item_summary where name='CR 5 inch') <> 100 then raise exception 'FAILED: C1 rounding'; end if;
  if (select balance from wallet_balances where wallet_id=w_cash) <> bal0 then raise exception 'FAILED: C1 cash moved'; end if;
  -- C2 same size again as NEW, part paid: weighted average, cash falls by what was paid, the rest is owed
  perform post_stock_batch('dtf','new', jsonb_build_array(jsonb_build_object('item_id',d4,'qty',100,'unit_cost',20), jsonb_build_object('name','CR 6 inch','qty',10,'unit_cost',30)), current_date, null, null, 'CR Supplier', w_cash, 2100);
  if (select avg_cost from stock_item_summary where id=d4) <> 15 then raise exception 'FAILED: C2 average'; end if;
  if (select balance from wallet_balances where wallet_id=w_cash) <> bal0 - 2100 then raise exception 'FAILED: C2 cash'; end if;
  if (select sum(remaining) from payables_summary where party_name='CR Supplier' and voided_at is null) <> 200 then raise exception 'FAILED: C2 payable'; end if;
  -- C3 one bad line saves nothing; paying more than the total is refused
  begin perform post_stock_batch('dtf','old','[{"name":"CR 7 inch","qty":1,"unit_cost":1},{"name":"CR 8 inch","qty":0,"unit_cost":1}]'::jsonb, current_date, null); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Quantity%' or exists (select 1 from stock_items where name='CR 7 inch') then raise exception 'FAILED: C3 not atomic (%)', msg; end if;
  begin perform post_stock_batch('dtf','new','[{"name":"CR 7 inch","qty":1,"unit_cost":5}]'::jsonb, current_date, null, null, null, w_cash, 6); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Amount paid is more%' then raise exception 'FAILED: C3 overpaid (%)', msg; end if;
  begin perform post_stock_batch('dtf','old','[{"name":"cr 4 INCH","qty":1,"unit_cost":5}]'::jsonb, current_date, null); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like '%already exists%' then raise exception 'FAILED: C3 duplicate (%)', msg; end if;
  log := log || 'stock batch ok; ';

  -- C4 order: product has a price; accessory and DTF only add cost; the cost is split in three
  perform post_stock_batch('product','old','[{"name":"CR Tee","qty":10,"unit_cost":200}]'::jsonb, current_date, null); select id into prod from stock_items where name='CR Tee';
  perform post_stock_batch('accessory','old','[{"name":"CR Zipper poly","qty":100,"unit_cost":3}]'::jsonb, current_date, null); select id into zip from stock_items where name='CR Zipper poly';
  insert into commission_people (name, pct) values ('CR Person', 10) returning id into cp;
  o := save_order(jsonb_build_object('customer_name','CR Cust','status','Delivered','delivery_charge',100,'courier_cost',80,'heat_press_amount',10,'commission_person_id',cp,
    'items', jsonb_build_array(jsonb_build_object('item_id',prod,'qty',1,'unit_price',600), jsonb_build_object('item_id',zip,'qty',1,'unit_price',0), jsonb_build_object('item_id',d4,'qty',2,'unit_price',0)),
    'initial_payment', jsonb_build_object('wallet_id', w_bk, 'amount', 200)));
  select * into s from order_summary where id = o;
  if s.goods_cost <> 200 or s.accessory_cost <> 3 or s.dtf_cost <> 30 or s.product_cost <> 233 then raise exception 'FAILED: C4 split % % % %', s.goods_cost, s.accessory_cost, s.dtf_cost, s.product_cost; end if;
  if s.total_cod <> 700 or s.gross_profit <> 700-233-80-10 or s.commission_earned <> 37.7 or s.net_profit <> 377-37.7 then raise exception 'FAILED: C4 profit'; end if;
  if s.receivable <> 500 then raise exception 'FAILED: C4 receivable'; end if;
  -- C5 returned: stock back, no sale, no commission, no receivable, received money stays until refunded
  perform return_order(o, true, null, 200);
  select * into s from order_summary where id = o;
  if s.status <> 'Returned' or s.is_sale or s.receivable <> 0 or s.commission_earned <> 0 or s.received_total <> 200 then raise exception 'FAILED: C5 effects'; end if;
  if (select qty_on_hand from stock_item_summary where id=prod) <> 10 or (select qty_on_hand from stock_item_summary where id=d4) <> 200 then raise exception 'FAILED: C5 stock'; end if;
  if exists (select 1 from receivables_all where ref_id = o) then raise exception 'FAILED: C5 still receivable'; end if;
  perform record_order_payment(o, 'refund', w_bk, 200, current_date);
  if (select balance from wallet_balances where wallet_id=w_bk) <> 10000 then raise exception 'FAILED: C5 refund'; end if;
  begin perform record_order_payment(o, 'receipt', w_bk, 1, current_date); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like '%returned%' then raise exception 'FAILED: C5 receipt on returned'; end if;
  begin perform cancel_order(o, true, null); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like '%already returned%' then raise exception 'FAILED: C5 cancel after return'; end if;
  begin perform save_order(jsonb_build_object('id',o,'customer_name','x','status','Draft')); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like '%cannot be edited%' then raise exception 'FAILED: C5 edit after return'; end if;
  -- C6 courier order, partly settled, then returned without restocking: nothing stays held, stock stays used
  o2 := save_order(jsonb_build_object('customer_name','CR Cust 2','status','Delivered','collection_mode','courier','items', jsonb_build_array(jsonb_build_object('item_id',prod,'qty',1,'unit_price',600))));
  perform record_order_payment(o2, 'cod_settlement', w_bk, 150, current_date);
  perform return_order(o2, false, 'damaged', 150);
  select * into s from order_summary where id = o2;
  if s.cod_held <> 0 or s.received_total <> 150 or (select qty_on_hand from stock_item_summary where id=prod) <> 9 or s.lost_goods <> 200 then raise exception 'FAILED: C6'; end if;
  perform delete_order(o2, true, 'test cleanup');
  if (select balance from wallet_balances where wallet_id=w_bk) <> 10000 then raise exception 'FAILED: C6 delete returned order'; end if;
  log := log || 'orders and returns ok; ';

  -- C7 asset off: asset total falls by its value, cash does not move; on again restores it
  a := post_asset('CR Heat press','Machine','old',300,current_date,null); v := business_valuation();
  select sum(balance) into bal0 from wallet_balances;
  perform set_asset_active(a, false, 'Lost'); v2 := business_valuation();
  if (v->>'fixed_assets')::numeric - (v2->>'fixed_assets')::numeric <> 300 or (v->>'total_assets')::numeric - (v2->>'total_assets')::numeric <> 300 then raise exception 'FAILED: C7 value'; end if;
  if (dashboard_summary()#>>'{assets_liabilities,fixed_assets}')::numeric <> (v2->>'fixed_assets')::numeric then raise exception 'FAILED: C7 dashboard'; end if;
  a := edit_asset(a, 'CR Heat press','Machine','old',400,current_date,null);
  if (select is_active from assets where id=a) then raise exception 'FAILED: C7 edit switched it on'; end if;
  perform set_asset_active(a, true, null);
  if (business_valuation()->>'fixed_assets')::numeric - (v2->>'fixed_assets')::numeric <> 400 then raise exception 'FAILED: C7 restore'; end if;
  if (select sum(balance) from wallet_balances) <> bal0 then raise exception 'FAILED: C7 cash moved'; end if;
  log := log || 'assets ok; ';

  -- C8 receivable OLD: no cash. NEW: wallet falls, total assets unchanged. Settle part, then all.
  select balance into bal0 from wallet_balances where wallet_id=w_cash; v := business_valuation();
  r := add_receivable('old','CR Old debtor','before',500,current_date);
  if (select balance from wallet_balances where wallet_id=w_cash) <> bal0 then raise exception 'FAILED: C8 old moved cash'; end if;
  perform delete_opening_receivable(r, 'test');
  r := add_receivable('new','CR Borrower','lent',1000,current_date,w_cash);
  if (select balance from wallet_balances where wallet_id=w_cash) <> bal0-1000 then raise exception 'FAILED: C8 new cash'; end if;
  if (business_valuation()->>'total_assets')::numeric <> (v->>'total_assets')::numeric then raise exception 'FAILED: C8 total assets changed'; end if;
  if (select status from receivables_all where ref_id=r) <> 'Unpaid' then raise exception 'FAILED: C8 starts unpaid'; end if;
  perform receive_payment('opening', r, w_bk, 400, current_date);
  if (select status from receivables_all where ref_id=r) <> 'Part-paid' then raise exception 'FAILED: C8 part'; end if;
  perform receive_payment('opening', r, w_cash, 600, current_date);
  if (select status from receivables_all where ref_id=r) <> 'Paid' then raise exception 'FAILED: C8 paid'; end if;
  begin perform add_receivable('new','CR X',null,10,current_date,null); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Choose the wallet%' then raise exception 'FAILED: C8 wallet needed'; end if;
  select id into wt from wallet_txns where ref_type='receivable' and ref_id=r and kind='loan_given';
  perform delete_wallet_txn(wt, 'entered by mistake');
  if (select balance from wallet_balances where wallet_id=w_cash) <> bal0 or (select balance from wallet_balances where wallet_id=w_bk) <> 10000 then raise exception 'FAILED: C8 delete'; end if;
  log := log || 'receivables ok; ';

  -- C9 shareholder with investment: NEW wallet rises; OLD (only while the opening ownership is being set up) moves no cash
  perform record_investment(null, 'CR Holder B', null, 'new', 700, current_date, w_cash, null, true);
  select id into sh from shareholders where name = 'CR Holder B';
  if (select balance from wallet_balances where wallet_id=w_cash) <> bal0+700 or (select capital from shareholder_summary where id=sh) <> 700 then raise exception 'FAILED: C9 new'; end if;
  bal0 := bal0 + 700;
  update business_settings set opening_locked_at = null;
  sh := add_shareholder('CR Holder A', 10, 'old', 5000, current_date);
  if (select balance from wallet_balances where wallet_id=w_cash) <> bal0 or (select capital from shareholder_summary where id=sh) <> 5000 then raise exception 'FAILED: C9 old'; end if;
  log := log || 'shareholders ok; ';

  -- C10 the import can name a commission person
  v := import_opening(jsonb_build_object('orders', jsonb_build_array(jsonb_build_object('ref','CR-1','status','Confirmed','customer_name','CR Imp','commission_person','CR Person')),
    'order_items', jsonb_build_array(jsonb_build_object('order_ref','CR-1','module','product','item_name','CR Tee','qty','1','unit_price','500'))), 'cr.xlsx', false);
  if (v->>'accepted')::int <> 1 then raise exception 'FAILED: C10 %', v; end if;
  log := log || 'import ok; ';
  -- C11 screens may call the new functions, nobody signed out may
  if not has_function_privilege('authenticated','public.return_order(uuid,boolean,text,numeric,jsonb)','execute') or has_function_privilege('anon','public.return_order(uuid,boolean,text,numeric,jsonb)','execute')
     or has_function_privilege('anon','public.post_stock_batch(text,text,jsonb,date,text,uuid,text,uuid,numeric)','execute') then raise exception 'FAILED: C11 grants'; end if;
  raise exception 'RESULT: all passed: %', log;
exception when others then return sqlerrm;
end $t$;
select pg_temp.crtest();
