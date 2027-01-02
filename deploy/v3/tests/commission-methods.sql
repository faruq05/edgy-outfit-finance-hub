-- The three commission methods on the same order. Run on a copy with part 17 applied. One transaction; always ends
-- with an exception that carries the result, so nothing is kept.
create or replace function pg_temp.ctest() returns text language plpgsql as $t$
declare it uuid; g uuid; n uuid; f uuid; o uuid; o2 uuid; s record; r record; body jsonb; log text := '';
begin
  perform set_config('request.uid', (select user_id::text from user_roles where role = 'admin' limit 1), true);
  insert into stock_items (module, name, selling_price) values ('product', 'CM Tee', 1000) returning id into it;
  perform post_stock_entry(it, 'old', 20, 400, current_date, null);
  insert into commission_people (name, pct, method) values ('CM Gross', 10, 'gross') returning id into g;
  insert into commission_people (name, pct, method) values ('CM Net', 10, 'net') returning id into n;
  insert into commission_people (name, pct, method, fixed_amount) values ('CM Fixed', 0, 'fixed', 100) returning id into f;
  -- sale 1,000 + delivery 100 - goods 400 - courier 80 - heat press 20 = gross profit 600
  for r in select * from (values (g, 'gross', 60.00, 540.00), (n, 'net', 54.55, 545.45), (f, 'fixed', 100.00, 500.00)) v(person, method, want, net) loop
    body := jsonb_build_object('customer_name', 'CM', 'status', 'Confirmed', 'delivery_charge', 100, 'courier_cost', 80, 'heat_press_amount', 20,
      'courier_settle', 'elsewhere', 'commission_person_id', r.person, 'items', jsonb_build_array(jsonb_build_object('item_id', it, 'qty', 1, 'unit_price', 1000)));
    o := save_order(body);
    select * into s from order_summary where id = o;
    if s.gross_profit <> 600 or s.commission_earned <> r.want or s.net_profit <> r.net then raise exception 'FAILED % : % % %', r.method, s.gross_profit, s.commission_earned, s.net_profit; end if;
    -- delivering it does not earn it twice, and a later change of the person does not change this order
    update commission_people set method = 'gross', pct = 50 where id = r.person;
    perform save_order(body || jsonb_build_object('id', o, 'status', 'Delivered'));
    select * into s from order_summary where id = o;
    if s.commission_earned <> r.want then raise exception 'FAILED % kept terms: %', r.method, s.commission_earned; end if;
    if (select count(*) from commission_entries where order_id = o and voided_at is null) <> 1 then raise exception 'FAILED % twice', r.method; end if;
    if (select earned from commission_summary where id = r.person) <> r.want then raise exception 'FAILED % summary', r.method; end if;
    perform return_order(o, true, 'test', case when s.customer_paid > 0 then 0 end);
    if (select earned from commission_summary where id = r.person) <> 0 then raise exception 'FAILED % return', r.method; end if;
    update commission_people set method = r.method, pct = case r.method when 'fixed' then 0 else 10 end where id = r.person;
    -- a loss: 100 + 100 - 400 - 80 - 20 = -300
    o2 := save_order(body || jsonb_build_object('items', jsonb_build_array(jsonb_build_object('item_id', it, 'qty', 1, 'unit_price', 100))));
    select * into s from order_summary where id = o2;
    if s.commission_earned <> (case r.method when 'fixed' then 100 else 0 end) then raise exception 'FAILED % on a loss: %', r.method, s.commission_earned; end if;
    log := log || r.method || ' ' || r.want || ', net ' || r.net || '; ';
  end loop;
  -- changing the person on an order takes the new person's terms
  o := save_order(body || jsonb_build_object('commission_person_id', g));
  perform save_order(body || jsonb_build_object('commission_person_id', n, 'id', o));
  if (select commission_earned from order_summary where id = o) <> 54.55 or (select commission_method from orders where id = o) <> 'net' then raise exception 'FAILED change of person'; end if;
  begin insert into commission_people (name, pct, method) values ('CM Bad', 0, 'fixed'); raise exception 'FAILED fixed without amount';
  exception when check_violation then null; end;
  return 'PASS: ' || log;
end $t$;
do $$ begin raise exception '%', pg_temp.ctest(); end $$;
