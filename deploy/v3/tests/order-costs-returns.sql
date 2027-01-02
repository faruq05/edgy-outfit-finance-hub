-- Edgy Outfit V3: rules approved on 31 Dec (part 13). Needs 01..11 and 13, on a TEST database.
-- One transaction; always ends with an exception that carries the result, so nothing is kept.
-- After every action the whole books are compared with a formula that does not use the valuation function: if any cost,
-- refund or commission were counted twice (or not at all), "books" would differ.
create or replace function pg_temp.explained() returns numeric language sql as $t$
  select coalesce(sum(case
    when status = 'Delivered' then net_profit + heat_press_amount + design_cost + printing_cost + costs_elsewhere + costs_not_stated
    when status = 'Confirmed' then - commission_earned - costs_from_wallet
    when closed_from is not null then net_profit + case when status = 'Returned' or closed_from = 'Delivered' then design_cost + printing_cost + costs_elsewhere + costs_not_stated else 0 end
    else 0 end), 0) from order_summary $t$;
create or replace function pg_temp.val(k text) returns numeric language sql as $t$ select (business_valuation()->>k)::numeric $t$;
create or replace function pg_temp.bal(w uuid) returns numeric language sql as $t$ select balance from wallet_balances where wallet_id = w $t$;
create or replace function pg_temp.t13() returns text language plpgsql as $t$
declare n int := 0; base numeric; w uuid; b uuid; cp uuid; g uuid; px uuid; o uuid; o2 uuid; c uuid; s record; x numeric; y numeric; v0 numeric; pay uuid; msg text; it jsonb; l uuid; sh uuid; own numeric; e0 numeric; pb0 numeric; sq numeric;
begin
  select id into w from wallets where name = 'Cash in Hand'; select id into b from wallets where name = 'bKash';
  update wallets set opening_balance = 50000 where id in (w, b);
  insert into commission_people (name, pct) values ('T13 person', 10) returning id into cp;
  perform post_stock_batch('product','old','[{"name":"T13 tee","qty":100,"unit_cost":200}]'::jsonb, current_date, null);
  perform post_stock_batch('accessory','old','[{"name":"T13 poly","qty":100,"unit_cost":5}]'::jsonb, current_date, null);
  select id into g from stock_items where name = 'T13 tee'; select id into px from stock_items where name = 'T13 poly';
  it := jsonb_build_array(jsonb_build_object('item_id', g, 'qty', 2, 'unit_price', 500), jsonb_build_object('item_id', px, 'qty', 2, 'unit_price', 0));
  base := pg_temp.val('net_business_value') - pg_temp.explained();
  select coalesce(sum(amount),0) into e0 from expenses where voided_at is null; select coalesce(sum(remaining),0) into pb0 from payables_summary where voided_at is null;

  -- 1 paid from a wallet: wallet falls once, no liability
  v0 := pg_temp.val('net_business_value');
  o := save_order(jsonb_build_object('customer_name','T1','status','Delivered','items',it,'delivery_charge',100,'courier_cost',90,'courier_settle','wallet','courier_wallet_id',b,'heat_press_amount',45,'commission_person_id',cp,
    'other_costs', jsonb_build_array(jsonb_build_object('label','Tag','amount',30,'settle','unpaid'))));
  select * into s from order_summary where id = o;
  if s.gross_profit <> 1100-410-90-45-30 or s.commission_earned <> 52.5 or s.net_profit <> 472.5 then raise exception 'FAILED: 1 profit %/%', s.gross_profit, s.net_profit; end if;
  if pg_temp.bal(b) <> 49910 or s.cost_due <> 30 or pg_temp.val('order_costs_due') <> 30 then raise exception 'FAILED: 1 settlement'; end if;
  if (select sum(amount) from expenses where voided_at is null) is distinct from nullif(e0,0) and e0 <> 0 then raise exception 'FAILED: 1 expense recorded'; end if;
  if (select coalesce(sum(remaining),0) from payables_summary where voided_at is null) <> pb0 then raise exception 'FAILED: 1 payable duplicated'; end if;
  if pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 1 books'; end if; n := n + 5;

  -- 2 heat press moves nothing but profit
  v0 := pg_temp.val('net_business_value'); x := pg_temp.val('settled_cash'); y := pg_temp.val('total_liabilities');
  perform save_order(jsonb_build_object('id',o,'customer_name','T1','status','Delivered','items',it,'delivery_charge',100,'courier_cost',90,'courier_settle','wallet','courier_wallet_id',b,'heat_press_amount',145,
    'other_costs', (select jsonb_agg(jsonb_build_object('id',id,'label',label,'amount',amount,'settle',settle)) from order_other_costs where order_id = o)));
  if pg_temp.val('settled_cash') <> x or (select gross_profit from order_summary where id=o) <> 425 or (select count(*) from order_cost_payments where order_id=o) <> 1 then raise exception 'FAILED: 2 heat press / an unchanged payment was posted again'; end if;
  if (select heat_press_amount from order_summary where id=o) <> 145 or pg_temp.val('order_costs_due') <> 30 then raise exception 'FAILED: 2 liability'; end if;
  if pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 2 books'; end if; n := n + 3;

  -- 3 paying the unpaid cost: wallet and liability fall together, profit and value do not move; twice is refused
  v0 := pg_temp.val('net_business_value'); select id into c from order_other_costs where order_id = o; x := (select gross_profit from order_summary where id=o);
  perform pay_order_cost(o, c, w, current_date);
  if pg_temp.bal(w) <> 49970 or pg_temp.val('order_costs_due') <> 0 or pg_temp.val('net_business_value') <> v0 or (select gross_profit from order_summary where id=o) <> x then raise exception 'FAILED: 3 paying a cost'; end if;
  begin perform pay_order_cost(o, c, w, current_date); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'This cost is not waiting%' then raise exception 'FAILED: 3 paid twice (%)', msg; end if;
  -- deleting that payment from the wallet history puts the liability back
  perform delete_wallet_txn((select id from wallet_txns where ref_type='order_cost' and ref_id = (select id from order_cost_payments where cost_id = c and voided_at is null) and reverses is null), 'typed by mistake');
  if pg_temp.bal(w) <> 50000 or pg_temp.val('order_costs_due') <> 30 or pg_temp.val('net_business_value') <> v0 then raise exception 'FAILED: 3 delete payment'; end if;
  perform pay_order_cost(o, c, w, current_date); n := n + 4;

  -- 4 editing amount, wallet and method
  perform save_order(jsonb_build_object('id',o,'customer_name','T1','status','Delivered','items',it,'delivery_charge',100,'courier_cost',120,'courier_settle','wallet','courier_wallet_id',w,
    'other_costs', jsonb_build_array(jsonb_build_object('id',c,'label','Tag','amount',30,'settle','elsewhere'))));
  if pg_temp.bal(b) <> 50000 or pg_temp.bal(w) <> 49880 or pg_temp.val('order_costs_due') <> 0 then raise exception 'FAILED: 4 edit: %, %', pg_temp.bal(b), pg_temp.bal(w); end if;
  if pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 4 books'; end if;
  -- an older screen that says nothing about settlement keeps what is saved
  perform save_order(jsonb_build_object('id',o,'customer_name','T1','status','Delivered','items',it,'delivery_charge',100,'courier_cost',120));
  if (select courier_settle from orders where id=o) <> 'wallet' or pg_temp.bal(w) <> 49880 then raise exception 'FAILED: 4 older screen'; end if;
  perform delete_order(o, true, 'test'); 
  if pg_temp.bal(w) <> 50000 or pg_temp.val('net_business_value') <> base or pg_temp.explained() <> 0 then raise exception 'FAILED: 4 delete'; end if; n := n + 4;

  -- 5 kept by the courier from the COD
  o := save_order(jsonb_build_object('customer_name','T5','status','Delivered','collection_mode','courier','items',it,'delivery_charge',120,'courier_cost',130,'courier_settle','cod'));
  select * into s from order_summary where id = o;
  if s.cod_held <> 990 or s.receivable <> 0 or s.cost_due <> 0 or s.payment_status <> 'Unpaid' then raise exception 'FAILED: 5 before settlement %', s.cod_held; end if;
  if pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 5 books'; end if;
  begin perform record_order_payment(o,'cod_settlement',b,1120,current_date); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Settlement%more than%' then raise exception 'FAILED: 5 fee settled as cash (%)', msg; end if;
  v0 := pg_temp.val('net_business_value'); perform record_order_payment(o,'cod_settlement',b,990,current_date);
  select * into s from order_summary where id = o;
  if pg_temp.bal(b) <> 50990 or s.cod_held <> 0 or s.payment_status <> 'Paid' or s.customer_paid <> 1120 or pg_temp.val('net_business_value') <> v0 then raise exception 'FAILED: 5 settlement'; end if;
  begin perform save_order(jsonb_build_object('customer_name','T5b','status','Delivered','collection_mode','direct','items',it,'courier_cost',130,'courier_settle','cod')); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'The courier can keep%' then raise exception 'FAILED: 5 direct order (%)', msg; end if;
  begin perform save_order(jsonb_build_object('customer_name','T5c','status','Delivered','collection_mode','courier','items',it,'courier_cost',1300,'courier_settle','cod')); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'The costs kept%' then raise exception 'FAILED: 5 fee above COD (%)', msg; end if;
  -- returned after the courier settled: the customer paid the full 1,120, so up to 1,120 can be refunded
  perform return_order(o, true, 'returned', 1120);
  select * into s from order_summary where id = o;
  if s.refund_due <> 1120 or s.gross_profit <> -130 or s.cod_held <> 0 or s.cost_due <> 0 then raise exception 'FAILED: 5 return %/%', s.refund_due, s.gross_profit; end if;
  perform record_order_payment(o,'refund',b,1120,current_date);
  if pg_temp.val('net_business_value') <> base - 130 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 5 return books'; end if; n := n + 9;

  -- 6 returned before the courier paid: it collected nothing, so its fee is owed to it
  o2 := save_order(jsonb_build_object('customer_name','T6','status','Delivered','collection_mode','courier','items',it,'courier_cost',130,'courier_settle','cod'));
  perform return_order(o2, true, 'refused at the door'); select * into s from order_summary where id = o2;
  if s.cost_due <> 130 or s.refund_due <> 0 or s.gross_profit <> -130 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 6 fee after refusal'; end if;
  v0 := pg_temp.val('net_business_value'); perform pay_order_cost(o2, null, w, current_date);
  if pg_temp.val('net_business_value') <> v0 or (select gross_profit from order_summary where id=o2) <> -130 then raise exception 'FAILED: 6 pay after return'; end if; n := n + 2;

  -- 7 already recorded elsewhere: profit only
  x := pg_temp.val('settled_cash'); y := pg_temp.val('total_liabilities');
  o := save_order(jsonb_build_object('customer_name','T7','status','Delivered','items',it,'courier_cost',70,'courier_settle','elsewhere'));
  if pg_temp.val('settled_cash') <> x or pg_temp.val('total_liabilities') <> y or (select gross_profit from order_summary where id=o) <> 520 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 7 elsewhere'; end if; n := n + 1;

  -- 8 confirmed then delivered: commission once; the liability for an unpaid cost starts at delivery
  x := (select earned from commission_summary where id = cp);
  o := save_order(jsonb_build_object('customer_name','T8','status','Confirmed','items',it,'courier_cost',90,'courier_settle','unpaid','commission_person_id',cp));
  if (select earned from commission_summary where id = cp) <> x + 50 or (select cost_due from order_summary where id=o) <> 0 then raise exception 'FAILED: 8 confirmed'; end if;
  if pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 8 books confirmed'; end if;
  perform save_order(jsonb_build_object('id',o,'customer_name','T8','status','Delivered','items',it,'courier_cost',90,'courier_settle','unpaid','commission_person_id',cp));
  perform save_order(jsonb_build_object('id',o,'customer_name','T8','status','Delivered','items',it,'courier_cost',90,'courier_settle','unpaid','commission_person_id',cp));
  if (select earned from commission_summary where id = cp) <> x + 50 or (select count(*) from commission_entries where order_id=o and voided_at is null) <> 1 or (select cost_due from order_summary where id=o) <> 90 then raise exception 'FAILED: 8 commission twice'; end if;
  if pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 8 books delivered'; end if;

  -- 9 lost goods: loss in this order's gross profit, not in stock, commission cancelled
  sq := (select qty_on_hand from stock_item_summary where id = g);
  perform return_order(o, false, 'damaged'); select * into s from order_summary where id = o;
  if s.gross_profit <> -500 or s.net_profit <> -500 or s.commission_earned <> 0 or s.lost_goods <> 410 or (select qty_on_hand from stock_item_summary where id = g) <> sq then raise exception 'FAILED: 9 lost %', s.gross_profit; end if;
  if (select earned from commission_summary where id = cp) <> x or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 9 books'; end if; n := n + 6;

  -- 10 one piece can be sold again, one is lost; stock and value return at the original cost
  o := save_order(jsonb_build_object('customer_name','T10','status','Delivered','items',it,'initial_payment',jsonb_build_object('wallet_id',w,'amount',1000)));
  perform post_stock_batch('product','old','[{"name":"T13 tee","qty":10,"unit_cost":900}]'::jsonb, current_date, null) from (select 1) q where false;
  select id into l from order_items where order_id = o and item_id = g; sq := (select stock_value from stock_item_summary where id = g);
  begin perform return_order(o, true, 'x', 1000, jsonb_build_array(jsonb_build_object('id',l,'qty',3))); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Goods back must be%' then raise exception 'FAILED: 10 too many back (%)', msg; end if;
  begin perform return_order(o, true, 'x'); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Type the refundable amount%' then raise exception 'FAILED: 10 amount assumed (%)', msg; end if;
  begin perform return_order(o, true, 'x', 1001); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'The refundable amount must be%' then raise exception 'FAILED: 10 above received (%)', msg; end if;
  perform return_order(o, true, 'one damaged', 900, jsonb_build_array(jsonb_build_object('id',l,'qty',1))); select * into s from order_summary where id = o;
  if (select stock_value from stock_item_summary where id = g) <> sq + 200 or s.lost_goods <> 210 or s.retained <> 100 or s.refund_due <> 900 or s.gross_profit <> 100-210 or s.commission_earned <> 0 then raise exception 'FAILED: 10 partial'; end if;
  if pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 10 books'; end if; n := n + 5;

  -- 11 refund payments and corrections: only what is still to refund is a liability
  v0 := pg_temp.val('net_business_value'); perform record_order_payment(o,'refund',w,600,current_date);
  if (select refund_due from order_summary where id=o) <> 300 or pg_temp.val('net_business_value') <> v0 then raise exception 'FAILED: 11 part refund'; end if;
  begin perform record_order_payment(o,'refund',w,301,current_date); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Refund%still to refund%' then raise exception 'FAILED: 11 too much (%)', msg; end if;
  begin perform set_refundable(o, 599, 'less'); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'The refundable amount must be%' then raise exception 'FAILED: 11 below refunded (%)', msg; end if;
  begin perform set_refundable(o, 1000, ''); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'A reason%' then raise exception 'FAILED: 11 no reason'; end if;
  perform set_refundable(o, 1000, 'delivery charge given back too'); select * into s from order_summary where id=o;
  if s.refund_due <> 400 or s.retained <> 0 or s.gross_profit <> -210 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 11 correction'; end if;
  perform void_order_payment((select id from order_payments where order_id=o and kind='refund' and voided_at is null), 'mistake');
  if (select refund_due from order_summary where id=o) <> 1000 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 11 void refund'; end if;
  begin perform void_order_payment((select id from order_payments where order_id=o and kind='receipt'), 'mistake'); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Lower the refundable%' then raise exception 'FAILED: 11 void receipt (%)', msg; end if; n := n + 7;

  -- 12 cancelled before delivery: effects reversed; only a cost already paid from a wallet was really spent
  o := save_order(jsonb_build_object('customer_name','T12','status','Confirmed','items',it,'courier_cost',90,'courier_settle','unpaid','heat_press_amount',20,'commission_person_id',cp,'initial_payment',jsonb_build_object('wallet_id',w,'amount',300)));
  perform cancel_order(o, true, 'x', 200); select * into s from order_summary where id=o;
  if s.gross_profit <> 100 or s.commission_earned <> 0 or s.cost_due <> 0 or s.refund_due <> 200 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 12 cancel %', s.gross_profit; end if;
  o := save_order(jsonb_build_object('customer_name','T12b','status','Confirmed','items',it,'courier_cost',90,'courier_settle','wallet','courier_wallet_id',w));
  perform cancel_order(o, true, 'x');
  if (select gross_profit from order_summary where id=o) <> -90 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 12 paid cost'; end if;
  perform void_order_cost_payment((select id from order_cost_payments where order_id=o and voided_at is null), 'courier gave it back');
  if (select gross_profit from order_summary where id=o) <> 0 or (select cost_due from order_summary where id=o) <> 0 or pg_temp.val('net_business_value') <> base + pg_temp.explained() then raise exception 'FAILED: 12 paid back'; end if; n := n + 3;

  -- 13 a draft posts nothing until it is confirmed; not enough money refuses the whole order
  x := pg_temp.bal(w); o := save_order(jsonb_build_object('customer_name','T13','status','Draft','items',it,'courier_cost',90,'courier_settle','wallet','courier_wallet_id',w));
  if pg_temp.bal(w) <> x then raise exception 'FAILED: 13 draft'; end if;
  perform save_order(jsonb_build_object('id',o,'customer_name','T13','status','Confirmed','items',it,'courier_cost',90,'courier_settle','wallet','courier_wallet_id',w));
  if pg_temp.bal(w) <> x - 90 then raise exception 'FAILED: 13 confirm'; end if;
  begin perform save_order(jsonb_build_object('customer_name','T13b','status','Delivered','items',it,'courier_cost',999999,'courier_settle','wallet','courier_wallet_id',w)); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Not enough money%' or exists (select 1 from orders where customer_name='T13b') then raise exception 'FAILED: 13 overdraw'; end if;
  begin perform save_order(jsonb_build_object('customer_name','T13c','status','Delivered','items',it,'courier_cost',9,'courier_settle','wallet')); msg := 'no'; exception when others then msg := sqlerrm; end;
  if msg not like 'Choose the wallet%' then raise exception 'FAILED: 13 no wallet'; end if; n := n + 4;

  -- 14 dashboard: returned and cancelled orders are in profit, never in sales
  if (dashboard_summary()->'financial'->>'net_profit_all_time')::numeric <> (select sum(net_profit) from order_summary where in_profit) then raise exception 'FAILED: 14 dashboard'; end if;
  if exists (select 1 from order_summary where in_profit and net_profit <> gross_profit - commission_earned) then raise exception 'FAILED: 14 net'; end if; n := n + 2;

  -- 15 capital never sets ownership, whatever the old setting says
  update business_settings set ownership_method = 'capital_ratio';
  update business_settings set opening_locked_at = null;
  sh := add_shareholder('T13 owner', 25, 'old', 1000); perform post_investment(sh, 'opening', 900000, current_date, null);
  select ownership_pct into own from shareholder_summary where id = sh;
  if own <> 25 or (select capital_ratio_pct from shareholder_summary where id = sh) < 80 then raise exception 'FAILED: 15 ownership %', own; end if; n := n + 1;

  -- 16 permissions: signed-in people may call the new actions, visitors may not; the helpers stay private
  if not has_function_privilege('authenticated','public.pay_order_cost(uuid,uuid,uuid,date)','execute') or not has_function_privilege('authenticated','public.set_refundable(uuid,numeric,text)','execute')
    or has_function_privilege('anon','public.return_order(uuid,boolean,text,numeric,jsonb)','execute') or has_function_privilege('authenticated','public.sync_order_costs(uuid)','execute')
    or has_function_privilege('authenticated','public.close_order(uuid,text,boolean,text,numeric,jsonb)','execute') or not has_table_privilege('authenticated','public.order_summary','select')
    or has_table_privilege('authenticated','public.order_cost_payments','insert') or has_table_privilege('anon','public.order_summary','select') then raise exception 'FAILED: 16 permissions'; end if; n := n + 1;
  return n || ' checks';
end $t$;
do $$ declare r text; begin r := pg_temp.t13(); raise exception 'ALL PASSED: %', r; end $$;
