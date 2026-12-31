-- Edgy Outfit V3 / part 13: order cost payments, returns, refundable amount, manual ownership (rules approved 31 Dec).
-- Run after 01..11 and just before the matching screens go live. Safe to re-run. No existing order, payment or wallet
-- row is changed or deleted: an order saved earlier keeps its results until somebody edits or closes it.
-- To undo: run 13-rollback.sql. To see which older orders deserve a look: run 13-orders-to-review.sql (read only).
--   1. Every order cost says how it is settled: 'wallet' (a wallet pays it), 'unpaid' (a liability once delivered),
--      'cod' (the courier keeps it from the COD) or 'elsewhere' (already recorded, for example in a monthly bill).
--      Empty = an older order that never said. Heat press is internal and has no settlement.
--   2. A returned or cancelled order keeps its own result: money kept - costs spent - goods lost. No commission.
--   3. The administrator types the refundable amount. Only what is still to refund is a liability.
--   4. Ownership is the percentage typed by the administrator. The capital percentage is separate and never replaces it.
--   5. A supplier due, a commission or a customer due can no longer be paid twice by two people pressing Save together.
--   6. Two indexes, so pages stay quick with thousands of orders.
-- After this script, 10-permissions-and-check.sql lists the old return_order and cancel_order as missing: that is expected.

begin;

alter table public.orders add column if not exists courier_settle text check (courier_settle in ('wallet','unpaid','cod','elsewhere')),
  add column if not exists courier_wallet_id uuid references public.wallets(id), add column if not exists courier_paid_on date,
  add column if not exists closed_from text check (closed_from in ('Draft','Confirmed','Delivered')), -- status before Returned/Cancelled; empty = closed before this script
  add column if not exists refund_agreed numeric check (refund_agreed >= 0);
alter table public.order_other_costs add column if not exists settle text check (settle in ('wallet','unpaid','cod','elsewhere')),
  add column if not exists wallet_id uuid references public.wallets(id), add column if not exists paid_on date;
alter table public.order_items add column if not exists returned_qty numeric not null default 0 check (returned_qty >= 0 and returned_qty <= qty);
alter table public.order_payments drop constraint if exists order_payments_refund_type_check;
alter table public.order_payments add constraint order_payments_refund_type_check check (refund_type in ('price','advance','return'));
alter table public.wallet_txns drop constraint if exists wallet_txns_kind_check;
alter table public.wallet_txns add constraint wallet_txns_kind_check check (kind in ('order_receipt','cod_settlement','customer_receipt','refund',
  'purchase_payment','asset_payment','expense','commission_payment','payable_repayment','loan_received','loan_given','loan_returned','investment',
  'transfer_in','transfer_out','correction','reversal','order_cost'));

create table if not exists public.order_cost_payments (
  id uuid primary key default gen_random_uuid(),
  txn_no text not null unique,
  order_id uuid not null references public.orders(id),
  cost_id uuid not null,                            -- order_other_costs.id, or the order's own id for its courier cost
  label text not null,
  wallet_id uuid not null references public.wallets(id),
  amount numeric not null check (amount > 0), pay_date date not null default current_date,
  voided_at timestamptz, created_by uuid default auth.uid(), created_at timestamptz not null default now());
create unique index if not exists order_cost_one_live_payment on public.order_cost_payments (cost_id) where voided_at is null;
create index if not exists order_cost_payments_order_idx on public.order_cost_payments (order_id);
alter table public.order_cost_payments enable row level security;
revoke all on public.order_cost_payments from anon, authenticated;
grant select on public.order_cost_payments to authenticated;
grant all on public.order_cost_payments to service_role;
drop policy if exists "team select" on public.order_cost_payments;
create policy "team select" on public.order_cost_payments for select to authenticated using ((select public.is_member((select auth.uid()))));
drop trigger if exists activity_log_trg on public.order_cost_payments;
create trigger activity_log_trg after insert or update or delete on public.order_cost_payments for each row execute function public.log_activity();

-- ---------- order_summary ----------
drop view if exists public.receivables_all;
drop view if exists public.order_summary;
create view public.order_summary with (security_invoker = true) as
select z.*,
  z.gross_profit - z.commission_earned as net_profit
from (
select q.*,
  sp.goods_cost, sp.accessory_cost, sp.dtf_cost,
  rf.price as price_refunds, rf.advance as advance_refunds, rf.ret as return_refunds,
  q.is_sale or q.closed_from is not null as in_profit,
  case when q.is_sale then q.commission_amount else 0 end as commission_earned,
  k.kept as cost_kept, k.due as cost_due, k.spent as cost_spent, k.lost as lost_goods,
  q.receipts + q.settlements - q.refunds as received_total,          -- money that reached the wallets
  k.paid as customer_paid,                                          -- money the customer paid, including what the courier kept
  r.refund_due,
  case when q.closed_from is not null then k.paid - r.refund_due else 0 end as retained,
  case when q.closed_from is not null then k.paid - r.refund_due - k.spent - k.lost
    else q.total_cod - q.product_cost - q.courier_cost - q.design_cost - q.printing_cost - q.heat_press_amount - q.other_costs - case when q.is_sale then rf.price else 0 end end as gross_profit,
  case when q.closed_from is not null then 0 else q.cod_courier_amount - q.settlements - k.kept end as cod_held,
  case when q.status = 'Delivered' then greatest(q.total_cod - q.receipts + rf.advance - q.cod_courier_amount, 0) else 0 end as receivable,
  case when k.paid >= q.total_cod - rf.price and q.total_cod > 0 then 'Paid' when k.paid > 0 then 'Part-paid' else 'Unpaid' end as payment_status,
  q.total_cod - case when q.is_sale then rf.price else 0 end as net_sales,
  case when q.status in ('Draft','Confirmed') then greatest(q.receipts + q.settlements - q.refunds, 0) else 0 end as advance_held,
  case when q.status = 'Confirmed' then q.product_cost else 0 end as reserved_cost
from (
  select o.*, o.status in ('Confirmed','Delivered') as is_sale,
    coalesce(i.amount,0) as product_amount, coalesce(i.cost,0) as product_cost,
    o.delivery_charge + coalesce(i.amount,0) as total_cod,
    coalesce(oc.total,0) as other_costs,
    coalesce(p.receipts,0) as receipts, coalesce(p.settlements,0) as settlements, coalesce(p.refunds,0) as refunds,
    coalesce(ce.amount,0) as commission_amount,
    p2.name as commission_person_name, p2.code as commission_person_code,
    c.by_wallet as costs_from_wallet, c.by_unpaid as costs_unpaid, c.by_cod as costs_from_cod, c.by_other as costs_elsewhere, c.by_none as costs_not_stated,
    coalesce(i.not_back,0) as not_back_cost
  from (select * from public.orders where voided_at is null) o
  left join lateral (select sum(qty*unit_price) as amount, sum(qty*unit_cost) as cost, sum((qty-returned_qty)*unit_cost) as not_back from public.order_items x where x.order_id = o.id) i on true
  left join lateral (select sum(amount) as total from public.order_other_costs x where x.order_id = o.id) oc on true
  left join lateral (select sum(amount) filter (where kind='receipt') as receipts, sum(amount) filter (where kind='cod_settlement') as settlements,
      sum(amount) filter (where kind='refund') as refunds from public.order_payments x where x.order_id = o.id and x.voided_at is null) p on true
  left join lateral (select sum(amount) as amount from public.commission_entries x where x.order_id = o.id and x.voided_at is null) ce on true
  left join public.commission_people p2 on p2.id = o.commission_person_id
  left join lateral (select coalesce(sum(amount) filter (where settle = 'wallet'),0) as by_wallet, coalesce(sum(amount) filter (where settle = 'unpaid'),0) as by_unpaid,
      coalesce(sum(amount) filter (where settle = 'cod'),0) as by_cod, coalesce(sum(amount) filter (where settle = 'elsewhere'),0) as by_other,
      coalesce(sum(amount) filter (where settle is null),0) as by_none
    from (select o.courier_cost as amount, o.courier_settle as settle union all select x.amount, x.settle from public.order_other_costs x where x.order_id = o.id) u) c on true
) q
left join lateral (select coalesce(sum(x.qty*x.unit_cost) filter (where si.module = 'product'),0) as goods_cost,
    coalesce(sum(x.qty*x.unit_cost) filter (where si.module = 'accessory'),0) as accessory_cost,
    coalesce(sum(x.qty*x.unit_cost) filter (where si.module = 'dtf'),0) as dtf_cost
  from public.order_items x join public.stock_items si on si.id = x.item_id where x.order_id = q.id) sp on true
left join lateral (select coalesce(sum(amount) filter (where refund_type = 'price'),0) as price,
    coalesce(sum(amount) filter (where refund_type = 'advance'),0) as advance, coalesce(sum(amount) filter (where refund_type = 'return'),0) as ret
  from public.order_payments x where x.order_id = q.id and x.kind = 'refund' and x.voided_at is null) rf on true
-- the parcel went out (delivered, or came back), so its costs were really spent; cancelled before that, only costs already paid count
left join lateral (select q.status = 'Delivered' or (q.closed_from is not null and (q.status = 'Returned' or q.closed_from = 'Delivered')) as sent) g on true
left join lateral (select case when g.sent and (q.collection_mode = 'courier' or q.closed_from is not null) then q.costs_from_cod else 0 end as kept0) h on true
left join lateral (select h.kept0 as kept, case when g.sent then q.costs_unpaid else 0 end as due,
    case when q.closed_from is null then 0 when g.sent then q.courier_cost + q.design_cost + q.printing_cost + q.other_costs else q.costs_from_wallet end as spent,
    case when q.closed_from in ('Confirmed','Delivered') then q.not_back_cost else 0 end as lost,
    q.receipts + q.settlements - q.refunds + case when q.closed_from is not null or q.settlements > 0 or q.cod_courier_amount = h.kept0 then h.kept0 else 0 end as paid) k on true
left join lateral (select case when q.closed_from is not null then greatest(coalesce(q.refund_agreed,0) - rf.ret, 0)
    when q.status in ('Returned','Cancelled') then greatest(q.receipts + q.settlements - q.refunds, 0) else 0 end as refund_due) r on true
) z;
create view public.receivables_all with (security_invoker = true) as
select 'order'::text as source, o.id as ref_id, o.customer_id, o.customer_name, o.phone, o.order_no as reference, o.order_date as entry_date,
  o.total_cod - o.cod_courier_amount as total_due, o.receipts as received, o.receivable as remaining,
  case when o.receivable <= 0 then 'Paid' when o.receipts > 0 then 'Part-paid' else 'Unpaid' end as status, null::date as due_date, o.note, 'order'::text as entry_type
from public.order_summary o where o.status = 'Delivered' and o.total_cod - o.cod_courier_amount > 0
union all
select 'opening', r.id, r.customer_id, r.customer_name, r.phone, r.txn_no, coalesce(r.rec_date, (r.created_at)::date), r.amount, coalesce(p.paid,0), r.amount - coalesce(p.paid,0),
  case when r.amount - coalesce(p.paid,0) <= 0 then 'Paid' when coalesce(p.paid,0) > 0 then 'Part-paid' else 'Unpaid' end, r.due_date, r.note, r.entry_type
from public.opening_receivables r
left join lateral (select sum(amount) as paid from public.receivable_payments x where x.opening_receivable_id = r.id and x.voided_at is null) p on true
where r.voided_at is null;
revoke all on public.order_summary, public.receivables_all from anon, authenticated;
grant select on public.order_summary, public.receivables_all to authenticated, service_role;

-- ---------- order costs paid from a wallet ----------
-- Makes the wallet match what the order says: one live payment per cost settled by 'wallet', none for the others.
-- An unchanged payment is left alone; a changed one is reversed and posted again.
create or replace function public.sync_order_costs(_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o record; c record; p record; _id uuid;
begin
  select * into o from public.orders where id = _order;
  for p in select * from public.order_cost_payments x where x.order_id = _order and x.voided_at is null loop
    if o.voided_at is null and o.status <> 'Draft' and exists (
        select 1 from (select o.id as cid, o.courier_cost as amount, o.courier_settle as settle, o.courier_wallet_id as wallet, o.courier_paid_on as paid_on
          union all select x.id, x.amount, x.settle, x.wallet_id, x.paid_on from public.order_other_costs x where x.order_id = _order) k
        where k.cid = p.cost_id and k.settle = 'wallet' and k.amount = p.amount and k.wallet = p.wallet_id and coalesce(k.paid_on, p.pay_date) = p.pay_date) then continue; end if;
    perform public.wt_reverse_ref('order_cost', p.id, 'Order cost changed');
    update public.order_cost_payments set voided_at = now() where id = p.id;
  end loop;
  if o.voided_at is not null or o.status = 'Draft' then return; end if;
  for c in select * from (select o.id as cid, 'Courier cost'::text as label, o.courier_cost as amount, o.courier_settle as settle, o.courier_wallet_id as wallet, o.courier_paid_on as paid_on
      union all select x.id, x.label, x.amount, x.settle, x.wallet_id, x.paid_on from public.order_other_costs x where x.order_id = _order) k
      where k.settle = 'wallet' and k.amount > 0 and not exists (select 1 from public.order_cost_payments y where y.cost_id = k.cid and y.voided_at is null) loop
    if c.wallet is null then raise exception 'Choose the wallet that paid "%"', c.label; end if;
    _id := gen_random_uuid();
    insert into public.order_cost_payments (id, txn_no, order_id, cost_id, label, wallet_id, amount, pay_date)
    values (_id, public.next_txn_id('OCP'), _order, c.cid, c.label, c.wallet, c.amount, coalesce(c.paid_on, o.order_date));
    perform public.wt_post(c.wallet, 'out', c.amount, 'order_cost', coalesce(c.paid_on, o.order_date), c.label || ' ' || o.order_no, 'order_cost', _id);
  end loop;
end $$;
revoke execute on function public.sync_order_costs(uuid) from public, anon, authenticated;

-- Pays a cost that was saved as "not paid yet". _cost = the other cost's id, or empty for the courier cost.
create or replace function public.pay_order_cost(_order uuid, _cost uuid, _wallet uuid, _date date) returns void
language plpgsql security definer set search_path = public as $$
declare s record; n int;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
  select * into s from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if _wallet is null then raise exception 'Choose the wallet that pays'; end if;
  if s.status = 'Draft' or (s.closed_from is not null and s.cost_due = 0) then raise exception 'This order has no cost waiting to be paid'; end if;
  if _cost is null then update public.orders set courier_settle = 'wallet', courier_wallet_id = _wallet, courier_paid_on = coalesce(_date, current_date) where id = _order and courier_settle = 'unpaid' and courier_cost > 0;
  else update public.order_other_costs set settle = 'wallet', wallet_id = _wallet, paid_on = coalesce(_date, current_date) where id = _cost and order_id = _order and settle = 'unpaid'; end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'This cost is not waiting to be paid'; end if;
  perform public.sync_order_costs(_order);
end $$;

-- Deletes a cost payment: the wallet gets its money back and the cost is "not paid yet" again.
create or replace function public.void_order_cost_payment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  perform public.require_admin();
  select * into p from public.order_cost_payments where id = _id and voided_at is null for update;
  if not found then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('order_cost', _id, _reason);
  update public.order_cost_payments set voided_at = now() where id = _id;
  if p.cost_id = p.order_id then update public.orders set courier_settle = 'unpaid', courier_wallet_id = null, courier_paid_on = null where id = p.order_id;
  else update public.order_other_costs set settle = 'unpaid', wallet_id = null, paid_on = null where id = p.cost_id; end if;
end $$;

create or replace function public.save_order(_p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  _id uuid := nullif(_p->>'id','')::uuid; old_found boolean := false; old_status text; old_mode text; old_cod numeric; old_person uuid; old_pct numeric; _status text := coalesce(_p->>'status','Draft');
  _cust uuid := nullif(_p->>'customer_id','')::uuid; _cname text := trim(coalesce(_p->>'customer_name',''));
  _phone text := nullif(trim(coalesce(_p->>'phone','')),''); _person uuid := nullif(_p->>'commission_person_id','')::uuid;
  _pct numeric; _mode text := coalesce(_p->>'collection_mode','direct');
  it jsonb; oc jsonb; q numeric; v numeric; _avg numeric; _cost numeric; _qty numeric; _price numeric;
  _kept jsonb := '{}'::jsonb; _old_costs jsonb := '{}'::jsonb; s record; _cod numeric; _settled numeric := 0; _receipts numeric := 0; _csettle text; _cwallet uuid; _cdate date; _kept_cod numeric; _ocid uuid; _paywallet uuid; _payamt numeric;
begin
  perform public.require_member();
  if _status not in ('Draft','Confirmed','Delivered') then raise exception 'Use Returned or Cancel order for those; status must be Draft, Confirmed or Delivered'; end if;
  if _mode not in ('direct','courier') then raise exception 'Invalid collection mode'; end if;
  if jsonb_array_length(coalesce(_p->'items','[]'::jsonb)) = 0 and _status <> 'Draft' then raise exception 'Add at least one product before confirming the order'; end if;

  -- how the courier cost is settled. Left out by an older screen: keep what the order already says.
  _csettle := nullif(_p->>'courier_settle',''); _cwallet := nullif(_p->>'courier_wallet_id','')::uuid; _cdate := nullif(_p->>'courier_paid_on','')::date;
  if _id is not null and not _p ? 'courier_settle' then
    select courier_settle, courier_wallet_id, courier_paid_on into _csettle, _cwallet, _cdate from public.orders where id = _id;
  end if;
  if coalesce((_p->>'courier_cost')::numeric,0) = 0 then _csettle := null; end if;
  if _csettle is distinct from 'wallet' then _cwallet := null; _cdate := null; end if;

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
    select coalesce(jsonb_object_agg(id, to_jsonb(x)), '{}'::jsonb) into _old_costs from public.order_other_costs x where order_id = _id;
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
      printing_cost, heat_press_amount, commission_person_id, commission_pct, collection_mode, courier_settle, courier_wallet_id, courier_paid_on, note)
    values (_id, public.next_txn_id('ORD'), coalesce((_p->>'order_date')::date, current_date), _cust, _cname, _phone, nullif(_p->>'address',''), _status,
      coalesce((_p->>'delivery_charge')::numeric,0), coalesce((_p->>'courier_cost')::numeric,0), coalesce((_p->>'design_cost')::numeric,0),
      coalesce((_p->>'printing_cost')::numeric,0), coalesce((_p->>'heat_press_amount')::numeric,0), _person, _pct, _mode, _csettle, _cwallet, _cdate, nullif(_p->>'note',''));
  else
    update public.orders set order_date = coalesce((_p->>'order_date')::date, order_date), customer_id = _cust, customer_name = _cname, phone = _phone,
      address = nullif(_p->>'address',''), status = _status, delivery_charge = coalesce((_p->>'delivery_charge')::numeric,0),
      courier_cost = coalesce((_p->>'courier_cost')::numeric,0), design_cost = coalesce((_p->>'design_cost')::numeric,0),
      printing_cost = coalesce((_p->>'printing_cost')::numeric,0), heat_press_amount = coalesce((_p->>'heat_press_amount')::numeric,0),
      commission_person_id = _person, commission_pct = _pct, collection_mode = _mode, courier_settle = _csettle, courier_wallet_id = _cwallet, courier_paid_on = _cdate, note = nullif(_p->>'note','') where id = _id;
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
    _ocid := nullif(oc->>'id','')::uuid;
    if _ocid is null or not (_old_costs ? _ocid::text) then _ocid := gen_random_uuid(); end if;
    if coalesce((oc->>'amount')::numeric,0) > 0 then
      insert into public.order_other_costs (id, order_id, label, amount, settle, wallet_id, paid_on) values (_ocid, _id, coalesce(nullif(trim(oc->>'label'),''),'Other cost'), (oc->>'amount')::numeric,
        case when oc ? 'settle' then nullif(oc->>'settle','') else _old_costs #>> array[_ocid::text,'settle'] end,
        case when oc ? 'settle' then case when oc->>'settle' = 'wallet' then nullif(oc->>'wallet_id','')::uuid end else (_old_costs #>> array[_ocid::text,'wallet_id'])::uuid end,
        case when oc ? 'settle' then case when oc->>'settle' = 'wallet' then nullif(oc->>'paid_on','')::date end else (_old_costs #>> array[_ocid::text,'paid_on'])::date end);
    end if;
  end loop;

  -- COD held by the courier
  select * into s from public.order_summary where id = _id;
  _receipts := s.receipts - s.advance_refunds; _settled := s.settlements;
  if _status = 'Delivered' and _mode = 'courier' then
    _cod := coalesce((_p->>'cod_courier_amount')::numeric, case when old_found and old_status = 'Delivered' and old_mode = 'courier' then old_cod end, s.total_cod - _receipts);
  else _cod := 0; end if;
  _kept_cod := case when _mode = 'courier' and _status = 'Delivered' then s.costs_from_cod else 0 end;
  if s.costs_from_cod > 0 and _mode <> 'courier' then raise exception 'The courier can keep a cost only when the courier collects the COD'; end if;
  if _kept_cod > _cod then raise exception 'The costs kept by the courier (%) are more than the COD it collects (%)', _kept_cod, _cod; end if;
  if _cod - _kept_cod < _settled then raise exception 'Void the COD settlements first: courier already paid % of this order', _settled; end if;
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
  -- last, so money taken with this order can pay its costs
  perform public.sync_order_costs(_id);
  return _id;
end $$;

create or replace function public.record_order_payment(_order uuid, _kind text, _wallet uuid, _amount numeric, _date date, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s record; _id uuid := gen_random_uuid(); _wk text;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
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
    if s.closed_from is not null then
      if _amount > s.refund_due then raise exception 'Refund (%) is more than the amount still to refund (%)', _amount, s.refund_due; end if;
    elsif _amount > s.customer_paid then raise exception 'Refund (%) is more than the money received for this order (%)', _amount, s.customer_paid; end if;
    _wk := 'refund';
  else raise exception 'Unknown payment type'; end if;
  insert into public.order_payments (id, txn_no, order_id, kind, wallet_id, amount, pay_date, note, refund_type)
  values (_id, public.next_txn_id('OPY'), _order, _kind, _wallet, _amount, coalesce(_date,current_date), _note,
    case when _kind <> 'refund' then null when s.closed_from is not null then 'return' when s.status = 'Delivered' then 'price' when s.status in ('Draft','Confirmed') then 'advance' end);
  perform public.wt_post(_wallet, case when _kind = 'refund' then 'out' else 'in' end, _amount, _wk, _date, coalesce(_note, s.order_no), 'order_payment', _id);
  if _kind = 'refund' then perform public.refresh_commission(_order); end if;
  return _id;
end $$;

create or replace function public.void_order_payment(_id uuid, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  perform public.require_admin();
  if not exists (select 1 from public.order_payments where id = _id and voided_at is null) then raise exception 'Payment not found or already void'; end if;
  perform public.wt_reverse_ref('order_payment', _id, _reason);
  update public.order_payments set voided_at = now() where id = _id;
  select * into s from public.order_summary where id = (select order_id from public.order_payments where id = _id);
  if s.closed_from is not null and s.refund_agreed > s.customer_paid + s.return_refunds then
    raise exception 'Lower the refundable amount of % first: it would be more than the money received', s.order_no; end if;
  perform public.refresh_commission((select order_id from public.order_payments where id = _id));
end $$;

-- ---------- returns and cancellations ----------
-- _back: [{"id": order line, "qty": pieces that can be sold again}]. Empty = all goods (_restock true) or none.
-- _refundable: what the customer gets back, typed by the administrator. Needed whenever the customer paid something.
create or replace function public.close_order(_order uuid, _status text, _restock boolean, _reason text, _refundable numeric, _back jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare o record; l record; b numeric; _all boolean := true; _any boolean := false; _note text;
begin
  perform public.require_member();
  perform 1 from public.orders where id = _order for update;
  select * into o from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if o.status in ('Cancelled','Returned') then raise exception 'Order is already %', lower(o.status); end if;
  if _status = 'Returned' and not o.is_sale then raise exception 'Only a confirmed or delivered order can be returned'; end if;
  if _status = 'Cancelled' and o.settlements > 0 then raise exception 'Void the COD settlements of this order first'; end if;
  _note := coalesce(_reason, 'Order ' || lower(_status) || ', goods back in stock');
  if _back is not null and exists (select 1 from jsonb_array_elements(_back) x where not exists (select 1 from public.order_items i where i.id = (x->>'id')::uuid and i.order_id = _order)) then
    raise exception 'A returned item does not belong to this order'; end if;
  if o.is_sale then
    for l in select * from public.order_items where order_id = _order loop
      b := case when _back is null then case when _restock then l.qty else 0 end
        else coalesce((select sum((x->>'qty')::numeric) from jsonb_array_elements(_back) x where (x->>'id')::uuid = l.id), 0) end;
      if b < 0 or b > l.qty then raise exception 'Goods back must be between 0 and % for "%"', l.qty, (select name from public.stock_items where id = l.item_id); end if;
      if b < l.qty then _all := false; end if;
      if b > 0 then _any := true; end if;
      update public.order_items set returned_qty = b where id = l.id;
    end loop;
    if _all then perform public.sm_reverse_ref('order', _order, _note);
    else
      for l in select * from public.order_items where order_id = _order and returned_qty > 0 loop
        perform public.sm_post(l.item_id, 'return', l.returned_qty, round(l.returned_qty * l.unit_cost, 4), current_date, 'order', _order, _note);
      end loop;
    end if;
  end if;
  update public.commission_entries set voided_at = now() where order_id = _order and voided_at is null;
  -- the courier sent no money, so it kept nothing: a cost it was going to keep is still owed to it
  if o.customer_paid = o.received_total then
    update public.orders set courier_settle = 'unpaid' where id = _order and courier_settle = 'cod';
    update public.order_other_costs set settle = 'unpaid' where order_id = _order and settle = 'cod';
  end if;
  if o.customer_paid > 0 then
    perform public.require_admin();
    if _refundable is null then raise exception 'Type the refundable amount: the customer paid %', o.customer_paid; end if;
  end if;
  if coalesce(_refundable,0) < 0 or coalesce(_refundable,0) > greatest(o.customer_paid,0) then raise exception 'The refundable amount must be between 0 and the money received (%)', greatest(o.customer_paid,0); end if;
  -- the courier no longer holds anything for this order; what it already settled stays recorded
  update public.orders set status = _status, closed_from = o.status, restocked = case when o.is_sale then _any else _restock end, cancel_reason = _reason,
    refund_agreed = coalesce(_refundable,0), cod_courier_amount = o.settlements where id = _order;
end $$;
revoke execute on function public.close_order(uuid,text,boolean,text,numeric,jsonb) from public, anon, authenticated;
drop function if exists public.return_order(uuid,boolean,text);
drop function if exists public.cancel_order(uuid,boolean,text);
create or replace function public.return_order(_order uuid, _restock boolean, _reason text default null, _refundable numeric default null, _back jsonb default null) returns void
language sql security definer set search_path = public as $$ select public.close_order(_order, 'Returned', _restock, _reason, _refundable, _back) $$;
create or replace function public.cancel_order(_order uuid, _restock boolean, _reason text default null, _refundable numeric default null, _back jsonb default null) returns void
language sql security definer set search_path = public as $$ select public.close_order(_order, 'Cancelled', _restock, _reason, _refundable, _back) $$;

-- Corrects the refundable amount later. The old and new amounts and the reason stay in the activity log.
alter table public.orders add column if not exists refund_reason text;
create or replace function public.set_refundable(_order uuid, _amount numeric, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  perform public.require_admin();
  if length(trim(coalesce(_reason,''))) < 3 then raise exception 'A reason is required'; end if;
  perform 1 from public.orders where id = _order for update;
  select * into s from public.order_summary where id = _order;
  if not found then raise exception 'Order not found'; end if;
  if s.closed_from is null then raise exception 'The refundable amount is set when an order is returned or cancelled'; end if;
  if _amount is null or _amount < s.return_refunds or _amount > s.customer_paid + s.return_refunds then
    raise exception 'The refundable amount must be between % (already refunded) and % (money received)', s.return_refunds, s.customer_paid + s.return_refunds; end if;
  update public.orders set refund_agreed = _amount, refund_reason = trim(_reason) where id = _order;
end $$;

create or replace function public.delete_order(_id uuid, _restock boolean default true, _reason text default null) returns void
language plpgsql security definer set search_path = public as $$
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
  elsif _restock and o.closed_from in ('Confirmed','Delivered') then
    -- the loss leaves profit together with the order, so the goods it wrote off come back too
    for p in select * from public.order_items where order_id = _id and returned_qty < qty loop
      perform public.sm_post(p.item_id, 'return', p.qty - p.returned_qty, round((p.qty - p.returned_qty) * p.unit_cost, 4), current_date, 'order', _id, why || ': goods returned to stock');
    end loop;
  end if;
  update public.orders set voided_at = now(), cod_courier_amount = 0 where id = _id;
  perform public.sync_order_costs(_id);
end $$;

-- the Delete button of the wallet history knows the new kind of payment
do $$
declare d text := pg_get_functiondef('public.delete_wallet_txn(uuid,text)'::regprocedure);
begin
  if d not like '%void_order_cost_payment%' then
    execute replace(d, 'when ''expense'' then', 'when ''order_cost'' then perform public.void_order_cost_payment(t.ref_id, why);' || chr(10) || '    when ''expense'' then');
  end if;
  -- orders imported from Excel are history: their courier cost is already in the opening balances
  d := pg_get_functiondef('public.import_opening(jsonb,text,boolean)'::regprocedure);
  if d not like '%courier_settle%' then execute replace(d, '''courier_cost'', coalesce(', '''courier_settle'', ''elsewhere'', ''courier_cost'', coalesce('); end if;
end $$;

create or replace function public.business_valuation() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare cash numeric; pv numeric; av numeric; dv numeric; fa numeric; rec numeric; cod numeric; pay_o numeric; pay_l numeric; comm numeric;
        ta numeric; tl numeric; res numeric; due numeric; adv numeric; oc numeric;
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
  select coalesce(sum(reserved_cost),0), coalesce(sum(refund_due),0), coalesce(sum(advance_held),0), coalesce(sum(cost_due),0) into res, due, adv, oc from public.order_summary;
  ta := cash + pv + av + dv + res + fa + rec + cod; tl := pay_o + pay_l + comm + due + adv + oc;
  return jsonb_build_object('settled_cash',cash,'product_inventory',pv,'accessory_inventory',av,'dtf_inventory',dv,'reserved_goods',res,'refunds_due',due,'customer_advances',adv,'order_costs_due',oc,'fixed_assets',fa,
    'receivables',rec,'cod_held',cod,'total_assets',ta,'supplier_and_other_payables',pay_o,'loans_to_repay',pay_l,'unpaid_commission',comm,
    'total_liabilities',tl,'net_business_value',ta - tl,
    'note','Estimate based on recorded assets and liabilities, not a market price. COD held by couriers is counted once, as its own asset line, and is not in receivables.');
end $$;

create or replace function public.dashboard_summary(_year int default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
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
      'settled_cash', v->'settled_cash', 'receivables', v->'receivables', 'cod_held', v->'cod_held', 'payables', (v->>'supplier_and_other_payables')::numeric + (v->>'loans_to_repay')::numeric + (v->>'refunds_due')::numeric + (v->>'order_costs_due')::numeric,
      'expenses_this_year', (select coalesce(sum(amount),0) from public.expenses where voided_at is null and extract(year from expense_date) = y),
      'gross_profit_this_year', (select coalesce(sum(gross_profit),0) from public.order_summary where in_profit and extract(year from order_date) = y),
      'net_profit_this_year', (select coalesce(sum(net_profit),0) from public.order_summary where in_profit and extract(year from order_date) = y),
      'net_profit_all_time', (select coalesce(sum(net_profit),0) from public.order_summary where in_profit)),
    'assets_liabilities', jsonb_build_object('total_assets', v->'total_assets', 'fixed_assets', v->'fixed_assets', 'total_liabilities', v->'total_liabilities', 'business_valuation', v->'net_business_value'),
    'inventory', (select jsonb_object_agg(module, jsonb_build_object('value', val, 'qty', qty)) from
       (select module, sum(stock_value) as val, sum(qty_on_hand) as qty from public.stock_item_summary group by module) m),
    'commission', jsonb_build_object('earned', (select coalesce(sum(earned),0) from public.commission_summary), 'paid', (select coalesce(sum(paid),0) from public.commission_summary),
      'outstanding', (select coalesce(sum(remaining),0) from public.commission_summary)),
    'heat_press', jsonb_build_object('total', (select coalesce(sum(heat_press_amount),0) from public.orders where voided_at is null and status in ('Confirmed','Delivered')),
      'orders', (select count(*) from public.orders where voided_at is null and status in ('Confirmed','Delivered') and heat_press_amount > 0)),
    'valuation', v) into r;
  return r;
end $$;

-- ---------- ownership: always the percentage typed by the administrator ----------
create or replace view public.shareholder_summary with (security_invoker = true) as
with c as (select s.*, coalesce((select sum(amount) from public.investments i where i.shareholder_id = s.id and i.voided_at is null),0) as capital
           from public.shareholders s where s.is_active),
     t as (select sum(capital) as cap, sum(shares) as sh from c)
select c.id, c.name, c.shares, c.ownership_pct as recorded_pct, c.capital,
  case when t.cap > 0 then round(c.capital / t.cap * 100, 4) else 0 end as capital_ratio_pct,
  case when t.sh > 0 and c.shares is not null then round(c.shares / t.sh * 100, 4) end as share_pct,
  c.ownership_pct as ownership_pct
from c cross join t;

-- ---------- speed ----------
-- With 3,000 orders the dashboard read every order line once per order. These let it go straight to an order's own rows.
create index if not exists order_items_order_idx on public.order_items (order_id);
create index if not exists order_other_costs_order_idx on public.order_other_costs (order_id);

-- ---------- one payment at a time ----------
-- Found by the simultaneous-save test: two people pressing Pay at the same instant could both pay the same supplier due,
-- commission or receivable. Each of these now takes the record first, so the second one sees what the first one paid.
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
  perform 1 from public.payables where id = _payable for update;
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
  perform 1 from public.commission_people where id = _person for update;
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
  perform 1 from public.opening_receivables where id = _ref for update;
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
  perform 1 from public.payables where id = _id for update;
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
  perform 1 from public.opening_receivables where id = _id for update;
  if not exists (select 1 from public.opening_receivables where id = _id and voided_at is null) then raise exception 'Receivable not found or already deleted'; end if;
  for p in select * from public.receivable_payments where opening_receivable_id = _id and voided_at is null loop
    perform public.wt_reverse_ref('receivable_payment', p.id, why);
    update public.receivable_payments set voided_at = now() where id = p.id;
  end loop;
  perform public.wt_reverse_ref('receivable', _id, why);  -- money given out returns to its wallet
  update public.opening_receivables set voided_at = now() where id = _id;
end $function$
;

-- ---------- privileges ----------
do $$
declare f text;
begin
  foreach f in array array['return_order(uuid,boolean,text,numeric,jsonb)','cancel_order(uuid,boolean,text,numeric,jsonb)','set_refundable(uuid,numeric,text)',
    'pay_order_cost(uuid,uuid,uuid,date)','void_order_cost_payment(uuid,text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- Dates: the database runs in UTC, so give every function of this app the Dhaka clock.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter function %s set timezone = %L', f.sig, 'Asia/Dhaka');
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
