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

select * from finish();
rollback;
