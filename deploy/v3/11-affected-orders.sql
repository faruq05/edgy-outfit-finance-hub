-- Edgy Outfit V3: REPORT ONLY. Reads data and changes nothing. Run in the SQL editor, then "Download CSV".
-- 1. Cost changed: orders whose saved unit cost differs from the cost when their stock first left (the re-save bug).
--    A product removed from an order and added again later can also appear, so check each row.
-- 2. Refund after delivery: recorded before part 11, so it still does not lower sales or profit.
-- 3. Refund owed: money held for returned or cancelled orders.
-- 4. Negative wallet.
with first_time as (
  select ref_id as order_id, item_id, min(created_at) as at from public.stock_moves
  where ref_type = 'order' and move_type = 'sale' group by 1, 2),
original as (
  select m.ref_id as order_id, m.item_id, sum(m.value) / nullif(sum(m.qty),0) as unit_cost
  from public.stock_moves m join first_time f on f.order_id = m.ref_id and f.item_id = m.item_id and f.at = m.created_at
  where m.ref_type = 'order' and m.move_type = 'sale' group by 1, 2),
now_cost as (
  select order_id, item_id, sum(qty) as qty, sum(qty * unit_cost) / sum(qty) as unit_cost from public.order_items group by 1, 2),
changed as (
  select n.order_id, n.item_id, n.qty, o.unit_cost as was, n.unit_cost as is_now, round((n.unit_cost - o.unit_cost) * n.qty, 2) as diff
  from now_cost n join original o on o.order_id = n.order_id and o.item_id = n.item_id
  where abs((n.unit_cost - o.unit_cost) * n.qty) >= 0.01),
per_order as (select order_id, sum(diff) as diff from changed group by 1)
select '1. Cost changed' as check_name, s.order_no as reference, s.order_date as date, s.customer_name as customer, s.status, i.name as item, c.qty,
  round(c.was, 2) as original_unit_cost, round(c.is_now, 2) as saved_unit_cost, c.diff as profit_too_low_by,
  s.commission_earned as commission_recorded,
  case when s.is_sale then round(greatest(s.gross_profit + p.diff, 0) * coalesce(s.commission_pct, 0) / 100, 2) else 0 end as commission_at_original_cost
from changed c join per_order p on p.order_id = c.order_id join public.order_summary s on s.id = c.order_id join public.stock_items i on i.id = c.item_id
union all
select '2. Refund after delivery', s.order_no, x.pay_date, s.customer_name, s.status, null, null, null, null, x.amount, null, null
from public.order_payments x join public.order_summary s on s.id = x.order_id
where x.kind = 'refund' and x.voided_at is null and s.status = 'Delivered' and to_jsonb(x)->>'refund_type' is null
union all
select '3. Refund owed', s.order_no, s.order_date, s.customer_name, s.status, null, null, null, null, s.received_total, null, null
from public.order_summary s where s.status in ('Returned','Cancelled') and s.received_total > 0
union all
select '4. Negative wallet', w.name, null, null, null, null, null, null, null, w.balance, null, null
from public.wallet_balances w where w.balance < 0
order by 1, 3, 2;
