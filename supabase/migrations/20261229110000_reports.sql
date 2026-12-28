-- Every amount below is in cents and leaves VAT out, unless it says "charged".
create index sales_confirmed_idx on public.sales (confirmed_at) where confirmed_at is not null;
create index sale_returns_date_idx on public.sale_returns (created_at);

create function private.without_vat(p_cents numeric, p_vat_bp integer) returns numeric
language sql immutable parallel safe set search_path = '' as $$
  select p_cents * 10000 / (10000 + p_vat_bp)
$$;

-- The cost each sold line is reported with. A line sold without a cost takes the current one,
-- so entering a missing cost repairs past sales.
create view private.report_costs as
select
  i.id as sale_item_id,
  coalesce(nullif(k.unit_cost_cents, 0), c.cost_cents, 0) as unit_cost_cents,
  coalesce(k.vat_bp, private.vat_bp()) as vat_bp,
  coalesce(k.is_estimated or k.unit_cost_cents = 0, true) as is_estimated
from public.sale_items i
left join public.sale_item_costs k on k.sale_item_id = i.id
left join public.variant_costs c on c.variant_id = i.variant_id;

-- One row per line sold or returned; what comes back is negative and counts on its own date.
create function private.report_lines(p_starts_at timestamptz, p_ends_at timestamptz)
returns table (
  variant_id uuid, happened_at timestamptz, is_return boolean, units integer,
  charged numeric, sales numeric, cost numeric, has_cost boolean, is_estimated boolean
) language sql stable set search_path = '' as $$
  with moves as (
    select i.id as sale_item_id, s.confirmed_at as happened_at, false as is_return,
      i.quantity as units, i.net_cents as charged
    from public.sales s
    join public.sale_items i on i.sale_id = s.id
    -- Null while the sale is a draft or was cancelled.
    where s.confirmed_at >= p_starts_at and s.confirmed_at < p_ends_at
    union all
    select b.sale_item_id, r.created_at, true, -b.quantity, -b.refund_cents
    from public.sale_returns r
    join public.sale_return_items b on b.return_id = r.id
    where r.created_at >= p_starts_at and r.created_at < p_ends_at
  )
  select i.variant_id, m.happened_at, m.is_return, m.units, m.charged,
    private.without_vat(m.charged, c.vat_bp),
    private.without_vat(m.units::numeric * c.unit_cost_cents, c.vat_bp),
    c.unit_cost_cents > 0,
    c.is_estimated
  from moves m
  join public.sale_items i on i.id = m.sale_item_id
  join private.report_costs c on c.sale_item_id = m.sale_item_id
$$;

-- Both days included, in the time zone of the store.
create function private.report_period(
  p_from date, p_to date, p_time_zone text, out starts_at timestamptz, out ends_at timestamptz
) language plpgsql stable set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_time_zone is null or p_to < p_from or p_to - p_from > 1100 then
    raise exception 'invalid_period';
  end if;
  starts_at := p_from::timestamp at time zone p_time_zone;
  ends_at := (p_to + 1)::timestamp at time zone p_time_zone;
end $$;

create function private.report_summary(p_from date, p_to date, p_time_zone text) returns jsonb
language sql stable set search_path = '' as $$
  with period as (select * from private.report_period(p_from, p_to, p_time_zone)),
  totals as (
    select
      coalesce(round(sum(l.sales)), 0) as sales_cents,
      coalesce(round(sum(l.cost)), 0) as cost_cents,
      coalesce(sum(l.charged), 0) as charged_cents,
      coalesce(sum(l.units), 0) as units,
      coalesce(round(sum(l.sales) filter (where l.has_cost and l.is_estimated)), 0) as estimated_sales_cents,
      coalesce(round(sum(l.sales) filter (where not l.has_cost)), 0) as uncosted_sales_cents
    from period p, private.report_lines(p.starts_at, p.ends_at) l
  ),
  -- What a customer takes on average: before returns, without voided sales.
  tickets as (
    select count(distinct s.id) as sales_count,
      coalesce(round(sum(private.without_vat(i.net_cents, c.vat_bp)) / nullif(count(distinct s.id), 0)), 0) as ticket_cents
    from period p
    join public.sales s on s.status = 'confirmed' and s.confirmed_at >= p.starts_at and s.confirmed_at < p.ends_at
    join public.sale_items i on i.sale_id = s.id
    join private.report_costs c on c.sale_item_id = i.id
  )
  select to_jsonb(totals) || to_jsonb(tickets) from totals, tickets
$$;

-- By day, or by month when the period is long.
create function public.report_overview(p_from date, p_to date, p_time_zone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_period record;
  v_days integer;
  v_unit text;
  v_series jsonb;
begin
  perform private.require_admin();
  select * into v_period from private.report_period(p_from, p_to, p_time_zone);
  v_days := p_to - p_from + 1;
  v_unit := case when v_days > 62 then 'month' else 'day' end;

  select jsonb_agg(jsonb_build_object(
    'date', b.bucket::date,
    'sales_cents', coalesce(l.sales_cents, 0),
    'cost_cents', coalesce(l.cost_cents, 0)) order by b.bucket)
  into v_series
  from generate_series(date_trunc(v_unit, p_from::timestamp), p_to::timestamp, ('1 ' || v_unit)::interval) as b (bucket)
  left join (
    select date_trunc(v_unit, happened_at at time zone p_time_zone) as bucket,
      round(sum(sales)) as sales_cents, round(sum(cost)) as cost_cents
    from private.report_lines(v_period.starts_at, v_period.ends_at)
    group by 1
  ) l on l.bucket = b.bucket;

  return jsonb_build_object(
    'unit', v_unit,
    'current', private.report_summary(p_from, p_to, p_time_zone),
    'previous', private.report_summary(p_from - v_days, p_from - 1, p_time_zone),
    'series', v_series);
end $$;

-- As they stand today: after their returns, without the voided ones.
create function public.report_latest_sales() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.confirmed_at desc, x.number desc), '[]')
    from (
      select s.id, s.number, s.confirmed_at, s.customer_name,
        s.total_cents - s.refunded_cents as charged_cents,
        t.sales_cents, t.cost_cents, t.has_cost, t.is_estimated
      from (
        select * from public.sales where status = 'confirmed'
        order by confirmed_at desc, number desc limit 5
      ) s
      cross join lateral (
        select
          round(sum(private.without_vat(i.net_cents - i.refunded_cents, c.vat_bp))) as sales_cents,
          round(sum(private.without_vat((i.quantity - i.returned_quantity)::numeric * c.unit_cost_cents, c.vat_bp))) as cost_cents,
          -- Only what the customer kept matters.
          coalesce(bool_and(c.unit_cost_cents > 0) filter (where i.returned_quantity < i.quantity), true) as has_cost,
          coalesce(bool_or(c.unit_cost_cents > 0 and c.is_estimated)
            filter (where i.returned_quantity < i.quantity), false) as is_estimated
        from public.sale_items i
        join private.report_costs c on c.sale_item_id = i.id
        where i.sale_id = s.id
      ) t
    ) x
  );
end $$;

-- Lines without a cost are left out: they would all look like a margin of 100%.
create function public.report_products(p_from date, p_to date, p_time_zone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  perform private.require_admin();
  with variants as (
    select v.product_id, v.name, v.sku, sum(l.units) as units, sum(l.sales) as sales, sum(l.cost) as cost
    from private.report_period(p_from, p_to, p_time_zone) p,
      private.report_lines(p.starts_at, p.ends_at) l
      join public.product_variants v on v.id = l.variant_id
    where l.has_cost
    group by v.id
  ),
  products as (
    select p.id, p.name, sum(v.units) as units, sum(v.sales) as sales, sum(v.cost) as cost,
      jsonb_agg(jsonb_build_object('name', v.name, 'sku', v.sku, 'units', v.units,
        'sales_cents', round(v.sales), 'cost_cents', round(v.cost)) order by v.sales - v.cost desc, v.sku) as variants
    from variants v
    join public.products p on p.id = v.product_id
    group by p.id
    -- Checked on the whole product: a variant that only came back still subtracts from it.
    having sum(v.units) > 0
  ),
  ranked as (
    select sales - cost as profit,
      row_number() over (order by sales - cost desc, id) as best,
      -- Given away for free is the worst margin there is.
      row_number() over (order by (sales - cost) / nullif(sales, 0) nulls first, sales - cost, id) as worst,
      jsonb_build_object('id', id, 'name', name, 'units', units, 'sales_cents', round(sales),
        'cost_cents', round(cost), 'variants', variants) as product
    from products
  )
  select jsonb_build_object(
    'best', coalesce(jsonb_agg(product order by best) filter (where best <= 5 and profit > 0), '[]'),
    'worst', coalesce(jsonb_agg(product order by worst) filter (where worst <= 5), '[]'))
  into v_result from ranked;
  return v_result;
end $$;

-- Discounts and sales below cost look at the sales of the period, voided ones aside;
-- refunds at the returns and voids made in it.
create function public.report_leaks(p_from date, p_to date, p_time_zone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_period record;
  v_result jsonb;
begin
  perform private.require_admin();
  select * into v_period from private.report_period(p_from, p_to, p_time_zone);

  with lines as (
    select s.id as sale_id, s.number, i.product_name, i.variant_name, c.is_estimated,
      c.unit_cost_cents > 0 as has_cost,
      private.without_vat(i.unit_price_cents::numeric * i.quantity, c.vat_bp) as list,
      private.without_vat(i.unit_price_cents::numeric * i.quantity - i.net_cents, c.vat_bp) as discount,
      i.quantity - i.returned_quantity as units,
      private.without_vat(i.net_cents - i.refunded_cents, c.vat_bp) as sales,
      private.without_vat((i.quantity - i.returned_quantity)::numeric * c.unit_cost_cents, c.vat_bp) as cost
    from public.sales s
    join public.sale_items i on i.sale_id = s.id
    join private.report_costs c on c.sale_item_id = i.id
    where s.status = 'confirmed' and s.confirmed_at >= v_period.starts_at and s.confirmed_at < v_period.ends_at
  ),
  below as (
    select *, row_number() over (order by cost - sales desc, sale_id, product_name, variant_name) as position
    from lines where has_cost and units > 0 and round(sales) < round(cost)
  )
  select (
    select jsonb_build_object(
      'list_cents', coalesce(round(sum(list)), 0),
      'discount_cents', coalesce(round(sum(discount)), 0),
      'discounted_sales', count(distinct sale_id) filter (where discount > 0))
    from lines
  ) || (
    select jsonb_build_object(
      'refund_cents', coalesce(-round(sum(sales)), 0),
      'refund_profit_cents', coalesce(-round(sum(sales - cost)), 0))
    from private.report_lines(v_period.starts_at, v_period.ends_at) where is_return
  ) || jsonb_build_object('refund_count', (
    select count(*) from public.sale_returns
    where created_at >= v_period.starts_at and created_at < v_period.ends_at
  )) || (
    select jsonb_build_object(
      'below_cost_cents', coalesce(round(sum(cost - sales)), 0),
      'below_cost_count', count(*),
      'below_cost', coalesce(jsonb_agg(jsonb_build_object('sale_id', sale_id, 'number', number,
        'name', product_name, 'variant_name', variant_name, 'units', units, 'sales_cents', round(sales),
        'cost_cents', round(cost), 'is_estimated', is_estimated) order by position) filter (where position <= 5), '[]'))
    from below
  ) into v_result;
  return v_result;
end $$;

-- Idle: in stock without a break for at least `p_idle_days` and not sold in that time.
create function public.report_inventory(p_idle_days integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz;
  v_result jsonb;
begin
  perform private.require_admin();
  if p_idle_days is null or p_idle_days not between 1 and 1100 then
    raise exception 'invalid_period';
  end if;
  v_since := now() - make_interval(days => p_idle_days);

  with stock as (
    select v.id, p.name, v.name as variant_name, v.sku, l.on_hand as units,
      coalesce(c.cost_cents, 0) > 0 as has_cost,
      private.without_vat(l.on_hand::numeric * coalesce(c.cost_cents, 0), private.vat_bp()) as cost,
      private.without_vat(l.on_hand::numeric * v.price_cents, private.vat_bp()) as retail,
      sold.last_sale_at,
      coalesce(sold.last_sale_at < v_since, true) and coalesce((
        select m.on_hand_after > 0 from public.inventory_movements m
        where m.variant_id = v.id and m.created_at < v_since
        order by m.created_at desc, m.id desc limit 1
      ), false) and not exists (
        select 1 from public.inventory_movements m
        where m.variant_id = v.id and m.created_at >= v_since and m.on_hand_after = 0
      ) as is_idle
    from public.inventory_levels l
    join public.product_variants v on v.id = l.variant_id
    join public.products p on p.id = v.product_id
    left join public.variant_costs c on c.variant_id = v.id
    left join lateral (
      select max(s.confirmed_at) as last_sale_at
      from public.sale_items i
      join public.sales s on s.id = i.sale_id and s.status = 'confirmed'
      where i.variant_id = v.id
    ) sold on true
    where l.on_hand > 0
  ),
  idle as (
    select *, row_number() over (order by cost desc, units desc, id) as position from stock where is_idle
  )
  select (
    select jsonb_build_object(
      'units', coalesce(sum(units), 0),
      'uncosted_units', coalesce(sum(units) filter (where not has_cost), 0),
      'cost_cents', coalesce(round(sum(cost)), 0),
      -- Only what has a cost, so it can be compared with it.
      'retail_cents', coalesce(round(sum(retail) filter (where has_cost)), 0))
    from stock
  ) || (
    select jsonb_build_object(
      'idle_units', coalesce(sum(units), 0),
      'idle_cost_cents', coalesce(round(sum(cost)), 0),
      'idle', coalesce(jsonb_agg(jsonb_build_object('variant_id', id, 'name', name, 'variant_name', variant_name,
        'sku', sku, 'units', units, 'cost_cents', round(cost), 'has_cost', has_cost, 'last_sale_at', last_sale_at)
        order by position) filter (where position <= 5), '[]'))
    from idle
  ) into v_result;
  return v_result;
end $$;

grant execute on function public.report_overview(date, date, text), public.report_latest_sales(),
  public.report_products(date, date, text), public.report_leaks(date, date, text),
  public.report_inventory(integer) to authenticated;
