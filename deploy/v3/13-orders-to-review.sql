-- Edgy Outfit V3: REPORT ONLY. Reads data and changes nothing. Run AFTER 13-order-costs-returns.sql, then "Download CSV".
-- Older orders keep their results. These are the ones an administrator may want to open and complete by hand:
-- 1. Cost payment not stated: the order has a courier or other cost, but never said who paid it.
-- 2. Closed under the older rule: returned or cancelled before part 13, so its loss or kept money is not in profit.
-- 3. Refund still owed on such an order (everything received counts as owed back).
select '1. Cost payment not stated' as check_name, order_no, order_date, customer_name, status, costs_not_stated as amount,
  'Edit the order and choose how each cost was paid' as what_you_can_do
from public.order_summary where status in ('Draft','Confirmed','Delivered') and costs_not_stated > 0
union all
select '2. Closed under the older rule', order_no, order_date, customer_name, status, case when restocked is false then not_back_cost else 0 end,
  case when restocked is false then 'Goods were lost: this amount is not in profit' else 'Nothing to do unless money was kept' end
from public.order_summary where status in ('Returned','Cancelled') and closed_from is null
union all
select '3. Refund still owed (older rule)', order_no, order_date, customer_name, status, refund_due, 'Record the refund when it is paid'
from public.order_summary where closed_from is null and status in ('Returned','Cancelled') and refund_due > 0
order by 1, 3, 2;
