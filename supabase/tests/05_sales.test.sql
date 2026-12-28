begin;
\ir helpers/setup.psql
select no_plan();

select tests.create_user('s-admin@test.dev', 'admin');
select tests.create_user('s-ana@test.dev', 'seller');
select tests.create_user('s-beto@test.dev', 'seller');
select tests.create_user('s-off@test.dev', 'seller', false);

create function tests.sid(p_n int) returns uuid language sql immutable as $$
  select ('5a1e0000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

-- A product with one variant and its opening stock. The SKU is also the product name.
create function tests.variant(p_sku text, p_price int, p_stock int) returns uuid language plpgsql as $$
declare v_product uuid; v_variant uuid;
begin
  insert into public.products (name, sku) values ('Producto ' || p_sku, p_sku) returning id into v_product;
  insert into public.product_variants (product_id, sku, name, price_cents, position)
  values (v_product, p_sku, 'Única', p_price, 1) returning id into v_variant;
  if p_stock > 0 then
    perform private.move_stock(v_variant, 'adjustment', p_stock, 'Inicial', tests.uid('s-admin@test.dev'));
  end if;
  return v_variant;
end $$;

create function tests.vid(p_sku text) returns uuid
language sql security definer as $$ select id from public.product_variants where sku = p_sku $$;

create function tests.disc(p_type text, p_value numeric) returns jsonb language sql immutable as $$
  select jsonb_build_object('type', p_type, 'value', p_value)
$$;

create function tests.item(p_sku text, p_quantity numeric, p_discount jsonb default null) returns jsonb
language sql as $$
  select jsonb_build_object('variant_id', tests.vid(p_sku), 'quantity', p_quantity, 'discount', p_discount)
$$;

create function tests.payload(p_n int, p_items jsonb[], p_discount jsonb default null, p_customer uuid default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('id', tests.sid(p_n), 'customer_id', p_customer, 'discount', p_discount,
    'items', to_jsonb(p_items))
$$;

create function tests.save(p_n int, p_items jsonb[], p_discount jsonb default null, p_customer uuid default null)
returns jsonb language sql as $$
  select public.save_sale_draft(tests.payload(p_n, p_items, p_discount, p_customer))
$$;

create function tests.cash(p_received bigint) returns jsonb language sql immutable as $$
  select jsonb_build_object('method', 'cash', 'received_cents', p_received, 'reference', null)
$$;

create function tests.transfer(p_reference text default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('method', 'transfer', 'received_cents', null, 'reference', p_reference)
$$;

create function tests.checkout(p_n int, p_items jsonb[], p_total bigint, p_payment jsonb,
  p_discount jsonb default null, p_customer uuid default null)
returns jsonb language sql as $$
  select public.checkout_sale(tests.payload(p_n, p_items, p_discount, p_customer), p_payment, p_total)
$$;

create function tests.level(p_sku text) returns text language sql security definer as $$
  select on_hand || '/' || reserved from public.inventory_levels where variant_id = tests.vid(p_sku)
$$;

-- Everything a rejected call must leave alone.
create function tests.state() returns text language sql security definer as $$
  select concat_ws('|',
    (select string_agg(variant_id || ':' || on_hand || '/' || reserved, ',' order by variant_id)
       from public.inventory_levels),
    (select string_agg(s::text, ',' order by id) from public.sales s),
    (select string_agg(i::text, ',' order by id) from public.sale_items i),
    (select count(*) from public.inventory_movements))
$$;

create function tests.rejected(p_sql text, p_code text, p_description text) returns text
language plpgsql as $$
declare v_before text := tests.state(); v_code text := 'no error';
begin
  begin
    execute p_sql;
  exception when others then
    v_code := sqlerrm;
  end;
  return is(v_code || case when tests.state() = v_before then '' else ' (state changed)' end,
    p_code, p_description);
end $$;

create function tests.detail(p_sql text) returns text language plpgsql as $$
declare v_detail text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return v_detail;
end $$;

-- "subtotal/discount/total" of a sale, and its lines as "gross-discount=total>net".
create function tests.totals(p_n int) returns text language sql security definer as $$
  select subtotal_cents || '/' || discount_cents || '/' || total_cents from public.sales where id = tests.sid(p_n)
$$;

create function tests.lines(p_n int) returns text language sql security definer as $$
  select string_agg((unit_price_cents * quantity) || '-' || discount_cents || '=' || total_cents || '>' || net_cents,
    ' ' order by position)
  from public.sale_items where sale_id = tests.sid(p_n)
$$;

create function tests.status(p_n int) returns text language sql security definer as $$
  select status::text from public.sales where id = tests.sid(p_n)
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

select tests.variant('S-A', 1000, 10);
select tests.variant('S-B', 500, 5);
select tests.variant('S-C', 1000, 10);
select tests.variant('S-D', 1000, 10);
select tests.variant('S-ONE', 5, 100);
select tests.variant('S-CENT', 1, 100);
select tests.variant('S-33', 333, 10);
select tests.variant('S-34', 334, 10);
select tests.variant('S-FREE', 0, 10);
select tests.variant('S-OFF', 100, 10);
select tests.variant('S-POFF', 100, 10);
update public.product_variants set status = 'inactive' where sku = 'S-OFF';
update public.products set status = 'archived' where sku = 'S-POFF';

insert into public.customers (id, full_name, identification, address)
values ('c0570000-0000-4000-8000-000000000001', 'María Peña', 'S-CUST-1', 'Quito');

-- Access ----------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.sales', '42501', null, 'anonymous cannot read sales');
select throws_ok('select * from public.sale_items', '42501', null, 'nor their items');
select throws_ok('select * from public.sales_list', '42501', null, 'nor the list');
select throws_ok($$select public.save_sale_draft('{}')$$, '42501', null, 'anonymous cannot save');
select throws_ok($$select public.checkout_sale('{}', '{}', 0)$$, '42501', null, 'anonymous cannot check out');
select throws_ok($$select public.cancel_sale_draft(gen_random_uuid())$$, '42501', null, 'anonymous cannot cancel');
reset role;

select tests.login('s-off@test.dev');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1)])$$, 'not_authorized', 'a deactivated user cannot sell');
select tests.logout();

select tests.login('s-ana@test.dev');
select throws_ok($$insert into public.sales (id, seller_id) values (gen_random_uuid(), auth.uid())$$,
  '42501', null, 'no direct sale writes');
select throws_ok($$update public.sales set total_cents = 0$$, '42501', null, 'no direct sale updates');
select throws_ok($$delete from public.sale_items$$, '42501', null, 'no direct item writes');
select throws_ok($$select private.move_stock(tests.vid('S-A'), 'sale', -1, null, auth.uid(), null)$$,
  '42501', null, 'move_stock is internal');
select throws_ok($$select private.write_sale_draft('{}', auth.uid())$$, '42501', null, 'write_sale_draft is internal');

-- Payload ---------------------------------------------------------------------
select tests.rejected($$select public.save_sale_draft(null)$$, 'invalid_payload', 'no payload');
select tests.rejected($$select public.save_sale_draft(tests.payload(1, array[tests.item('S-A', 1)]) - 'id')$$,
  'invalid_payload', 'the id comes from the client');
select tests.rejected($$select tests.save(1, '{}')$$, 'empty_sale', 'a sale needs items');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 0)])$$, 'invalid_payload', 'quantity zero');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 10001)])$$, 'invalid_payload', 'quantity too large');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1.5)])$$, 'invalid_payload', 'fractional quantity');
select tests.rejected($$select tests.save(1, array_fill(tests.item('S-A', 1), array[201]))$$,
  'invalid_payload', 'more than 200 items');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1), tests.item('S-A', 2)])$$,
  'duplicate_item', 'one line per variant');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1)], null, gen_random_uuid())$$,
  'customer_not_found', 'unknown customer');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1), tests.item('S-OFF', 1)])$$,
  'variant_unavailable', 'inactive variant');
select is(tests.detail($$select tests.save(1, array[tests.item('S-OFF', 1)])$$), 'Producto S-OFF · Única',
  'the detail names it');
select tests.rejected($$select tests.save(1, array[tests.item('S-POFF', 1)])$$,
  'variant_unavailable', 'inactive product');
select tests.rejected($$select tests.save(1, array[jsonb_build_object('variant_id', gen_random_uuid(), 'quantity', 1)])$$,
  'variant_unavailable', 'unknown variant');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1), tests.item('S-B', 6)])$$,
  'insufficient_stock', 'more than the stock');
select is(tests.detail($$select tests.save(1, array[tests.item('S-B', 6)])$$)::jsonb,
  '{"name":"Producto S-B · Única","sku":"S-B","available":5}'::jsonb, 'the detail says what is left');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1, tests.disc('amount', 1001))])$$,
  'invalid_discount', 'a line discount above its gross');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1, tests.disc('percent', 10001))])$$,
  'invalid_discount', 'more than 100 percent');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1, tests.disc('amount', -1))])$$,
  'invalid_discount', 'negative discount');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1, tests.disc('amount', 1.5))])$$,
  'invalid_discount', 'fractional discount');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1, tests.disc('gift', 1))])$$,
  'invalid_discount', 'unknown discount type');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1)], tests.disc('amount', 1001))$$,
  'invalid_discount', 'an order discount above the subtotal');
select tests.rejected($$select tests.save(1, array[tests.item('S-A', 1)], '"10"')$$,
  'invalid_payload', 'a discount with the wrong shape');

-- Rounding --------------------------------------------------------------------
select tests.save(10, array[tests.item('S-ONE', 1, tests.disc('percent', 5000))]);
select is(tests.lines(10), '5-3=2>2', 'half a cent of discount rounds up');
select tests.save(10, array[tests.item('S-CENT', 1, tests.disc('percent', 5000))]);
select is(tests.lines(10), '1-1=0>0', 'fifty percent of one cent');
select tests.save(10, array[tests.item('S-CENT', 1, tests.disc('percent', 4999))]);
select is(tests.lines(10), '1-0=1>1', 'just under half rounds down');
select tests.save(10, array[tests.item('S-A', 1), tests.item('S-C', 1), tests.item('S-D', 1)], tests.disc('amount', 100));
select is(tests.lines(10), '1000-0=1000>967 1000-0=1000>967 1000-0=1000>966' , 'three lines and an uneven discount');
select is(tests.totals(10), '3000/100/2900', 'the nets add up to the total');
select tests.save(10, array[tests.item('S-33', 1), tests.item('S-33', 1) || jsonb_build_object('variant_id', tests.vid('S-34')),
  tests.item('S-FREE', 1), tests.item('S-CENT', 1)], tests.disc('percent', 1000));
select is(tests.totals(10), '668/67/601', 'percent order discount, half up on the subtotal');
select is(tests.lines(10), '333-0=333>300 334-0=334>301 0-0=0>0 1-0=1>0', 'allocated by cumulative rounding');
select tests.save(10, array[tests.item('S-A', 2, tests.disc('amount', 150)), tests.item('S-B', 1, tests.disc('percent', 1000))],
  tests.disc('percent', 10000));
select is(tests.lines(10), '2000-150=1850>0 500-50=450>0', 'a full order discount leaves nothing');
select is(tests.totals(10), '2300/2300/0', 'and a total of zero');
select tests.save(10, array[tests.item('S-FREE', 1)], tests.disc('percent', 5000));
select is(tests.lines(10), '0-0=0>0', 'a zero subtotal does not divide by zero');
select tests.save(10, array[tests.item('S-A', 1, tests.disc('amount', 1000))]);
select is(tests.lines(10), '1000-1000=0>0', 'a line can be fully discounted');

-- Reservations ----------------------------------------------------------------
select is(tests.save(20, array[tests.item('S-B', 2)]), jsonb_build_object('id', tests.sid(20), 'total_cents', 1000),
  'saving returns id and total');
select is(tests.level('S-B'), '5/2', 'a draft reserves without deducting');
select tests.save(20, array[tests.item('S-B', 5), tests.item('S-C', 1)]);
select is(tests.level('S-B'), '5/5', 'a draft can grow into its own reservation');
select tests.rejected($$select tests.save(21, array[tests.item('S-B', 1)])$$, 'insufficient_stock',
  'reserved units cannot be sold by another draft');
select tests.rejected($$select tests.save(20, array[tests.item('S-B', 6)])$$, 'insufficient_stock',
  'a rejected edit keeps the draft');
select is(tests.detail($$select tests.save(20, array[tests.item('S-B', 6)])$$)::jsonb -> 'available', '5'::jsonb,
  'what the draft holds counts as available to it');
select tests.save(20, array[tests.item('S-C', 1)]);
select is(tests.level('S-B'), '5/0', 'removing a line releases it');
select is(tests.level('S-C'), '10/1', 'and keeps the one that stays');
select tests.save(20, array[tests.item('S-C', 1)]);
select is(tests.level('S-C'), '10/1', 'saving again reserves nothing more');

-- Prices ----------------------------------------------------------------------
select tests.logout();
update public.product_variants set price_cents = 1200, name = 'Nueva' where sku = 'S-C';
update public.product_variants set status = 'inactive' where sku = 'S-C';
select tests.login('s-ana@test.dev');
select tests.save(20, array[tests.item('S-C', 2), tests.item('S-D', 1)]);
select results_eq($$select product_name, variant_name, sku, unit_price_cents from public.sale_items
  where sale_id = tests.sid(20) order by position$$,
  $$values ('Producto S-C', 'Única', 'S-C', 1000), ('Producto S-D', 'Única', 'S-D', 1000)$$,
  'a line already in the draft keeps its price and names, even if now inactive');
select tests.logout();
update public.product_variants set status = 'active' where sku = 'S-C';
select tests.login('s-ana@test.dev');

-- Checkout --------------------------------------------------------------------
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 1999, tests.cash(5000))$$,
  'total_changed', 'the expected total must match');
select is(tests.detail($$select tests.checkout(30, array[tests.item('S-A', 2)], 1999, tests.cash(5000))$$), '2000',
  'the detail is the new total');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], null, tests.cash(5000))$$,
  'invalid_payload', 'the expected total is required');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 2000, tests.cash(1999))$$,
  'insufficient_payment', 'cash below the total');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 2000, tests.cash(null))$$,
  'insufficient_payment', 'cash without the amount');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 2000, '{"method":"card"}')$$,
  'invalid_payload', 'unknown method');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 2000, null)$$,
  'invalid_payload', 'no payment');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 2000,
  tests.transfer(repeat('x', 101)))$$, 'invalid_payload', 'reference too long');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 2000,
  '{"method":"transfer","received_cents":2000}')$$, 'invalid_payload', 'a transfer has no cash');

create temp table result on commit drop as
  select tests.checkout(30, array[tests.item('S-A', 2, tests.disc('amount', 100))], 1800, tests.cash(2000),
    tests.disc('amount', 100), 'c0570000-0000-4000-8000-000000000001') as data;
grant select on result to authenticated;
select is((select data - 'number' from result),
  jsonb_build_object('id', tests.sid(30), 'total_cents', 1800, 'change_cents', 200), 'checkout returns the change');
select is((select (data ->> 'number')::bigint from result),
  (select number from public.sales where id = tests.sid(30)), 'and the number');
select is(tests.level('S-A'), '8/1', 'on hand goes down; only the other draft stays reserved');
select results_eq($$select status::text, seller_id, customer_name, customer_identification, payment_method::text,
    received_cents, change_cents, transfer_reference, confirmed_at is not null
  from public.sales where id = tests.sid(30)$$,
  $$values ('confirmed', tests.uid('s-ana@test.dev'), 'María Peña', 'S-CUST-1', 'cash',
    2000::bigint, 200::bigint, null::text, true)$$, 'the sale records customer and payment');
select tests.logout();
select results_eq($$select type::text, quantity, on_hand_after, sale_id, created_by
  from public.inventory_movements where variant_id = tests.vid('S-A') and type = 'sale'$$,
  $$values ('sale', -2, 8, tests.sid(30), tests.uid('s-ana@test.dev'))$$, 'one sale movement per line');
select results_eq($$select sale_id, sale_number from public.movement_history
  where variant_id = tests.vid('S-A') and type = 'sale'$$,
  $$select id, number from public.sales where id = tests.sid(30)$$, 'the history names the sale');
update public.customers set full_name = 'Otro nombre' where identification = 'S-CUST-1';
select is((select customer_name from public.sales_list where id = tests.sid(30)), 'María Peña',
  'the confirmed sale keeps the customer snapshot');
select tests.login('s-ana@test.dev');

select tests.rejected($$select tests.checkout(30, array[tests.item('S-A', 2)], 2000, tests.cash(2000))$$,
  'sale_not_draft', 'a retried checkout does not sell twice');
select tests.rejected($$select tests.save(30, array[tests.item('S-A', 1)])$$, 'sale_not_draft',
  'a confirmed sale cannot be edited');
select tests.rejected($$select public.cancel_sale_draft(tests.sid(30))$$, 'sale_not_draft', 'nor cancelled');

select is(tests.checkout(31, array[tests.item('S-D', 1)], 1000, tests.transfer('  TRX-9 ')) ->> 'change_cents', null,
  'a transfer has no change');
select results_eq($$select payment_method::text, received_cents, change_cents, transfer_reference, customer_id,
    customer_name from public.sales where id = tests.sid(31)$$,
  $$values ('transfer', null::bigint, null::bigint, 'TRX-9', null::uuid, null::text)$$,
  'transfer to the final consumer');
select is(tests.checkout(32, array[tests.item('S-D', 1)], 0, tests.cash(0), tests.disc('percent', 10000)) ->> 'change_cents',
  '0', 'a total of zero is valid');

-- A resumed draft keeps its price at checkout.
select tests.save(33, array[tests.item('S-D', 2)]);
select tests.logout();
update public.product_variants set price_cents = 9000 where sku = 'S-D';
select tests.login('s-ana@test.dev');
select lives_ok($$select tests.checkout(33, array[tests.item('S-D', 2)], 2000, tests.cash(2000))$$,
  'a resumed draft checks out at its saved price');
select is(tests.level('S-D'), '6/1', 'and releases its own reservation');

-- Sellers and admins -----------------------------------------------------------
select tests.save(40, array[tests.item('S-B', 2)]);
select tests.logout();
select tests.login('s-beto@test.dev');
select is_empty('select * from public.sales', 'a seller does not see other sales');
select is_empty('select * from public.sale_items', 'nor their items');
select is_empty('select * from public.sales_list', 'nor the list');
select tests.rejected($$select tests.save(40, array[tests.item('S-B', 1)])$$, 'sale_not_found', 'cannot save them');
select tests.rejected($$select tests.checkout(40, array[tests.item('S-B', 2)], 1000, tests.cash(1000))$$,
  'sale_not_found', 'nor check them out');
select tests.rejected($$select public.cancel_sale_draft(tests.sid(40))$$, 'sale_not_found', 'nor cancel them');
select tests.rejected($$select tests.checkout(30, array[tests.item('S-B', 1)], 500, tests.cash(500))$$,
  'sale_not_found', 'not even knowing a confirmed id');
select tests.rejected($$select public.cancel_sale_draft(gen_random_uuid())$$, 'sale_not_found', 'unknown sale');
select tests.save(41, array[tests.item('S-B', 1)]);
select is((select count(*)::int from public.sales), 1, 'a seller reads their own');
select is((select seller_name from public.sales_list), 's-beto', 'with their own name');
select tests.logout();

select tests.login('s-admin@test.dev');
select is((select count(*)::int from public.sales where id in (tests.sid(30), tests.sid(40), tests.sid(41))), 3,
  'an admin reads every sale');
select is((select seller_name from public.sales_list where id = tests.sid(40)), 's-ana', 'and every seller name');
select tests.logout();

-- The list is searched by number, customer snapshot and draft customer.
create function tests.found(p_term text) returns text language sql as $$
  select coalesce(string_agg(right(id::text, 2), ',' order by id), '') from public.sales_list
  where id in (tests.sid(30), tests.sid(31), tests.sid(42)) and search_text ilike '%' || p_term || '%'
$$;
grant execute on function tests.found(text) to authenticated;
select tests.login('s-ana@test.dev');
select tests.save(42, array[tests.item('S-CENT', 1)], null, 'c0570000-0000-4000-8000-000000000001');
select is(tests.found((select number::text || ' ' from public.sales_list where id = tests.sid(30))), '30',
  'a seller finds a sale by its number');
select is(tests.found('maria pena s-cust-1'), '30', 'a confirmed sale by the customer it was made to');
select is(tests.found('otro nombre'), '42', 'a draft by the current name of its customer');
select is(tests.found('consumidor final'), '31', 'and the final consumer sales');
select public.cancel_sale_draft(tests.sid(42));
select tests.logout();

select tests.login('s-admin@test.dev');
select lives_ok($$select tests.checkout(40, array[tests.item('S-B', 2)], 1000, tests.cash(1000))$$,
  'an admin checks out the draft of a seller');
select is((select seller_id from public.sales where id = tests.sid(40)), tests.uid('s-ana@test.dev'),
  'the seller stays the one who created it');
select is((select created_by from public.inventory_movements where sale_id = tests.sid(40)),
  tests.uid('s-admin@test.dev'), 'movements record who acted');

-- Cancel ----------------------------------------------------------------------
select is(tests.level('S-B'), '3/1', 'one unit is still in a draft');
select lives_ok($$select public.cancel_sale_draft(tests.sid(41))$$, 'an admin cancels the draft of a seller');
select is(tests.level('S-B'), '3/0', 'cancelling releases the units');
select is(tests.status(41), 'cancelled', 'the sale stays as cancelled');
select tests.rejected($$select public.cancel_sale_draft(tests.sid(41))$$, 'sale_not_draft', 'cancel only once');
select tests.logout();

select is_empty($$select l.variant_id from public.inventory_levels l
  join public.product_variants v on v.id = l.variant_id and v.sku like 'S-%'
  left join (select i.variant_id, sum(i.quantity) as held from public.sale_items i
    join public.sales s on s.id = i.sale_id and s.status = 'draft' group by i.variant_id) d
    on d.variant_id = l.variant_id
  where l.reserved <> coalesce(d.held, 0)$$, 'reserved equals the quantities in drafts');
select is_empty($$select l.variant_id from public.inventory_levels l
  join public.product_variants v on v.id = l.variant_id and v.sku like 'S-%'
  left join public.inventory_movements m on m.variant_id = l.variant_id
  group by l.variant_id, l.on_hand having l.on_hand <> coalesce(sum(m.quantity), 0)$$,
  'on hand equals the sum of movements');

-- A sold variant is archived, never deleted.
select public.cancel_sale_draft(tests.sid(10)) from (select tests.login('s-admin@test.dev')) x;
select tests.logout();
select private.move_stock(tests.vid('S-A'), 'adjustment', -8, 'Baja', tests.uid('s-admin@test.dev'));
select private.remove_variant(tests.vid('S-A'));
select is((select status::text from public.product_variants where sku = 'S-A'), 'archived',
  'a variant in a sale is archived');

select * from finish();
rollback;
