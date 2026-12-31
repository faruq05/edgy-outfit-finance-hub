-- Undo of 13-order-costs-returns.sql: puts the functions and views back as they were after 01..11.
-- Data is kept: the new columns, the order_cost_payments table and every wallet row stay. Costs already paid from a wallet
-- stay paid. Orders returned or cancelled under part 13 go back to the older rule (all money received is owed back).
-- Put the previous screens back first (redeploy the earlier testv3 commit).

begin;
drop index if exists public.order_items_order_idx, public.order_other_costs_order_idx;
drop function if exists public.return_order(uuid,boolean,text,numeric,jsonb);
drop function if exists public.cancel_order(uuid,boolean,text,numeric,jsonb);
drop function if exists public.close_order(uuid,text,boolean,text,numeric,jsonb);
drop function if exists public.set_refundable(uuid,numeric,text);
drop function if exists public.pay_order_cost(uuid,uuid,uuid,date);
drop function if exists public.void_order_cost_payment(uuid,text);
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
    (((((((q.total_cod - q.product_cost) - q.courier_cost) - q.design_cost) - q.printing_cost) - q.heat_press_amount) - q.other_costs) -
        CASE
            WHEN q.is_sale THEN rf.price
            ELSE (0)::numeric
        END) AS gross_profit,
        CASE
            WHEN q.is_sale THEN q.commission_amount
            ELSE (0)::numeric
        END AS commission_earned,
    ((((((((q.total_cod - q.product_cost) - q.courier_cost) - q.design_cost) - q.printing_cost) - q.heat_press_amount) - q.other_costs) -
        CASE
            WHEN q.is_sale THEN rf.price
            ELSE (0)::numeric
        END) -
        CASE
            WHEN q.is_sale THEN q.commission_amount
            ELSE (0)::numeric
        END) AS net_profit,
    ((q.receipts + q.settlements) - q.refunds) AS received_total,
    (q.cod_courier_amount - q.settlements) AS cod_held,
        CASE
            WHEN (q.status = 'Delivered'::text) THEN GREATEST((((q.total_cod - q.receipts) + rf.advance) - q.cod_courier_amount), (0)::numeric)
            ELSE (0)::numeric
        END AS receivable,
        CASE
            WHEN ((((q.receipts + q.settlements) - q.refunds) >= (q.total_cod - rf.price)) AND (q.total_cod > (0)::numeric)) THEN 'Paid'::text
            WHEN (((q.receipts + q.settlements) - q.refunds) > (0)::numeric) THEN 'Part-paid'::text
            ELSE 'Unpaid'::text
        END AS payment_status,
    sp.goods_cost,
    sp.accessory_cost,
    sp.dtf_cost,
    rf.price AS price_refunds,
    rf.advance AS advance_refunds,
    (q.total_cod -
        CASE
            WHEN q.is_sale THEN rf.price
            ELSE (0)::numeric
        END) AS net_sales,
        CASE
            WHEN (q.status = ANY (ARRAY['Returned'::text, 'Cancelled'::text])) THEN GREATEST(((q.receipts + q.settlements) - q.refunds), (0)::numeric)
            ELSE (0)::numeric
        END AS refund_due,
        CASE
            WHEN (q.status = ANY (ARRAY['Draft'::text, 'Confirmed'::text])) THEN GREATEST(((q.receipts + q.settlements) - q.refunds), (0)::numeric)
            ELSE (0)::numeric
        END AS advance_held,
        CASE
            WHEN (q.status = 'Confirmed'::text) THEN q.product_cost
            ELSE (0)::numeric
        END AS reserved_cost
   FROM ((( SELECT o.id,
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
            (o.status = ANY (ARRAY['Confirmed'::text, 'Delivered'::text])) AS is_sale,
            COALESCE(i.amount, (0)::numeric) AS product_amount,
            COALESCE(i.cost, (0)::numeric) AS product_cost,
            (o.delivery_charge + COALESCE(i.amount, (0)::numeric)) AS total_cod,
            COALESCE(oc.total, (0)::numeric) AS other_costs,
            COALESCE(p.receipts, (0)::numeric) AS receipts,
            COALESCE(p.settlements, (0)::numeric) AS settlements,
            COALESCE(p.refunds, (0)::numeric) AS refunds,
            COALESCE(ce.amount, (0)::numeric) AS commission_amount,
            p2.name AS commission_person_name,
            p2.code AS commission_person_code
           FROM (((((( SELECT orders.id,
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
                  WHERE (orders.voided_at IS NULL)) o
             LEFT JOIN LATERAL ( SELECT sum((x.qty * x.unit_price)) AS amount,
                    sum((x.qty * x.unit_cost)) AS cost
                   FROM order_items x
                  WHERE (x.order_id = o.id)) i ON (true))
             LEFT JOIN LATERAL ( SELECT sum(x.amount) AS total
                   FROM order_other_costs x
                  WHERE (x.order_id = o.id)) oc ON (true))
             LEFT JOIN LATERAL ( SELECT sum(x.amount) FILTER (WHERE (x.kind = 'receipt'::text)) AS receipts,
                    sum(x.amount) FILTER (WHERE (x.kind = 'cod_settlement'::text)) AS settlements,
                    sum(x.amount) FILTER (WHERE (x.kind = 'refund'::text)) AS refunds
                   FROM order_payments x
                  WHERE ((x.order_id = o.id) AND (x.voided_at IS NULL))) p ON (true))
             LEFT JOIN LATERAL ( SELECT sum(x.amount) AS amount
                   FROM commission_entries x
                  WHERE ((x.order_id = o.id) AND (x.voided_at IS NULL))) ce ON (true))
             LEFT JOIN commission_people p2 ON ((p2.id = o.commission_person_id)))) q
     LEFT JOIN LATERAL ( SELECT COALESCE(sum((x.qty * x.unit_cost)) FILTER (WHERE (si.module = 'product'::text)), (0)::numeric) AS goods_cost,
            COALESCE(sum((x.qty * x.unit_cost)) FILTER (WHERE (si.module = 'accessory'::text)), (0)::numeric) AS accessory_cost,
            COALESCE(sum((x.qty * x.unit_cost)) FILTER (WHERE (si.module = 'dtf'::text)), (0)::numeric) AS dtf_cost
           FROM (order_items x
             JOIN stock_items si ON ((si.id = x.item_id)))
          WHERE (x.order_id = q.id)) sp ON (true))
     LEFT JOIN LATERAL ( SELECT COALESCE(sum(x.amount) FILTER (WHERE (x.refund_type = 'price'::text)), (0)::numeric) AS price,
            COALESCE(sum(x.amount) FILTER (WHERE (x.refund_type = 'advance'::text)), (0)::numeric) AS advance
           FROM order_payments x
          WHERE ((x.order_id = q.id) AND (x.kind = 'refund'::text) AND (x.voided_at IS NULL))) rf ON (true));
create view public.receivables_all with (security_invoker = true) as
 SELECT 'order'::text AS source,
    o.id AS ref_id,
    o.customer_id,
    o.customer_name,
    o.phone,
    o.order_no AS reference,
    o.order_date AS entry_date,
    (o.total_cod - o.cod_courier_amount) AS total_due,
    o.receipts AS received,
    o.receivable AS remaining,
        CASE
            WHEN (o.receivable <= (0)::numeric) THEN 'Paid'::text
            WHEN (o.receipts > (0)::numeric) THEN 'Part-paid'::text
            ELSE 'Unpaid'::text
        END AS status,
    NULL::date AS due_date,
    o.note,
    'order'::text AS entry_type
   FROM order_summary o
  WHERE ((o.status = 'Delivered'::text) AND ((o.total_cod - o.cod_courier_amount) > (0)::numeric))
UNION ALL
 SELECT 'opening'::text AS source,
    r.id AS ref_id,
    r.customer_id,
    r.customer_name,
    r.phone,
    r.txn_no AS reference,
    COALESCE(r.rec_date, (r.created_at)::date) AS entry_date,
    r.amount AS total_due,
    COALESCE(p.paid, (0)::numeric) AS received,
    (r.amount - COALESCE(p.paid, (0)::numeric)) AS remaining,
        CASE
            WHEN ((r.amount - COALESCE(p.paid, (0)::numeric)) <= (0)::numeric) THEN 'Paid'::text
            WHEN (COALESCE(p.paid, (0)::numeric) > (0)::numeric) THEN 'Part-paid'::text
            ELSE 'Unpaid'::text
        END AS status,
    r.due_date,
    r.note,
    r.entry_type
   FROM (opening_receivables r
     LEFT JOIN LATERAL ( SELECT sum(x.amount) AS paid
           FROM receivable_payments x
          WHERE ((x.opening_receivable_id = r.id) AND (x.voided_at IS NULL))) p ON (true))
  WHERE (r.voided_at IS NULL);
create or replace view public.shareholder_summary with (security_invoker = true) as
 WITH c AS (
         SELECT s.id,
            s.name,
            s.shares,
            s.ownership_pct,
            s.is_active,
            s.note,
            s.created_at,
            COALESCE(( SELECT sum(i.amount) AS sum
                   FROM investments i
                  WHERE ((i.shareholder_id = s.id) AND (i.voided_at IS NULL))), (0)::numeric) AS capital
           FROM shareholders s
          WHERE s.is_active
        ), t AS (
         SELECT sum(c_1.capital) AS cap,
            sum(c_1.shares) AS sh
           FROM c c_1
        )
 SELECT c.id,
    c.name,
    c.shares,
    c.ownership_pct AS recorded_pct,
    c.capital,
        CASE
            WHEN (t.cap > (0)::numeric) THEN round(((c.capital / t.cap) * (100)::numeric), 4)
            ELSE (0)::numeric
        END AS capital_ratio_pct,
        CASE
            WHEN ((t.sh > (0)::numeric) AND (c.shares IS NOT NULL)) THEN round(((c.shares / t.sh) * (100)::numeric), 4)
            ELSE NULL::numeric
        END AS share_pct,
        CASE ( SELECT business_settings.ownership_method
               FROM business_settings
              WHERE (business_settings.id = 1))
            WHEN 'shares'::text THEN
            CASE
                WHEN ((t.sh > (0)::numeric) AND (c.shares IS NOT NULL)) THEN round(((c.shares / t.sh) * (100)::numeric), 4)
                ELSE NULL::numeric
            END
            WHEN 'capital_ratio'::text THEN
            CASE
                WHEN (t.cap > (0)::numeric) THEN round(((c.capital / t.cap) * (100)::numeric), 4)
                ELSE (0)::numeric
            END
            ELSE c.ownership_pct
        END AS ownership_pct
   FROM (c
     CROSS JOIN t);
revoke all on public.order_summary, public.receivables_all from anon, authenticated;
grant select on public.order_summary, public.receivables_all to authenticated, service_role;
CREATE OR REPLACE FUNCTION public.business_valuation()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare cash numeric; pv numeric; av numeric; dv numeric; fa numeric; rec numeric; cod numeric; pay_o numeric; pay_l numeric; comm numeric;
        ta numeric; tl numeric; res numeric; due numeric; adv numeric;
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
  select coalesce(sum(reserved_cost),0), coalesce(sum(refund_due),0), coalesce(sum(advance_held),0) into res, due, adv from public.order_summary;
  ta := cash + pv + av + dv + res + fa + rec + cod; tl := pay_o + pay_l + comm + due + adv;
  return jsonb_build_object('settled_cash',cash,'product_inventory',pv,'accessory_inventory',av,'dtf_inventory',dv,'reserved_goods',res,'refunds_due',due,'customer_advances',adv,'fixed_assets',fa,
    'receivables',rec,'cod_held',cod,'total_assets',ta,'supplier_and_other_payables',pay_o,'loans_to_repay',pay_l,'unpaid_commission',comm,
    'total_liabilities',tl,'net_business_value',ta - tl,
    'note','Estimate based on recorded assets and liabilities, not a market price. COD held by couriers is counted once, as its own asset line, and is not in receivables.');
end $function$
;
CREATE OR REPLACE FUNCTION public.cancel_order(_order uuid, _restock boolean, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare o record;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
  select * into o from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if o.status in ('Cancelled','Returned') then raise exception 'Order is already %', lower(o.status); end if;
  if o.settlements > 0 then raise exception 'Void the COD settlements of this order first'; end if;
  if _restock then perform public.sm_reverse_ref('order', _order, coalesce(_reason,'Order cancelled, goods returned')); end if;
  update public.commission_entries set voided_at = now() where order_id = _order and voided_at is null;
  update public.orders set status = 'Cancelled', restocked = _restock, cancel_reason = _reason, cod_courier_amount = 0 where id = _order;
end $function$
;
CREATE OR REPLACE FUNCTION public.dashboard_summary(_year integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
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
      'sales_this_year', (select coalesce(sum(net_sales),0) from public.order_summary where is_sale and extract(year from order_date) = y),
      'delivered_orders', (select count(*) from public.orders where voided_at is null and status = 'Delivered'),
      'pending_orders', (select count(*) from public.orders where voided_at is null and status in ('Draft','Confirmed')),
      'returned_orders', (select count(*) from public.orders where voided_at is null and status = 'Returned')),
    'financial', jsonb_build_object(
      'settled_cash', v->'settled_cash', 'receivables', v->'receivables', 'cod_held', v->'cod_held', 'payables', (v->>'supplier_and_other_payables')::numeric + (v->>'loans_to_repay')::numeric + (v->>'refunds_due')::numeric,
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
end $function$
;
CREATE OR REPLACE FUNCTION public.delete_order(_id uuid, _restock boolean DEFAULT true, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare o record; p record; why text := coalesce(nullif(trim(coalesce(_reason,'')),''), 'Order deleted');
begin
  perform public.require_member();
  select * into o from public.orders where id = _id and voided_at is null for update;
  if not found then raise exception 'Order not found or already deleted'; end if;
  if o.status <> 'Draft' then perform public.require_admin(); end if;
  for p in select * from public.order_payments where order_id = _id and voided_at is null loop
    perform public.wt_reverse_ref('order_payment', p.id, why);
    update public.order_payments set voided_at = now() where id = p.id;
  end loop;
  if o.status in ('Confirmed','Delivered') then
    if _restock then perform public.sm_reverse_ref('order', _id, why || ': goods returned to stock'); end if;
    update public.commission_entries set voided_at = now() where order_id = _id and voided_at is null;
  end if;
  update public.orders set voided_at = now(), cod_courier_amount = 0 where id = _id;
end $function$
;
CREATE OR REPLACE FUNCTION public.delete_wallet_txn(_id uuid, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare t record; why text := coalesce(nullif(trim(coalesce(_reason,'')),''), 'Deleted');
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'A reason is required'; end if;
  select * into t from public.wallet_txns where id = _id;
  if not found then raise exception 'Wallet entry not found'; end if;
  case t.ref_type
    when 'order_payment' then perform public.void_order_payment(t.ref_id, why);
    when 'expense' then perform public.void_expense(t.ref_id, why);
    when 'transfer' then perform public.void_transfer(t.ref_id, why);
    when 'investment' then perform public.void_investment(t.ref_id, why);
    when 'commission_payment' then perform public.void_commission_payment(t.ref_id, why);
    when 'payable_payment' then perform public.void_payable_payment(t.ref_id, why);
    when 'loan' then perform public.void_payable(t.ref_id, why);
    when 'receivable_payment' then perform public.void_receivable_payment(t.ref_id, why);
    when 'receivable' then perform public.delete_opening_receivable(t.ref_id, why);
    when 'stock_entry' then perform public.void_stock_entry(t.ref_id, why);
    when 'asset' then perform public.void_asset(t.ref_id, why);
    else perform public.reverse_wallet_row(_id, why);
  end case;
end $function$
;
CREATE OR REPLACE FUNCTION public.import_opening(_payload jsonb, _file_name text, _commit boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare
  cur text;
  issues jsonb := '[]'; counts jsonb := '{}'; ok int := 0; bad int := 0; sheet text; r jsonb; i int; seen text[] := '{}'; key text;
  _w uuid; _item uuid; _sh uuid; _m text; result jsonb; _ref text; _per uuid; _cat uuid; _oid uuid; _lines jsonb; _lcount int; _p jsonb;
  _status text; _amt numeric; _qty numeric; _cost numeric; _date date; _paid boolean; _pct numeric;
  sheets text[] := array['wallets','items','stock_purchases','assets','receivables','payables','expenses','orders','commission_payments','shareholders'];
  need_ref text[] := array['stock_purchases','expenses','orders','commission_payments'];
begin
  perform public.require_admin();
  begin
    foreach sheet in array sheets loop
      i := 0; cur := sheet;
      for r in select * from jsonb_array_elements(coalesce(_payload->sheet,'[]'::jsonb)) loop
        i := i + 1;
        begin
          _ref := nullif(trim(coalesce(r->>'ref','')),'');
          if sheet = any(need_ref) and _ref is null then raise exception 'Ref is required (a unique id such as ORD-0001)'; end if;
          if _ref is null then _ref := md5(r::text); end if;
          if exists (select 1 from public.import_refs ir where ir.sheet = cur and ir.ref = _ref) then
            raise exception 'Already imported (ref %). Nothing changed.', _ref; end if;
          key := sheet || '|' || _ref;
          if key = any(seen) then raise exception 'Duplicate ref % in this file', _ref; end if;
          seen := seen || key;

          if sheet = 'wallets' then
            if length(trim(coalesce(r->>'name',''))) = 0 then raise exception 'Wallet name is required'; end if;
            if coalesce((nullif(r->>'opening_balance',''))::numeric,0) < 0 then raise exception 'Opening balance cannot be negative'; end if;
            insert into public.wallets (name, kind, opening_balance) values (trim(r->>'name'), coalesce(r->>'kind','Wallet'), coalesce((nullif(r->>'opening_balance',''))::numeric,0))
              on conflict (name) do update set opening_balance = excluded.opening_balance;
          elsif sheet = 'items' then
            _m := lower(coalesce(r->>'module',''));
            if _m not in ('product','accessory','dtf') then raise exception 'Module must be product, accessory or dtf'; end if;
            if length(trim(coalesce(r->>'name',''))) = 0 then raise exception 'Item name is required'; end if;
            if coalesce((nullif(r->>'qty',''))::numeric,0) <= 0 then raise exception 'Quantity must be more than zero'; end if;
            if coalesce((nullif(r->>'unit_cost',''))::numeric,0) < 0 then raise exception 'Cost cannot be negative'; end if;
            key := _m || '|' || lower(trim(coalesce(nullif(r->>'sku',''), r->>'name')));
            if exists (select 1 from public.stock_items where module = _m and (lower(trim(name)) = lower(trim(r->>'name')) or (nullif(r->>'sku','') is not null and lower(trim(sku)) = lower(trim(r->>'sku'))))) then
              raise exception 'Item or SKU already exists: use New/Old entry on the item instead'; end if;
            insert into public.stock_items (module, sku, name, category, unit, selling_price) values (_m, nullif(trim(r->>'sku'),''), trim(r->>'name'), r->>'category',
              coalesce(nullif(r->>'unit',''),'pcs'), coalesce((nullif(r->>'selling_price',''))::numeric,0)) returning id into _item;
            perform public.post_stock_entry(_item, 'old', (nullif(r->>'qty',''))::numeric, coalesce((nullif(r->>'unit_cost',''))::numeric,0), coalesce((nullif(r->>'date',''))::date, current_date), 'Opening import');
          elsif sheet = 'stock_purchases' then
            _m := lower(coalesce(r->>'module',''));
            if _m not in ('product','accessory','dtf') then raise exception 'Module must be product, accessory or dtf'; end if;
            if length(trim(coalesce(r->>'item_name',''))) = 0 then raise exception 'Item name is required'; end if;
            _qty := coalesce((nullif(r->>'qty',''))::numeric,0); _cost := coalesce((nullif(r->>'unit_cost',''))::numeric,-1);
            if _qty <= 0 then raise exception 'Quantity must be more than zero'; end if;
            if _cost < 0 then raise exception 'Cost per unit is required'; end if;
            _date := coalesce((nullif(r->>'date',''))::date, current_date);
            select id into _item from public.stock_items where module = _m and lower(trim(name)) = lower(trim(r->>'item_name')) and voided_at is null;
            if _item is null then
              insert into public.stock_items (module, name, unit, selling_price) values (_m, trim(r->>'item_name'), 'pcs', 0) returning id into _item; end if;
            _amt := coalesce((nullif(r->>'paid_amount',''))::numeric,0);
            if _amt < 0 or _amt > _qty * _cost then raise exception 'Amount paid must be between 0 and the purchase total'; end if;
            _w := null;
            if nullif(trim(coalesce(r->>'paid_wallet','')),'') is not null then
              select id into _w from public.wallets where lower(name) = lower(trim(r->>'paid_wallet')) and is_active;
              if _w is null then raise exception 'Wallet "%" not found', r->>'paid_wallet'; end if; end if;
            if _amt > 0 and _w is null then raise exception 'Choose the wallet the payment came from'; end if;
            perform public.post_stock_entry(_item, 'new', _qty, _cost, _date, coalesce(nullif(r->>'note',''), 'Import ' || _ref), null, nullif(trim(coalesce(r->>'supplier','')),''), _w, _amt);
          elsif sheet = 'assets' then
            if coalesce((nullif(r->>'value',''))::numeric,-1) < 0 then raise exception 'Asset value is required and cannot be negative'; end if;
            perform public.post_asset(r->>'name', r->>'category', 'old', (nullif(r->>'value',''))::numeric, coalesce((nullif(r->>'date',''))::date, current_date), r->>'note');
          elsif sheet = 'receivables' then
            if coalesce((nullif(r->>'amount',''))::numeric,0) <= 0 then raise exception 'Amount must be more than zero'; end if;
            perform public.add_opening_receivable(null, r->>'customer_name', r->>'phone', (nullif(r->>'amount',''))::numeric, (nullif(r->>'due_date',''))::date, coalesce(r->>'note','Opening receivable'));
          elsif sheet = 'payables' then
            if coalesce((nullif(r->>'amount',''))::numeric,0) <= 0 then raise exception 'Amount must be more than zero'; end if;
            if length(trim(coalesce(r->>'party',''))) = 0 then raise exception 'Supplier/person name is required'; end if;
            perform public.add_payable(r->>'party', null, (nullif(r->>'amount',''))::numeric, coalesce((nullif(r->>'date',''))::date, current_date), coalesce(r->>'reason','Opening payable'), (nullif(r->>'due_date',''))::date);
          elsif sheet = 'expenses' then
            _amt := coalesce((nullif(r->>'amount',''))::numeric,0);
            if _amt <= 0 then raise exception 'Amount must be more than zero'; end if;
            _date := coalesce((nullif(r->>'date',''))::date, current_date);
            select id into _cat from public.expense_categories where lower(name) = lower(trim(coalesce(r->>'category',''))) ;
            if _cat is null then
              if length(trim(coalesce(r->>'category',''))) = 0 then raise exception 'Expense category is required'; end if;
              insert into public.expense_categories (name, sort) values (trim(r->>'category'), 99) returning id into _cat; end if;
            _paid := lower(coalesce(r->>'paid','yes')) in ('yes','y','true','1','paid');
            _w := null;
            if nullif(trim(coalesce(r->>'wallet','')),'') is not null then
              select id into _w from public.wallets where lower(name) = lower(trim(r->>'wallet')) and is_active;
              if _w is null then raise exception 'Wallet "%" not found', r->>'wallet'; end if; end if;
            if _paid and _w is null then raise exception 'Paid expense needs a wallet'; end if;
            perform public.post_expense(_date, _cat, _amt, _paid, _w, coalesce(nullif(r->>'note',''), 'Import ' || _ref), null, nullif(trim(coalesce(r->>'payee','')),''));
          elsif sheet = 'orders' then
            _status := coalesce(nullif(trim(r->>'status'),''), 'Delivered');
            if _status not in ('Draft','Confirmed','Delivered') then raise exception 'Status must be Draft, Confirmed or Delivered'; end if;
            if lower(coalesce(r->>'collection','direct')) not in ('direct','courier') then raise exception 'Collection must be direct or courier'; end if;
            select coalesce(jsonb_agg(jsonb_build_object('item_id', si.id, 'qty', (x->>'qty')::numeric, 'unit_price', coalesce(nullif(x->>'unit_price','')::numeric,0))), '[]'::jsonb), count(*)
              into _lines, _lcount
              from jsonb_array_elements(coalesce(_payload->'order_items','[]'::jsonb)) x
              join public.stock_items si on si.module = lower(x->>'module') and lower(trim(si.name)) = lower(trim(x->>'item_name')) and si.voided_at is null
              where x->>'order_ref' = _ref;
            if _lcount <> (select count(*) from jsonb_array_elements(coalesce(_payload->'order_items','[]'::jsonb)) x where x->>'order_ref' = _ref) then
              raise exception 'An order line names an item that is not in Products, Accessories or DTF'; end if;
            if _status <> 'Draft' and _lcount = 0 then raise exception 'Add at least one order line (sheet Order lines) before confirming'; end if;
            _per := null; _pct := null;
            if nullif(trim(coalesce(r->>'commission_person','')),'') is not null then
              select id into _per from public.commission_people where lower(name) = lower(trim(r->>'commission_person')) and is_active;
              if _per is null then raise exception 'Commission person "%" not found', r->>'commission_person'; end if; end if;
            _amt := coalesce((nullif(r->>'paid_amount',''))::numeric,0); _w := null;
            if nullif(trim(coalesce(r->>'paid_wallet','')),'') is not null then
              select id into _w from public.wallets where lower(name) = lower(trim(r->>'paid_wallet')) and is_active;
              if _w is null then raise exception 'Wallet "%" not found', r->>'paid_wallet'; end if; end if;
            if _amt > 0 and _w is null then raise exception 'Choose the wallet the payment came in to'; end if;
            _p := jsonb_build_object('status', _status, 'order_date', coalesce((nullif(r->>'order_date',''))::date, current_date),
              'customer_name', coalesce(nullif(trim(r->>'customer_name'),''), 'Walk-in'), 'phone', nullif(trim(coalesce(r->>'phone','')),''),
              'collection_mode', lower(coalesce(nullif(r->>'collection',''),'direct')), 'commission_person_id', _per,
              'courier_cost', coalesce((nullif(r->>'courier_cost',''))::numeric,0), 'design_cost', coalesce((nullif(r->>'design_cost',''))::numeric,0),
              'printing_cost', coalesce((nullif(r->>'printing_cost',''))::numeric,0), 'heat_press_amount', coalesce((nullif(r->>'heat_press_amount',''))::numeric,0),
              'note', coalesce(nullif(r->>'note',''), 'Import ' || _ref), 'items', _lines);
            if _amt > 0 then
              _p := _p || jsonb_build_object('initial_payment', jsonb_build_object('amount', _amt, 'wallet_id', _w,
                'date', coalesce((nullif(r->>'paid_date',''))::date, (nullif(r->>'order_date',''))::date, current_date), 'note', 'Import ' || _ref)); end if;
            _oid := public.save_order(_p);
          elsif sheet = 'commission_payments' then
            _amt := coalesce((nullif(r->>'amount',''))::numeric,0);
            if _amt <= 0 then raise exception 'Amount must be more than zero'; end if;
            select id into _per from public.commission_people where lower(name) = lower(trim(coalesce(r->>'person',''))) and is_active;
            if _per is null then raise exception 'Commission person "%" not found', r->>'person'; end if;
            select id into _w from public.wallets where lower(name) = lower(trim(coalesce(r->>'wallet',''))) and is_active;
            if _w is null then raise exception 'Wallet "%" not found', r->>'wallet'; end if;
            perform public.pay_commission(_per, _w, _amt, coalesce((nullif(r->>'date',''))::date, current_date), coalesce(nullif(r->>'note',''), 'Import ' || _ref));
          elsif sheet = 'shareholders' then
            if length(trim(coalesce(r->>'name',''))) = 0 then raise exception 'Shareholder name is required'; end if;
            select id into _sh from public.shareholders where lower(name) = lower(trim(r->>'name'));
            if _sh is null then insert into public.shareholders (name, ownership_pct) values (trim(r->>'name'), (nullif(r->>'ownership_pct',''))::numeric) returning id into _sh; end if;
            perform public.post_investment(_sh, 'opening', (nullif(r->>'amount',''))::numeric, coalesce((nullif(r->>'date',''))::date, current_date), null, 'Opening import');
          end if;
          insert into public.import_refs (sheet, ref) values (sheet, _ref);
          ok := ok + 1;
          counts := counts || jsonb_build_object(sheet, coalesce((counts->>sheet)::int, 0) + 1);
        exception when others then
          bad := bad + 1;
          issues := issues || jsonb_build_array(jsonb_build_object('sheet', sheet, 'row', i, 'ref', _ref, 'error', sqlerrm));
        end;
      end loop;
    end loop;
    -- Order lines whose order is missing from the Orders sheet
    for r in select * from jsonb_array_elements(coalesce(_payload->'order_items','[]'::jsonb)) loop
      if not exists (select 1 from jsonb_array_elements(coalesce(_payload->'orders','[]'::jsonb)) o where o->>'ref' = r->>'order_ref') then
        bad := bad + 1; issues := issues || jsonb_build_array(jsonb_build_object('sheet','order_items','row',0,'ref',r->>'order_ref','error','Order line has no matching order ref in the Orders sheet'));
      end if;
    end loop;
    result := jsonb_build_object('committed', _commit, 'accepted', ok, 'rejected', bad, 'accepted_by_sheet', counts, 'issues', issues);
    if not _commit then raise exception 'DRY_RUN'; end if;
    insert into public.import_logs (file_name, inserted, skipped, issues, summary) values (coalesce(_file_name,'import'), ok, bad, issues, result);
  exception when others then
    if sqlerrm <> 'DRY_RUN' then raise; end if;
  end;
  return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.record_order_payment(_order uuid, _kind text, _wallet uuid, _amount numeric, _date date, _note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare s record; _id uuid := gen_random_uuid(); _wk text;
begin
  perform public.require_member();
  select * into s from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _kind = 'receipt' then
    if s.status in ('Cancelled','Returned') then raise exception 'This order is %', lower(s.status); end if;
    if _amount > s.total_cod - s.receipts + s.advance_refunds - s.cod_courier_amount then raise exception 'Payment (%) is more than the amount still owed by the customer (%)', _amount, s.total_cod - s.receipts + s.advance_refunds - s.cod_courier_amount; end if;
    _wk := case when s.status = 'Delivered' then 'customer_receipt' else 'order_receipt' end;
  elsif _kind = 'cod_settlement' then
    if _amount > s.cod_held then raise exception 'Settlement (%) is more than the COD still held by the courier (%)', _amount, s.cod_held; end if;
    _wk := 'cod_settlement';
  elsif _kind = 'refund' then
    perform public.require_admin();
    if _amount > s.received_total then raise exception 'Refund (%) is more than the money received for this order (%)', _amount, s.received_total; end if;
    _wk := 'refund';
  else raise exception 'Unknown payment type'; end if;
  insert into public.order_payments (id, txn_no, order_id, kind, wallet_id, amount, pay_date, note, refund_type)
  values (_id, public.next_txn_id('OPY'), _order, _kind, _wallet, _amount, coalesce(_date,current_date), _note,
    case when _kind <> 'refund' then null when s.status = 'Delivered' then 'price' when s.status in ('Draft','Confirmed') then 'advance' end);
  perform public.wt_post(_wallet, case when _kind = 'refund' then 'out' else 'in' end, _amount, _wk, _date, coalesce(_note, s.order_no), 'order_payment', _id);
  if _kind = 'refund' then perform public.refresh_commission(_order); end if;
  return _id;
end $function$
;
CREATE OR REPLACE FUNCTION public.return_order(_order uuid, _restock boolean, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare o record;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
  select * into o from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if o.status not in ('Confirmed','Delivered') then raise exception 'Only a confirmed or delivered order can be returned'; end if;
  if _restock then perform public.sm_reverse_ref('order', _order, coalesce(_reason,'Order returned, goods back in stock')); end if;
  update public.commission_entries set voided_at = now() where order_id = _order and voided_at is null;
  -- the courier no longer holds anything for this order; what it already settled stays recorded
  update public.orders set status = 'Returned', restocked = _restock, cancel_reason = _reason, cod_courier_amount = o.settlements where id = _order;
end $function$
;
CREATE OR REPLACE FUNCTION public.save_order(_p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare
  _id uuid := nullif(_p->>'id','')::uuid; old_found boolean := false; old_status text; old_mode text; old_cod numeric; old_person uuid; old_pct numeric; _status text := coalesce(_p->>'status','Draft');
  _cust uuid := nullif(_p->>'customer_id','')::uuid; _cname text := trim(coalesce(_p->>'customer_name',''));
  _phone text := nullif(trim(coalesce(_p->>'phone','')),''); _person uuid := nullif(_p->>'commission_person_id','')::uuid;
  _pct numeric; _mode text := coalesce(_p->>'collection_mode','direct');
  it jsonb; oc jsonb; q numeric; v numeric; _avg numeric; _cost numeric; _qty numeric; _price numeric;
  _kept jsonb := '{}'::jsonb; s record; _cod numeric; _settled numeric := 0; _receipts numeric := 0; _paywallet uuid; _payamt numeric;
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
    if old_status in ('Confirmed','Delivered') then
      select coalesce(jsonb_object_agg(item_id, c), '{}'::jsonb) into _kept
        from (select item_id, sum(qty * unit_cost) / sum(qty) as c from public.order_items where order_id = _id group by item_id) k;
    end if;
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
    _avg := coalesce((_kept->>(it->>'item_id'))::numeric, case when q > 0 then v / q else 0 end);
    if _status in ('Confirmed','Delivered') then
      if q < _qty then raise exception 'Not enough stock for "%": available %, needed %', (select name from public.stock_items where id = (it->>'item_id')::uuid), q, _qty; end if;
      perform public.sm_post((it->>'item_id')::uuid, 'sale', -_qty, -round(_qty * _avg, 4), (select order_date from public.orders where id = _id), 'order', _id);
      -- no goods left: clear any value left behind, so it cannot inflate the valuation (reversed with the order)
      select q_on_hand, q_value into q, v from public.stock_qty_value((it->>'item_id')::uuid);
      if q = 0 and v <> 0 then
        perform public.sm_post((it->>'item_id')::uuid, 'adjust', 0, -v, (select order_date from public.orders where id = _id), 'order', _id, 'No stock left');
      end if;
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
  _receipts := s.receipts - s.advance_refunds; _settled := s.settlements;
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
end $function$
;
CREATE OR REPLACE FUNCTION public.void_order_payment(_id uuid, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
begin
  perform public.require_admin();
  if not exists (select 1 from public.order_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('order_payment', _id, _reason);
  update public.order_payments set voided_at = now() where id = _id;
  perform public.refresh_commission((select order_id from public.order_payments where id = _id));
end $function$
;
CREATE OR REPLACE FUNCTION public.repay_payable(_payable uuid, _wallet uuid, _amount numeric, _date date, _note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare p record; _id uuid := gen_random_uuid(); _rem numeric;
begin
  perform public.require_member();
  select * into p from public.payables_summary where id = _payable;
  if not found or p.voided_at is not null then raise exception 'Payable not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _amount > p.remaining then raise exception 'Repayment (%) is more than the remaining payable (%)', _amount, p.remaining; end if;
  insert into public.payable_payments (id, txn_no, payable_id, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('PPY'), _payable, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, 'out', _amount, 'payable_repayment', _date, coalesce(_note, 'Repayment to ' || p.party_name), 'payable_payment', _id);
  return _id;
end $function$
;
CREATE OR REPLACE FUNCTION public.pay_commission(_person uuid, _wallet uuid, _amount numeric, _date date, _note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare _id uuid := gen_random_uuid(); s record;
begin
  perform public.require_admin();
  select * into s from public.commission_summary where id = _person;
  if not found then raise exception 'Commission person not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if round(_amount,2) > round(s.remaining,2) then raise exception 'Payment (%) is more than the outstanding commission (%)', _amount, s.remaining; end if;
  insert into public.commission_payments (id, txn_no, person_id, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('CPY'), _person, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, 'out', _amount, 'commission_payment', _date, coalesce(_note,'Commission paid to ' || s.name), 'commission_payment', _id);
  return _id;
end $function$
;
CREATE OR REPLACE FUNCTION public.receive_payment(_source text, _ref uuid, _wallet uuid, _amount numeric, _date date, _note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare _id uuid := gen_random_uuid(); r record;
begin
  perform public.require_member();
  if _source = 'order' then return public.record_order_payment(_ref, 'receipt', _wallet, _amount, _date, _note); end if;
  select * into r from public.receivables_all where source = 'opening' and ref_id = _ref;
  if not found then raise exception 'Receivable not found'; end if;
  if _amount is null or _amount <= 0 then raise exception 'Amount must be more than zero'; end if;
  if _amount > r.remaining then raise exception 'Payment (%) is more than the amount still owed (%)', _amount, r.remaining; end if;
  insert into public.receivable_payments (id, txn_no, opening_receivable_id, wallet_id, amount, pay_date, note)
  values (_id, public.next_txn_id('RPY'), _ref, _wallet, _amount, coalesce(_date,current_date), _note);
  perform public.wt_post(_wallet, 'in', _amount, case when r.entry_type = 'new' then 'loan_returned' else 'customer_receipt' end, _date, coalesce(_note, 'Receipt from ' || r.customer_name), 'receivable_payment', _id);
  return _id;
end $function$
;
CREATE OR REPLACE FUNCTION public.void_payable(_id uuid, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare p record;
begin
  perform public.require_admin();
  select * into p from public.payables where id = _id and voided_at is null;
  if not found then raise exception 'Payable not found or already void'; end if;
  if p.kind in ('purchase','expense') then raise exception 'Void the purchase or expense that created this payable instead'; end if;
  if exists (select 1 from public.payable_payments where payable_id = _id and voided_at is null) then raise exception 'Void its repayments first'; end if;
  if p.kind = 'loan' then perform public.wt_reverse_ref('loan', _id, _reason); end if;
  update public.payables set voided_at = now() where id = _id;
end $function$
;
CREATE OR REPLACE FUNCTION public.delete_opening_receivable(_id uuid, _reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Dhaka'
AS $function$
declare p record; why text := coalesce(nullif(trim(coalesce(_reason,'')),''), 'Receivable deleted');
begin
  perform public.require_admin();
  if not exists (select 1 from public.opening_receivables where id = _id and voided_at is null) then raise exception 'Receivable not found or already deleted'; end if;
  for p in select * from public.receivable_payments where opening_receivable_id = _id and voided_at is null loop
    perform public.wt_reverse_ref('receivable_payment', p.id, why);
    update public.receivable_payments set voided_at = now() where id = p.id;
  end loop;
  perform public.wt_reverse_ref('receivable', _id, why);  -- money given out returns to its wallet
  update public.opening_receivables set voided_at = now() where id = _id;
end $function$
;
drop function if exists public.sync_order_costs(uuid);
revoke execute on function public.return_order(uuid,boolean,text), public.cancel_order(uuid,boolean,text) from public, anon;
grant execute on function public.return_order(uuid,boolean,text), public.cancel_order(uuid,boolean,text) to authenticated, service_role;
notify pgrst, 'reload schema';
commit;
