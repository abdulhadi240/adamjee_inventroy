-- The financial report now follows payment dates, like the "Today" tile and
-- the dashboard chart: a sale is counted on the days its money came in, not
-- all at once on the day it was made.
--
-- Each payment earns a share of its sale: payment / amount due in money. That
-- share of every line's revenue, cost and profit is counted on the payment's
-- day. A sale paid in full therefore adds up to exactly its item totals, and
-- an unpaid balance is simply not counted yet.
--
-- A replacement received from the customer is part of the sale's value, so it
-- is earned in the same proportion as the money. A sale covered entirely by a
-- replacement (nothing due in money) counts on the day of the sale.
CREATE OR REPLACE FUNCTION public.get_financial_report_data(p_user_id uuid, p_start_date timestamp with time zone, p_end_date timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with bounds as (
    -- The form sends whole days as UTC timestamps
    select (p_start_date at time zone 'UTC')::date as first_day,
           (p_end_date at time zone 'UTC')::date as last_day
  ),
  sale_base as (
    select s.id,
           greatest(coalesce(s.total_amount, 0) - coalesce(s.trade_in_total, 0), 0) as due,
           (s.sale_date at time zone 'UTC')::date as sale_day
    from public.sales s
    where s.user_id = p_user_id and p_user_id = (select auth.uid())
  ),
  shares as (
    select sb.id as sale_id, p.paid_on as day, p.amount / sb.due as share
    from sale_base sb
    join public.sale_payments p on p.sales_id = sb.id
    where sb.due > 0
    union all
    select sb.id, sb.sale_day, 1::numeric
    from sale_base sb
    where sb.due = 0
  ),
  items as (
    select r.sale_id, r.day,
           i.quantity * i.price_at_sale * r.share as revenue,
           i.quantity * coalesce(i.cost_at_sale, 0) * r.share as cost,
           coalesce(nullif(p.product_category, ''),
                    case when i.product_id is null then 'Third party' else 'Uncategorized' end) as category
    from shares r
    cross join bounds b
    join public.sales_items i on i.sales_id = r.sale_id
    left join public.products p on p.id = i.product_id
    where r.day between b.first_day and b.last_day
  ),
  totals as (
    select coalesce(sum(revenue), 0) as revenue,
           coalesce(sum(cost), 0) as cost,
           count(distinct sale_id) as tx
    from items
  )
  select jsonb_build_object(
    'summary', (select jsonb_build_object(
        'totalRevenue', round(revenue, 2),
        'totalCost', round(cost, 2),
        'grossProfit', round(revenue - cost, 2),
        'marginPercent', case when revenue > 0 then round((revenue - cost) / revenue * 100, 2) else 0 end,
        'totalTransactions', tx) from totals),
    'chartData', coalesce((select jsonb_agg(d order by d ->> 'date') from (
        select jsonb_build_object(
          'date', to_char(day, 'YYYY-MM-DD'),
          'revenue', round(sum(revenue), 2),
          'profit', round(sum(revenue - cost), 2)) as d
        from items group by day) x), '[]'::jsonb),
    'categoryPerformance', coalesce((select jsonb_agg(c order by (c ->> 'sales')::numeric desc) from (
        select jsonb_build_object(
          'category', category,
          'sales', round(sum(revenue), 2),
          'profit', round(sum(revenue - cost), 2)) as c
        from items group by category) y), '[]'::jsonb)
  );
$function$;
