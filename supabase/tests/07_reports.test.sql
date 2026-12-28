begin;
\ir helpers/setup.psql
select no_plan();

select tests.create_user('d-admin@test.dev', 'admin');
select tests.create_user('d-ana@test.dev', 'seller');

create function tests.sid(p_n int) returns uuid language sql immutable as $$
  select ('da5b0000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;
create function tests.rid(p_n int) returns uuid language sql immutable as $$
  select ('da5e0000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

-- `p_cost` null: the variant has no cost at all.
create function tests.variant(p_sku text, p_price int, p_cost int, p_stock int) returns uuid language plpgsql as $$
declare v_product uuid; v_variant uuid;
begin
  insert into public.products (name, sku) values ('Producto ' || p_sku, p_sku) returning id into v_product;
  insert into public.product_variants (product_id, sku, name, price_cents, position)
  values (v_product, p_sku, 'Única', p_price, 1) returning id into v_variant;
  if p_cost is not null then
    insert into public.variant_costs values (v_variant, p_cost);
  end if;
  perform private.move_stock(v_variant, 'adjustment', p_stock, 'Inicial', tests.uid('d-admin@test.dev'));
  return v_variant;
end $$;

create function tests.vid(p_sku text) returns uuid
language sql security definer as $$ select id from public.product_variants where sku = p_sku $$;

create function tests.item(p_sku text, p_quantity int, p_discount jsonb default null) returns jsonb language sql as $$
  select jsonb_build_object('variant_id', tests.vid(p_sku), 'quantity', p_quantity, 'discount', p_discount)
$$;

create function tests.payload(p_n int, p_items jsonb[], p_discount jsonb default null) returns jsonb language sql as $$
  select jsonb_build_object('id', tests.sid(p_n), 'customer_id', null, 'discount', p_discount, 'items', to_jsonb(p_items))
$$;

create function tests.sell(p_n int, p_items jsonb[], p_total bigint, p_discount jsonb default null)
returns jsonb language sql as $$
  select public.checkout_sale(tests.payload(p_n, p_items, p_discount),
    jsonb_build_object('method', 'cash', 'received_cents', p_total, 'reference', null), p_total)
$$;

-- The costs of a sale as "sku:cost:vat:estimated".
create function tests.costs(p_n int) returns text language sql security definer as $$
  select string_agg(concat_ws(':', i.sku, c.unit_cost_cents, c.vat_bp, c.is_estimated), ' ' order by i.position)
  from public.sale_item_costs c join public.sale_items i on i.id = c.sale_item_id
  where i.sale_id = tests.sid(p_n)
$$;
grant execute on all functions in schema tests to authenticated;

select tests.variant('D-A', 11500, 6900, 100);
select tests.variant('D-B', 2300, 2875, 100);
select tests.variant('D-C', 1150, null, 100);

-- The cost of a sale -----------------------------------------------------------
select tests.login('d-ana@test.dev');
select public.save_sale_draft(tests.payload(1, array[tests.item('D-A', 2)]));
select is(tests.costs(1), null, 'a draft has no cost yet');
select tests.sell(1, array[tests.item('D-A', 2), tests.item('D-C', 1)], 24150);
select is(tests.costs(1), 'D-A:6900:1500:f D-C:0:1500:f', 'a confirmed sale keeps the cost and VAT of each line');
select is_empty('select * from public.sale_item_costs', 'a seller cannot read the costs of a sale');
select tests.logout();

update public.variant_costs set cost_cents = 9200 where variant_id = tests.vid('D-A');
select is(tests.costs(1), 'D-A:6900:1500:f D-C:0:1500:f', 'a new cost leaves earlier sales alone');
update public.variant_costs set cost_cents = 6900 where variant_id = tests.vid('D-A');

select tests.login('d-admin@test.dev');
select is((select count(*)::int from public.sale_item_costs c join public.sale_items i on i.id = c.sale_item_id
  where i.sale_id = tests.sid(1)), 2, 'an administrator reads them');
select throws_ok('update public.sale_item_costs set unit_cost_cents = 1', '42501', null, 'nobody edits them');
select throws_ok('delete from public.sale_item_costs', '42501', null, 'nor deletes them');
select tests.logout();

select is_empty($$select i.id from public.sale_items i join public.sales s on s.id = i.sale_id
  left join public.sale_item_costs c on c.sale_item_id = i.id
  where (s.number is not null) <> (c.sale_item_id is not null)$$, 'exactly the lines of confirmed sales have a cost');

-- Reports ------------------------------------------------------------------------
-- Everything happens in 2001, away from the data already in the database. Without VAT:
-- D-A sells at 100.00 and costs 60.00, D-B sells at 20.00 and costs 25.00, D-C sells at 10.00 without a cost.
create function tests.give_back(p_r int, p_n int, p_sku text, p_quantity int) returns jsonb language sql as $$
  select public.return_sale_items(tests.rid(p_r), tests.sid(p_n), jsonb_build_array(jsonb_build_object(
    'sale_item_id', (select id from public.sale_items where sale_id = tests.sid(p_n) and variant_id = tests.vid(p_sku)),
    'quantity', p_quantity)), 'Motivo', 'cash')
$$;
grant execute on all functions in schema tests to authenticated;

select tests.login('d-admin@test.dev');
select tests.sell(2, array[tests.item('D-A', 1)], 10350, '{"type": "percent", "value": 1000}');
select is(tests.costs(2), 'D-A:6900:1500:f', 'a sale without an earlier draft keeps its cost too');
select tests.sell(3, array[tests.item('D-B', 2)], 4600);
select tests.sell(4, array[tests.item('D-A', 1)], 11500);
select tests.sell(5, array[tests.item('D-A', 1)], 11500);
select tests.give_back(1, 1, 'D-A', 1);
select public.void_sale(tests.rid(4), tests.sid(4), 'Error', 'cash');
select public.save_sale_draft(tests.payload(6, array[tests.item('D-A', 1)]));
select tests.logout();

alter table public.sale_returns disable trigger sale_returns_append_only;
update public.sales set confirmed_at = '2001-03-10 23:30-05' where id = tests.sid(1);
update public.sales set confirmed_at = '2001-03-12 10:00-05' where id in (tests.sid(2), tests.sid(3), tests.sid(4));
update public.sales set confirmed_at = '2001-03-03 10:00-05' where id = tests.sid(5);
update public.sale_returns set created_at = '2001-03-13 10:00-05' where id = tests.rid(1);
update public.sale_returns set created_at = '2001-03-14 23:59-05' where id = tests.rid(4);
alter table public.sale_returns enable trigger sale_returns_append_only;

create function tests.overview(p_time_zone text default 'America/Guayaquil') returns jsonb language sql as $$
  select public.report_overview('2001-03-08', '2001-03-14', p_time_zone)
$$;
-- The days with movement as "day:sales:cost".
create function tests.days(p_overview jsonb) returns text language sql as $$
  select string_agg(concat_ws(':', right(d ->> 'date', 2), d ->> 'sales_cents', d ->> 'cost_cents'), ' ' order by d ->> 'date')
  from jsonb_array_elements(p_overview -> 'series') d where d ->> 'sales_cents' <> '0'
$$;
create function tests.ranking(p_list text) returns text language sql as $$
  select string_agg(concat_ws(':', p ->> 'name', p ->> 'units', p ->> 'sales_cents', p ->> 'cost_cents',
    jsonb_array_length(p -> 'variants')), ' ' order by position)
  from jsonb_array_elements(public.report_products('2001-03-08', '2001-03-14', 'America/Guayaquil') -> p_list)
    with ordinality as x (p, position)
$$;
grant execute on all functions in schema tests to authenticated;

select tests.login('d-admin@test.dev');
select is(tests.overview() -> 'current', '{"sales_cents": 24000, "cost_cents": 17000, "charged_cents": 27600,
  "sales_count": 3, "ticket_cents": 11333, "units": 5, "estimated_sales_cents": 0, "uncosted_sales_cents": 1000}'::jsonb,
  'the period: discounts, returns and voids taken off, VAT left out, drafts ignored');
select is(tests.overview() -> 'previous', '{"sales_cents": 10000, "cost_cents": 6000, "charged_cents": 11500,
  "sales_count": 1, "ticket_cents": 10000, "units": 1, "estimated_sales_cents": 0, "uncosted_sales_cents": 0}'::jsonb,
  'the same number of days just before');
select is(tests.days(tests.overview()), '10:21000:12000 12:23000:17000 13:-10000:-6000 14:-10000:-6000',
  'returns subtract on the day they were made');
select is(tests.days(tests.overview('UTC')), '11:21000:12000 12:23000:17000 13:-10000:-6000',
  'days follow the time zone');
select is(jsonb_array_length(tests.overview() -> 'series'), 7, 'days without sales are there too');
select is(public.report_overview('2001-01-15', '2001-04-10', 'America/Guayaquil') -> 'series',
  '[{"date": "2001-01-01", "sales_cents": 0, "cost_cents": 0}, {"date": "2001-02-01", "sales_cents": 0, "cost_cents": 0},
    {"date": "2001-03-01", "sales_cents": 34000, "cost_cents": 23000}, {"date": "2001-04-01", "sales_cents": 0, "cost_cents": 0}]'::jsonb,
  'a long period goes by month');
select is(public.report_overview('2002-01-01', '2002-01-01', 'America/Guayaquil') -> 'current' ->> 'ticket_cents', '0',
  'a period without sales is all zeros');
select throws_ok($$select public.report_overview('2001-03-14', '2001-03-08', 'UTC')$$, 'P0001', 'invalid_period',
  'the end comes after the start');
select throws_ok($$select public.report_overview('2001-01-01', '2021-01-01', 'UTC')$$, 'P0001', 'invalid_period',
  'a period has a maximum length');

select is(tests.ranking('best'), 'Producto D-A:2:19000:12000:1', 'the most profitable products');
select is(tests.ranking('worst'), 'Producto D-B:2:4000:5000:1 Producto D-A:2:19000:12000:1',
  'the lowest margins, without products that have no cost');

select is(public.report_leaks('2001-03-08', '2001-03-14', 'America/Guayaquil') - 'below_cost',
  '{"list_cents": 35000, "discount_cents": 1000, "discounted_sales": 1, "refund_cents": 20000, "refund_profit_cents": 8000,
    "refund_count": 2, "below_cost_cents": 1000, "below_cost_count": 1}'::jsonb, 'where margin is lost');
select is((select string_agg(concat_ws(':', b ->> 'name', b ->> 'units', b ->> 'sales_cents', b ->> 'cost_cents'), ' ')
  from jsonb_array_elements(public.report_leaks('2001-03-08', '2001-03-14', 'America/Guayaquil') -> 'below_cost') b),
  'Producto D-B:2:4000:5000', 'the lines sold below cost');
select tests.logout();

-- Entering a missing cost later.
insert into public.variant_costs values (tests.vid('D-C'), 230);
select tests.login('d-admin@test.dev');
select is((select concat_ws(':', c ->> 'cost_cents', c ->> 'estimated_sales_cents', c ->> 'uncosted_sales_cents')
  from (select tests.overview() -> 'current' as c) o), '17200:1000:0', 'repairs past sales, as an estimate');
select tests.logout();

-- The latest sales.
update public.sales set confirmed_at = '2101-01-01'::timestamptz + number * interval '1 second'
where id in (tests.sid(1), tests.sid(2), tests.sid(3), tests.sid(4), tests.sid(5));
select tests.login('d-admin@test.dev');
select is((select string_agg(concat_ws(':', right(s ->> 'id', 1), s ->> 'charged_cents', s ->> 'sales_cents', s ->> 'cost_cents',
    s ->> 'is_estimated'), ' ' order by position)
  from jsonb_array_elements(public.report_latest_sales()) with ordinality as x (s, position) where s ->> 'id' like 'da5b%'),
  '5:11500:10000:6000:false 3:4600:4000:5000:false 2:10350:9000:6000:false 1:12650:11000:6200:true',
  'newest first, after returns and without voided sales');
select is(jsonb_array_length(public.report_latest_sales()) <= 5, true, 'five at most');
select tests.logout();

-- Inventory ----------------------------------------------------------------------
create temp table stock_before on commit drop as select null::jsonb as report;
grant all on stock_before to authenticated;
select tests.login('d-admin@test.dev');
update stock_before set report = public.report_inventory(30);
select tests.logout();
-- Costs more than anything else, so it leads the idle list. Without VAT: 80,000.00 each, sells at 90,000.00.
select tests.variant('D-IDLE', 10350000, 9200000, 1000);
select tests.variant('D-NEW', 10350000, 9200000, 1000);
select tests.variant('D-FREE', 11500, null, 7);
alter table public.inventory_movements disable trigger inventory_movements_append_only;
update public.inventory_movements set created_at = now() - interval '31 days' where variant_id = tests.vid('D-IDLE');
alter table public.inventory_movements enable trigger inventory_movements_append_only;
select tests.login('d-admin@test.dev');
select is((select string_agg(key || ':' || (value::bigint - (report ->> key)::bigint), ' ' order by key)
  from stock_before, jsonb_each_text(public.report_inventory(30) - 'idle')),
  'cost_cents:16000000000 idle_cost_cents:8000000000 idle_units:1000 retail_cents:18000000000 uncosted_units:7 units:2007',
  'stock at cost and at price; only what has been there long enough is idle');
select is((select concat_ws(':', i ->> 'sku', i ->> 'units', i ->> 'cost_cents', i ->> 'last_sale_at')
  from (select public.report_inventory(30) #> '{idle,0}' as i) x), 'D-IDLE:1000:8000000000', 'the most expensive idle stock first');
select is(public.report_inventory(32) #>> '{idle,0,sku}' is distinct from 'D-IDLE', true, 'a longer wait leaves it out');
select tests.sell(7, array[tests.item('D-IDLE', 1)], 10350000);
select is(public.report_inventory(30) #>> '{idle,0,sku}' is distinct from 'D-IDLE', true, 'a sale takes it out');
select throws_ok('select public.report_inventory(0)', 'P0001', 'invalid_period', 'at least one day');
select tests.logout();

-- Selling out and coming back starts the wait again.
select tests.variant('D-BACK', 11500, 6900, 1);
select tests.login('d-admin@test.dev');
select tests.sell(8, array[tests.item('D-BACK', 1)], 11500);
select tests.logout();
update public.sales set confirmed_at = now() - interval '40 days' where id = tests.sid(8);
alter table public.inventory_movements disable trigger inventory_movements_append_only;
update public.inventory_movements set created_at = now() - interval '40 days' where variant_id = tests.vid('D-BACK');
alter table public.inventory_movements enable trigger inventory_movements_append_only;
select tests.login('d-admin@test.dev');
update stock_before set report = public.report_inventory(30);
select tests.logout();
select private.move_stock(tests.vid('D-BACK'), 'adjustment', 3, 'Compra', tests.uid('d-admin@test.dev'));
select tests.login('d-admin@test.dev');
select is(public.report_inventory(30) ->> 'idle_units', (select report ->> 'idle_units' from stock_before),
  'stock that came back today is not idle');
select tests.logout();

-- A variant that only came back still subtracts from its product.
select tests.variant('D-V', 11500, 6900, 10);
insert into public.product_variants (product_id, sku, name, price_cents, position)
select product_id, 'D-V2', 'M', 11500, 2 from public.product_variants where sku = 'D-V';
insert into public.variant_costs values (tests.vid('D-V2'), 6900);
select private.move_stock(tests.vid('D-V2'), 'adjustment', 10, 'Inicial', tests.uid('d-admin@test.dev'));
select tests.login('d-admin@test.dev');
select tests.sell(9, array[tests.item('D-V2', 1)], 11500);
select tests.sell(10, array[tests.item('D-V', 2)], 23000);
select tests.give_back(9, 9, 'D-V2', 1);
select tests.logout();
alter table public.sale_returns disable trigger sale_returns_append_only;
update public.sales set confirmed_at = '2002-01-01 10:00-05' where id = tests.sid(9);
update public.sales set confirmed_at = '2002-02-10 10:00-05' where id = tests.sid(10);
update public.sale_returns set created_at = '2002-02-11 10:00-05' where id = tests.rid(9);
alter table public.sale_returns enable trigger sale_returns_append_only;
select tests.login('d-admin@test.dev');
select is((select concat_ws(':', p ->> 'units', p ->> 'sales_cents', p ->> 'cost_cents', jsonb_array_length(p -> 'variants'))
  from (select public.report_products('2002-02-08', '2002-02-14', 'America/Guayaquil') #> '{best,0}' as p) x),
  '1:10000:6000:2', 'a variant that only came back subtracts from its product');
select tests.logout();

-- A line without a cost stops mattering once it is all back.
select tests.login('d-admin@test.dev');
select tests.sell(11, array[tests.item('D-A', 1), tests.item('D-FREE', 1)], 23000);
select tests.logout();
update public.sales set confirmed_at = '2102-01-01' where id = tests.sid(11);
create function tests.newest() returns text language sql as $$
  select concat_ws(':', s ->> 'sales_cents', s ->> 'cost_cents', s ->> 'has_cost', s ->> 'is_estimated')
  from (select public.report_latest_sales() -> 0 as s) x
$$;
grant execute on function tests.newest() to authenticated;
select tests.login('d-admin@test.dev');
select is(tests.newest(), '20000:6000:false:false', 'a sale with a line without a cost says so');
select tests.give_back(11, 11, 'D-FREE', 1);
select is(tests.newest(), '10000:6000:true:false', 'until that line comes back');
select tests.logout();

-- Access -------------------------------------------------------------------------
select tests.login('d-ana@test.dev');
select throws_ok($$select tests.overview()$$, '42501', 'not_authorized', 'a seller gets no overview');
select throws_ok($$select public.report_latest_sales()$$, '42501', 'not_authorized', 'nor profit by sale');
select throws_ok($$select public.report_products('2001-03-08', '2001-03-14', 'UTC')$$, '42501', 'not_authorized', 'nor products');
select throws_ok($$select public.report_leaks('2001-03-08', '2001-03-14', 'UTC')$$, '42501', 'not_authorized', 'nor leaks');
select throws_ok($$select public.report_inventory(30)$$, '42501', 'not_authorized', 'nor inventory');
select tests.logout();
set local role anon;
select throws_ok($$select public.report_latest_sales()$$, '42501', null, 'a visitor cannot call them');
reset role;

select * from finish();
rollback;
