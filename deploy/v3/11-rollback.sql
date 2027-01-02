-- Undo of 11-audit-fixes.sql: puts the functions and views back as they were after 01..10.
-- Data is kept, including the order_payments.refund_type column and anything recorded since (commission already
-- recalculated after a refund stays). Put the previous screens back first (redeploy the earlier testv3 commit).

begin;
drop view if exists public.receivables_all;
drop view if exists public.order_summary;
create view public.order_summary with (security_invoker = true) as
 SELECT q.id,
    q.order_no,
    q.order_date,
    q.customer_id,
    q.customer_name,
    q.phone,
    q.address,
    q.status,
    q.delivery_charge,
    q.courier_cost,
    q.design_cost,
    q.printing_cost,
    q.heat_press_amount,
    q.commission_person_id,
    q.commission_pct,
    q.collection_mode,
    q.cod_courier_amount,
    q.restocked,
    q.cancel_reason,
    q.note,
    q.archived_at,
    q.created_by,
    q.created_at,
    q.updated_at,
    q.voided_at,
    q.is_sale,
    q.product_amount,
    q.product_cost,
    q.total_cod,
    q.other_costs,
    q.receipts,
    q.settlements,
    q.refunds,
    q.commission_amount,
    q.commission_person_name,
    q.commission_person_code,
    q.total_cod - q.product_cost - q.courier_cost - q.design_cost - q.printing_cost - q.heat_press_amount - q.other_costs AS gross_profit,
        CASE
            WHEN q.is_sale THEN q.commission_amount
            ELSE 0::numeric
        END AS commission_earned,
    q.total_cod - q.product_cost - q.courier_cost - q.design_cost - q.printing_cost - q.heat_press_amount - q.other_costs -
        CASE
            WHEN q.is_sale THEN q.commission_amount
            ELSE 0::numeric
        END AS net_profit,
    q.receipts + q.settlements - q.refunds AS received_total,
    q.cod_courier_amount - q.settlements AS cod_held,
        CASE
            WHEN q.status = 'Delivered'::text THEN GREATEST(q.total_cod - q.receipts - q.cod_courier_amount, 0::numeric)
            ELSE 0::numeric
        END AS receivable,
        CASE
            WHEN (q.receipts + q.settlements - q.refunds) >= q.total_cod AND q.total_cod > 0::numeric THEN 'Paid'::text
            WHEN (q.receipts + q.settlements - q.refunds) > 0::numeric THEN 'Part-paid'::text
            ELSE 'Unpaid'::text
        END AS payment_status,
    sp.goods_cost,
    sp.accessory_cost,
    sp.dtf_cost
   FROM ( SELECT o.id,
            o.order_no,
            o.order_date,
            o.customer_id,
            o.customer_name,
            o.phone,
            o.address,
            o.status,
            o.delivery_charge,
            o.courier_cost,
            o.design_cost,
            o.printing_cost,
            o.heat_press_amount,
            o.commission_person_id,
            o.commission_pct,
            o.collection_mode,
            o.cod_courier_amount,
            o.restocked,
            o.cancel_reason,
            o.note,
            o.archived_at,
            o.created_by,
            o.created_at,
            o.updated_at,
            o.voided_at,
            o.status = ANY (ARRAY['Confirmed'::text, 'Delivered'::text]) AS is_sale,
            COALESCE(i.amount, 0::numeric) AS product_amount,
            COALESCE(i.cost, 0::numeric) AS product_cost,
            o.delivery_charge + COALESCE(i.amount, 0::numeric) AS total_cod,
            COALESCE(oc.total, 0::numeric) AS other_costs,
            COALESCE(p.receipts, 0::numeric) AS receipts,
            COALESCE(p.settlements, 0::numeric) AS settlements,
            COALESCE(p.refunds, 0::numeric) AS refunds,
            COALESCE(ce.amount, 0::numeric) AS commission_amount,
            p2.name AS commission_person_name,
            p2.code AS commission_person_code
           FROM ( SELECT orders.id,
                    orders.order_no,
                    orders.order_date,
                    orders.customer_id,
                    orders.customer_name,
                    orders.phone,
                    orders.address,
                    orders.status,
                    orders.delivery_charge,
                    orders.courier_cost,
                    orders.design_cost,
                    orders.printing_cost,
                    orders.heat_press_amount,
                    orders.commission_person_id,
                    orders.commission_pct,
                    orders.collection_mode,
                    orders.cod_courier_amount,
                    orders.restocked,
                    orders.cancel_reason,
                    orders.note,
                    orders.archived_at,
                    orders.created_by,
                    orders.created_at,
                    orders.updated_at,
                    orders.voided_at
                   FROM orders
                  WHERE orders.voided_at IS NULL) o
             LEFT JOIN LATERAL ( SELECT sum(x.qty * x.unit_price) AS amount,
                    sum(x.qty * x.unit_cost) AS cost
                   FROM order_items x
                  WHERE x.order_id = o.id) i ON true
             LEFT JOIN LATERAL ( SELECT sum(x.amount) AS total
                   FROM order_other_costs x
                  WHERE x.order_id = o.id) oc ON true
             LEFT JOIN LATERAL ( SELECT sum(x.amount) FILTER (WHERE x.kind = 'receipt'::text) AS receipts,
                    sum(x.amount) FILTER (WHERE x.kind = 'cod_settlement'::text) AS settlements,
                    sum(x.amount) FILTER (WHERE x.kind = 'refund'::text) AS refunds
                   FROM order_payments x
                  WHERE x.order_id = o.id AND x.voided_at IS NULL) p ON true
             LEFT JOIN LATERAL ( SELECT sum(x.amount) AS amount
                   FROM commission_entries x
                  WHERE x.order_id = o.id AND x.voided_at IS NULL) ce ON true
             LEFT JOIN commission_people p2 ON p2.id = o.commission_person_id) q
     LEFT JOIN LATERAL ( SELECT COALESCE(sum(x.qty * x.unit_cost) FILTER (WHERE si.module = 'product'::text), 0::numeric) AS goods_cost,
            COALESCE(sum(x.qty * x.unit_cost) FILTER (WHERE si.module = 'accessory'::text), 0::numeric) AS accessory_cost,
            COALESCE(sum(x.qty * x.unit_cost) FILTER (WHERE si.module = 'dtf'::text), 0::numeric) AS dtf_cost
           FROM order_items x
             JOIN stock_items si ON si.id = x.item_id
          WHERE x.order_id = q.id) sp ON true;
revoke all on public.order_summary from public, anon;
grant select on public.order_summary to authenticated;
grant all on public.order_summary to service_role;

create view public.receivables_all with (security_invoker = true) as
 SELECT 'order'::text AS source,
    o.id AS ref_id,
    o.customer_id,
    o.customer_name,
    o.phone,
    o.order_no AS reference,
    o.order_date AS entry_date,
    o.total_cod - o.cod_courier_amount AS total_due,
    o.receipts AS received,
    o.receivable AS remaining,
        CASE
            WHEN o.receivable <= 0::numeric THEN 'Paid'::text
            WHEN o.receipts > 0::numeric THEN 'Part-paid'::text
            ELSE 'Unpaid'::text
        END AS status,
    NULL::date AS due_date,
    o.note,
    'order'::text AS entry_type
   FROM order_summary o
  WHERE o.status = 'Delivered'::text AND (o.total_cod - o.cod_courier_amount) > 0::numeric
UNION ALL
 SELECT 'opening'::text AS source,
    r.id AS ref_id,
    r.customer_id,
    r.customer_name,
    r.phone,
    r.txn_no AS reference,
    COALESCE(r.rec_date, r.created_at::date) AS entry_date,
    r.amount AS total_due,
    COALESCE(p.paid, 0::numeric) AS received,
    r.amount - COALESCE(p.paid, 0::numeric) AS remaining,
        CASE
            WHEN (r.amount - COALESCE(p.paid, 0::numeric)) <= 0::numeric THEN 'Paid'::text
            WHEN COALESCE(p.paid, 0::numeric) > 0::numeric THEN 'Part-paid'::text
            ELSE 'Unpaid'::text
        END AS status,
    r.due_date,
    r.note,
    r.entry_type
   FROM opening_receivables r
     LEFT JOIN LATERAL ( SELECT sum(x.amount) AS paid
           FROM receivable_payments x
          WHERE x.opening_receivable_id = r.id AND x.voided_at IS NULL) p ON true
  WHERE r.voided_at IS NULL;
revoke all on public.receivables_all from public, anon;
grant select on public.receivables_all to authenticated;
grant all on public.receivables_all to service_role;

CREATE OR REPLACE FUNCTION public.wt_post(_wallet uuid, _dir text, _amount numeric, _kind text, _date date, _note text, _ref_type text, _ref_id uuid, _prefix text DEFAULT 'WT'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare _id uuid; w record;
begin
  if _wallet is null then raise exception 'Choose a wallet: cash moved but no wallet was selected'; end if;
  select * into w from public.wallets where id = _wallet;
  if not found then raise exception 'Wallet not found'; end if;
  if not w.is_active then raise exception 'Wallet "%" is inactive', w.name; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  insert into public.wallet_txns (txn_no, wallet_id, direction, amount, kind, txn_date, note, ref_type, ref_id)
  values (public.next_txn_id(_prefix), _wallet, _dir, _amount, _kind, coalesce(_date, current_date), _note, _ref_type, _ref_id)
  returning id into _id;
  return _id;
end $function$;

CREATE OR REPLACE FUNCTION public.save_order(_p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  _id uuid := nullif(_p->>'id','')::uuid; old_found boolean := false; old_status text; old_mode text; old_cod numeric; old_person uuid; old_pct numeric; _status text := coalesce(_p->>'status','Draft');
  _cust uuid := nullif(_p->>'customer_id','')::uuid; _cname text := trim(coalesce(_p->>'customer_name',''));
  _phone text := nullif(trim(coalesce(_p->>'phone','')),''); _person uuid := nullif(_p->>'commission_person_id','')::uuid;
  _pct numeric; _mode text := coalesce(_p->>'collection_mode','direct');
  it jsonb; oc jsonb; q numeric; v numeric; _avg numeric; _cost numeric; _qty numeric; _price numeric;
  s record; _cod numeric; _settled numeric := 0; _receipts numeric := 0; _paywallet uuid; _payamt numeric;
begin
  perform public.require_member();
  if _status not in ('Draft','Confirmed','Delivered') then raise exception 'Use Returned or Cancel order for those; status must be Draft, Confirmed or Delivered'; end if;
  if _mode not in ('direct','courier') then raise exception 'Invalid collection mode'; end if;
  if jsonb_array_length(coalesce(_p->'items','[]'::jsonb)) = 0 and _status <> 'Draft' then raise exception 'Add at least one product before confirming the order'; end if;

  if _cust is null and _cname <> '' then
    if _phone is not null then select id into _cust from public.customers where phone = _phone; end if;
    if _cust is null then insert into public.customers (name, phone, address) values (_cname, _phone, nullif(_p->>'address','')) returning id into _cust; end if;
  end if;
  if _cust is not null then
    select name, coalesce(_phone, phone) into _cname, _phone from public.customers where id = _cust;
  end if;
  if _cname = '' then raise exception 'Customer name is required'; end if;

  if _id is not null then
    select status, collection_mode, cod_courier_amount, commission_person_id, commission_pct into old_status, old_mode, old_cod, old_person, old_pct
      from public.orders where id = _id and voided_at is null for update;
    if not found then raise exception 'Order not found'; end if;
    old_found := true;
    if old_status in ('Cancelled','Returned') then raise exception 'A % order cannot be edited', lower(old_status); end if;
    -- reverse previous stock and commission effects before applying corrected values
    perform public.sm_reverse_ref('order', _id, 'Order edited');
    update public.commission_entries set voided_at = now() where order_id = _id and voided_at is null;
    delete from public.order_items where order_id = _id;
    delete from public.order_other_costs where order_id = _id;
  end if;

  if _person is not null then
    if old_found and old_person is not distinct from _person and old_pct is not null then _pct := old_pct;
    else select pct into _pct from public.commission_people where id = _person and is_active; end if;
    if _pct is null then raise exception 'Choose an active commission person'; end if;
  end if;

  if _id is null then
    _id := gen_random_uuid();
    insert into public.orders (id, order_no, order_date, customer_id, customer_name, phone, address, status, delivery_charge, courier_cost, design_cost,
      printing_cost, heat_press_amount, commission_person_id, commission_pct, collection_mode, note)
    values (_id, public.next_txn_id('ORD'), coalesce((_p->>'order_date')::date, current_date), _cust, _cname, _phone, nullif(_p->>'address',''), _status,
      coalesce((_p->>'delivery_charge')::numeric,0), coalesce((_p->>'courier_cost')::numeric,0), coalesce((_p->>'design_cost')::numeric,0),
      coalesce((_p->>'printing_cost')::numeric,0), coalesce((_p->>'heat_press_amount')::numeric,0), _person, _pct, _mode, nullif(_p->>'note',''));
  else
    update public.orders set order_date = coalesce((_p->>'order_date')::date, order_date), customer_id = _cust, customer_name = _cname, phone = _phone,
      address = nullif(_p->>'address',''), status = _status, delivery_charge = coalesce((_p->>'delivery_charge')::numeric,0),
      courier_cost = coalesce((_p->>'courier_cost')::numeric,0), design_cost = coalesce((_p->>'design_cost')::numeric,0),
      printing_cost = coalesce((_p->>'printing_cost')::numeric,0), heat_press_amount = coalesce((_p->>'heat_press_amount')::numeric,0),
      commission_person_id = _person, commission_pct = _pct, collection_mode = _mode, note = nullif(_p->>'note','') where id = _id;
  end if;

  for it in select * from jsonb_array_elements(coalesce(_p->'items','[]'::jsonb)) loop
    _qty := (it->>'qty')::numeric; _price := coalesce((it->>'unit_price')::numeric, 0);
    if _qty is null or _qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
    select q_on_hand, q_value into q, v from public.stock_qty_value((it->>'item_id')::uuid);
    _avg := case when q > 0 then v / q else 0 end;
    if _status in ('Confirmed','Delivered') then
      if q < _qty then raise exception 'Not enough stock for "%": available %, needed %', (select name from public.stock_items where id = (it->>'item_id')::uuid), q, _qty; end if;
      perform public.sm_post((it->>'item_id')::uuid, 'sale', -_qty, -round(_qty * _avg, 4), (select order_date from public.orders where id = _id), 'order', _id);
    end if;
    insert into public.order_items (order_id, item_id, qty, unit_price, unit_cost) values (_id, (it->>'item_id')::uuid, _qty, _price, _avg);
  end loop;
  for oc in select * from jsonb_array_elements(coalesce(_p->'other_costs','[]'::jsonb)) loop
    if coalesce((oc->>'amount')::numeric,0) > 0 then
      insert into public.order_other_costs (order_id, label, amount) values (_id, coalesce(nullif(trim(oc->>'label'),''),'Other cost'), (oc->>'amount')::numeric);
    end if;
  end loop;

  -- COD held by the courier
  select * into s from public.order_summary where id = _id;
  _receipts := s.receipts; _settled := s.settlements;
  if _status = 'Delivered' and _mode = 'courier' then
    _cod := coalesce((_p->>'cod_courier_amount')::numeric, case when old_found and old_status = 'Delivered' and old_mode = 'courier' then old_cod end, s.total_cod - _receipts);
  else _cod := 0; end if;
  if _cod < _settled then raise exception 'Void the COD settlements first: courier already paid % of this order', _settled; end if;
  if _receipts + _cod > s.total_cod then raise exception 'Received (%) plus courier-held COD (%) is more than the order total (%)', _receipts, _cod, s.total_cod; end if;
  update public.orders set cod_courier_amount = _cod where id = _id;

  -- commission earned when the order is a real sale
  if _status in ('Confirmed','Delivered') and _person is not null then
    select * into s from public.order_summary where id = _id;
    insert into public.commission_entries (order_id, person_id, gross_profit, pct, amount)
    values (_id, _person, s.gross_profit, _pct, round(greatest(s.gross_profit,0) * _pct / 100, 2));
  end if;

  -- optional payment taken with the order
  _paywallet := nullif(_p #>> '{initial_payment,wallet_id}','')::uuid; _payamt := coalesce((_p #>> '{initial_payment,amount}')::numeric, 0);
  if _payamt > 0 then
    perform public.record_order_payment(_id, 'receipt', _paywallet, _payamt, coalesce((_p #>> '{initial_payment,date}')::date, current_date), _p #>> '{initial_payment,note}');
  end if;
  return _id;
end $function$;

CREATE OR REPLACE FUNCTION public.record_order_payment(_order uuid, _kind text, _wallet uuid, _amount numeric, _date date, _note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s record; _id uuid := gen_random_uuid(); _wk text;
begin
  perform public.require_member();
  select * into s from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _kind = 'receipt' then
    if s.status in ('Cancelled','Returned') then raise exception 'This order is %', lower(s.status); end if;
    if _amount > s.total_cod - s.receipts - s.cod_courier_amount then raise exception 'Payment (%) is more than the amount still owed by the customer (%)', _amount, s.total_cod - s.receipts - s.cod_courier_amount; end if;
    _wk := case when s.status = 'Delivered' then 'customer_receipt' else 'order_receipt' end;
  elsif _kind = 'cod_settlement' then
    if _amount > s.cod_held then raise exception 'Settlement (%) is more than the COD still held by the courier (%)', _amount, s.cod_held; end if;
    _wk := 'cod_settlement';
  elsif _kind = 'refund' then
    perform public.require_admin();
    if _amount > s.received_total then raise exception 'Refund (%) is more than the money received for this order (%)', _amount, s.received_total; end if;
    _wk := 'refund';
  else raise exception 'Unknown payment type'; end if;
  insert into public.order_payments (id, txn_no, order_id, kind, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('OPY'), _order, _kind, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, case when _kind = 'refund' then 'out' else 'in' end, _amount, _wk, _date, coalesce(_note, s.order_no), 'order_payment', _id);
  return _id;
end $function$;

CREATE OR REPLACE FUNCTION public.void_order_payment(_id uuid, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.require_admin();
  if not exists (select 1 from public.order_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('order_payment', _id, _reason);
  update public.order_payments set voided_at = now() where id = _id;
end $function$;

CREATE OR REPLACE FUNCTION public.business_valuation()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare cash numeric; pv numeric; av numeric; dv numeric; fa numeric; rec numeric; cod numeric; pay_o numeric; pay_l numeric; comm numeric;
        ta numeric; tl numeric;
begin
  select coalesce(sum(balance),0) into cash from public.wallet_balances;
  select coalesce(sum(stock_value) filter (where module='product'),0), coalesce(sum(stock_value) filter (where module='accessory'),0),
         coalesce(sum(stock_value) filter (where module='dtf'),0) into pv, av, dv from public.stock_item_summary;
  select coalesce(sum(value),0) into fa from public.assets where voided_at is null and is_active;
  select coalesce(sum(remaining),0) into rec from public.receivables_all;
  select coalesce(sum(cod_held),0) into cod from public.order_summary where status = 'Delivered';
  select coalesce(sum(remaining) filter (where kind <> 'loan'),0), coalesce(sum(remaining) filter (where kind = 'loan'),0) into pay_o, pay_l
    from public.payables_summary where voided_at is null;
  select coalesce(sum(remaining),0) into comm from public.commission_summary;
  ta := cash + pv + av + dv + fa + rec + cod; tl := pay_o + pay_l + comm;
  return jsonb_build_object('settled_cash',cash,'product_inventory',pv,'accessory_inventory',av,'dtf_inventory',dv,'fixed_assets',fa,
    'receivables',rec,'cod_held',cod,'total_assets',ta,'supplier_and_other_payables',pay_o,'loans_to_repay',pay_l,'unpaid_commission',comm,
    'total_liabilities',tl,'net_business_value',ta - tl,
    'note','Estimate based on recorded assets and liabilities, not a market price. COD held by couriers is counted once, as its own asset line, and is not in receivables.');
end $function$;

CREATE OR REPLACE FUNCTION public.dashboard_summary(_year integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare y int := coalesce(_year, extract(year from current_date)::int); v jsonb := public.business_valuation(); r jsonb;
begin
  select jsonb_build_object(
    'year', y,
    'business', jsonb_build_object(
      'active_products', (select count(*) from public.stock_items where module='product' and voided_at is null and is_active),
      'inactive_products', (select count(*) from public.stock_items where module='product' and voided_at is null and not is_active),
      'customers', (select count(*) from public.customers where archived_at is null and voided_at is null),
      'total_orders', (select count(*) from public.orders where voided_at is null and status not in ('Cancelled','Returned')),
      'sales_this_year', (select coalesce(sum(total_cod),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'delivered_orders', (select count(*) from public.orders where voided_at is null and status = 'Delivered'),
      'pending_orders', (select count(*) from public.orders where voided_at is null and status in ('Draft','Confirmed')),
      'returned_orders', (select count(*) from public.orders where voided_at is null and status = 'Returned')),
    'financial', jsonb_build_object(
      'settled_cash', v->'settled_cash', 'receivables', v->'receivables', 'cod_held', v->'cod_held', 'payables', (v->>'supplier_and_other_payables')::numeric + (v->>'loans_to_repay')::numeric,
      'expenses_this_year', (select coalesce(sum(amount),0) from public.expenses where voided_at is null and extract(year from expense_date) = y),
      'gross_profit_this_year', (select coalesce(sum(gross_profit),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'net_profit_this_year', (select coalesce(sum(net_profit),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'net_profit_all_time', (select coalesce(sum(net_profit),0) from public.order_summary where is_sale)),
    'assets_liabilities', jsonb_build_object('total_assets', v->'total_assets', 'fixed_assets', v->'fixed_assets', 'total_liabilities', v->'total_liabilities', 'business_valuation', v->'net_business_value'),
    'inventory', (select jsonb_object_agg(module, jsonb_build_object('value', val, 'qty', qty)) from
       (select module, sum(stock_value) as val, sum(qty_on_hand) as qty from public.stock_item_summary group by module) m),
    'commission', jsonb_build_object('earned', (select coalesce(sum(earned),0) from public.commission_summary), 'paid', (select coalesce(sum(paid),0) from public.commission_summary),
      'outstanding', (select coalesce(sum(remaining),0) from public.commission_summary)),
    'heat_press', jsonb_build_object('total', (select coalesce(sum(heat_press_amount),0) from public.orders where voided_at is null and status in ('Confirmed','Delivered')),
      'orders', (select count(*) from public.orders where voided_at is null and status in ('Confirmed','Delivered') and heat_press_amount > 0)),
    'valuation', v) into r;
  return r;
end $function$;

drop function if exists public.refresh_commission(uuid);

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s reset timezone', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
