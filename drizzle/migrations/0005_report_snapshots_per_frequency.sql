ALTER TABLE public.report_snapshots
  ADD COLUMN frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly','yearly'));
ALTER TABLE public.report_snapshots DROP CONSTRAINT report_snapshots_period_start_key;
ALTER TABLE public.report_snapshots ADD CONSTRAINT report_snapshots_period_frequency_key UNIQUE (period_start, frequency);

CREATE OR REPLACE FUNCTION public.run_monthly_automation()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cfg public.business_settings%rowtype;
  period_begin date;
  period_end date;
begin
  select * into cfg from public.business_settings where id = 1;
  if not found or cfg.report_frequency = 'off' or extract(day from current_date) <> cfg.report_day then
    return;
  end if;

  if cfg.report_frequency = 'monthly' then
    period_begin := date_trunc('month', current_date - interval '1 month')::date;
    period_end := date_trunc('month', current_date)::date;
  else
    if extract(month from current_date) <> 1 then
      return;
    end if;
    period_begin := date_trunc('year', current_date - interval '1 year')::date;
    period_end := date_trunc('year', current_date)::date;
  end if;

  insert into public.report_snapshots (period_start, frequency, data)
  values (
    period_begin,
    cfg.report_frequency,
    jsonb_build_object(
      'frequency', cfg.report_frequency,
      'period_start', period_begin,
      'period_end', period_end,
      'sales', coalesce((
        select sum(o.qty * o.unit_price) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ), 0),
      'order_profit', coalesce((
        select sum(
          o.qty * o.unit_price + o.delivery_charge
          - o.qty * coalesce(
              (select sum(ip.amount) / nullif(sum(ip.pieces), 0) from public.inventory_purchases ip where ip.product_name = o.product_name),
              (select p.old_cost from public.products p where p.name = o.product_name),
              0
            )
          - o.courier_cost - o.design_cost - o.packaging_cost - o.boosting_cost - o.other_cost
        ) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ), 0),
      'expenses', coalesce((
        select sum(e.amount) from public.expenses e
        where e.expense_date >= period_begin and e.expense_date < period_end
      ), 0),
      'orders_delivered', (
        select count(*) from public.orders o
        where o.status = 'Delivered' and o.order_date >= period_begin and o.order_date < period_end
      ),
      'categories', coalesce((
        select jsonb_object_agg(category, amount) from (
          select e.category, sum(e.amount)::numeric as amount from public.expenses e
          where e.expense_date >= period_begin and e.expense_date < period_end
          group by e.category order by e.category
        ) category_totals
      ), '{}'::jsonb)
    )
  )
  on conflict (period_start, frequency) do update set data = excluded.data, created_at = now();
end
$function$;