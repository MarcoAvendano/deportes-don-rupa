begin;
\ir helpers/setup.psql
select no_plan();

select tests.create_user('r-admin@test.dev', 'admin');
select tests.create_user('r-admin2@test.dev', 'admin');
select tests.create_user('r-ana@test.dev', 'seller');
select tests.create_user('r-beto@test.dev', 'seller');

-- Sales and returns have their own ranges of ids.
create function tests.sid(p_n int) returns uuid language sql immutable as $$
  select ('5a1e0000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;
create function tests.rid(p_n int) returns uuid language sql immutable as $$
  select ('4e700000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid
$$;

create function tests.variant(p_sku text, p_price int, p_stock int) returns uuid language plpgsql as $$
declare v_product uuid; v_variant uuid;
begin
  insert into public.products (name, sku) values ('Producto ' || p_sku, p_sku) returning id into v_product;
  insert into public.product_variants (product_id, sku, name, price_cents, position)
  values (v_product, p_sku, 'Única', p_price, 1) returning id into v_variant;
  perform private.move_stock(v_variant, 'adjustment', p_stock, 'Inicial', tests.uid('r-admin@test.dev'));
  return v_variant;
end $$;

create function tests.vid(p_sku text) returns uuid
language sql security definer as $$ select id from public.product_variants where sku = p_sku $$;

create function tests.item(p_sku text, p_quantity int) returns jsonb language sql as $$
  select jsonb_build_object('variant_id', tests.vid(p_sku), 'quantity', p_quantity, 'discount', null)
$$;

-- A confirmed cash sale paid with exactly its total.
create function tests.sell(p_n int, p_items jsonb[], p_total bigint, p_discount jsonb default null)
returns jsonb language sql as $$
  select public.checkout_sale(
    jsonb_build_object('id', tests.sid(p_n), 'customer_id', null, 'discount', p_discount, 'items', to_jsonb(p_items)),
    jsonb_build_object('method', 'cash', 'received_cents', p_total, 'reference', null), p_total)
$$;

-- The line of a sale for a variant.
create function tests.line(p_n int, p_sku text) returns uuid language sql security definer as $$
  select id from public.sale_items where sale_id = tests.sid(p_n) and variant_id = tests.vid(p_sku)
$$;

create function tests.back(p_n int, p_sku text, p_quantity numeric) returns jsonb language sql as $$
  select jsonb_build_object('sale_item_id', tests.line(p_n, p_sku), 'quantity', p_quantity)
$$;

create function tests.give_back(p_r int, p_n int, p_items jsonb[], p_reason text default 'Cambio de talla',
  p_method public.payment_method default 'cash')
returns jsonb language sql as $$
  select public.return_sale_items(tests.rid(p_r), tests.sid(p_n), to_jsonb(p_items), p_reason, p_method)
$$;

create function tests.void(p_r int, p_n int, p_reason text default 'Venta equivocada',
  p_method public.payment_method default 'cash')
returns jsonb language sql as $$
  select public.void_sale(tests.rid(p_r), tests.sid(p_n), p_reason, p_method)
$$;

create function tests.level(p_sku text) returns text language sql security definer as $$
  select on_hand || '/' || reserved from public.inventory_levels where variant_id = tests.vid(p_sku)
$$;

-- "status:refunded" of a sale, and its lines as "returned/quantity:refunded".
create function tests.sale(p_n int) returns text language sql security definer as $$
  select status || ':' || refunded_cents from public.sales where id = tests.sid(p_n)
$$;
create function tests.lines(p_n int) returns text language sql security definer as $$
  select string_agg(returned_quantity || '/' || quantity || ':' || refunded_cents, ' ' order by position)
  from public.sale_items where sale_id = tests.sid(p_n)
$$;

-- Everything a rejected call must leave alone.
create function tests.state() returns text language sql security definer as $$
  select concat_ws('|',
    (select string_agg(variant_id || ':' || on_hand || '/' || reserved, ',' order by variant_id)
       from public.inventory_levels),
    (select string_agg(s::text, ',' order by id) from public.sales s),
    (select string_agg(i::text, ',' order by id) from public.sale_items i),
    (select string_agg(r::text, ',' order by id) from public.sale_returns r),
    (select count(*) from public.sale_return_items),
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

grant execute on all functions in schema tests to anon, authenticated, service_role;

select tests.variant('R-A', 1000, 20);
select tests.variant('R-B', 500, 20);
select tests.variant('R-C', 333, 20);
select tests.variant('R-FREE', 700, 5);
select tests.variant('R-OLD', 100, 5);

-- Sale 1: 3 × R-A and 2 × R-B with 100 off the sale, so R-A nets 2925 and R-B 975.
-- Sale 2: 7 × R-C (2331) with 1000 off: 1331, which does not divide by 7.
select tests.login('r-ana@test.dev');
select tests.sell(1, array[tests.item('R-A', 3), tests.item('R-B', 2)], 3900, '{"type":"amount","value":100}');
select tests.sell(2, array[tests.item('R-C', 7)], 1331, '{"type":"amount","value":1000}');
select tests.sell(3, array[tests.item('R-FREE', 2)], 0, '{"type":"percent","value":10000}');
select tests.sell(4, array[tests.item('R-OLD', 2)], 200);
select tests.sell(5, array[tests.item('R-A', 2)], 2000);
select public.save_sale_draft(jsonb_build_object('id', tests.sid(9), 'customer_id', null, 'discount', null,
  'items', jsonb_build_array(tests.item('R-B', 1))));
select tests.logout();

-- Access ----------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.sale_returns', '42501', null, 'anonymous cannot read returns');
select throws_ok('select * from public.sale_return_items', '42501', null, 'nor their items');
select throws_ok($$select public.void_sale(gen_random_uuid(), gen_random_uuid(), 'x', 'cash')$$, '42501', null,
  'anonymous cannot void');
select throws_ok($$select public.return_sale_items(gen_random_uuid(), gen_random_uuid(), '[]', 'x', 'cash')$$,
  '42501', null, 'anonymous cannot return');
reset role;

select tests.login('r-ana@test.dev');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 1)])$$, 'not_authorized',
  'a seller cannot return, not even their own sale');
select tests.rejected($$select tests.void(1, 1)$$, 'not_authorized', 'nor void it');
select tests.logout();

-- Rejections ------------------------------------------------------------------
select tests.login('r-admin@test.dev');
select throws_ok($$insert into public.sale_returns default values$$, '42501', null, 'no direct return writes');
select throws_ok($$update public.sale_items set returned_quantity = 1$$, '42501', null, 'no direct item updates');
select tests.rejected($$select public.return_sale_items(null, tests.sid(1),
  jsonb_build_array(tests.back(1, 'R-A', 1)), 'x', 'cash')$$, 'invalid_payload', 'the id comes from the client');
select tests.rejected($$select public.void_sale(null, tests.sid(1), 'x', 'cash')$$, 'invalid_payload',
  'also for a void');
select tests.rejected($$select tests.give_back(1, 99, array[tests.back(1, 'R-A', 1)])$$, 'sale_not_found',
  'unknown sale');
select tests.rejected($$select tests.void(1, 99)$$, 'sale_not_found', 'unknown sale to void');
select tests.rejected($$select tests.give_back(1, 9, array[tests.back(9, 'R-B', 1)])$$, 'sale_not_confirmed',
  'a draft has nothing to return');
select tests.rejected($$select tests.void(1, 9)$$, 'sale_not_confirmed', 'nor to void');
select tests.rejected($$select tests.give_back(1, 1, '{}')$$, 'invalid_payload', 'a return needs items');
select tests.rejected($$select public.return_sale_items(tests.rid(1), tests.sid(1), '{}', 'x', 'cash')$$,
  'invalid_payload', 'items are a list');
select tests.rejected($$select tests.give_back(1, 1, array['1'::jsonb])$$, 'invalid_payload', 'of objects');
select tests.rejected($$select tests.give_back(1, 1, array['{"quantity":1}'::jsonb])$$, 'invalid_payload',
  'with their line');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 0)])$$, 'invalid_payload',
  'quantity zero');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 1.5)])$$, 'invalid_payload',
  'fractional quantity');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 1), tests.back(1, 'R-A', 1)])$$,
  'duplicate_item', 'one entry per line');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(5, 'R-A', 1)])$$, 'item_not_found',
  'a line of another sale');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 1), tests.back(1, 'R-B', 3)])$$,
  'excess_quantity', 'more than was sold');
select is(tests.detail($$select tests.give_back(1, 1, array[tests.back(1, 'R-B', 3)])$$)::jsonb,
  '{"name":"Producto R-B · Única","returnable":2}'::jsonb, 'the detail says what is left');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 1)], E' \n ')$$, 'invalid_reason',
  'blank reason');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 1)], null)$$, 'invalid_reason',
  'missing reason');
select tests.rejected($$select tests.void(1, 1, repeat('a', 201))$$, 'invalid_reason', 'reason too long');
select tests.rejected($$select tests.give_back(1, 1, array[tests.back(1, 'R-A', 1)], 'x', null)$$, 'invalid_payload',
  'the refund needs a method');
select tests.rejected($$select tests.void(1, 1, 'x', null)$$, 'invalid_payload', 'also to void');

-- Partial returns -------------------------------------------------------------
select is(tests.give_back(10, 1, array[tests.back(1, 'R-A', 1)], E'  Cambio de talla \n', 'transfer'),
  jsonb_build_object('id', tests.rid(10), 'refund_cents', 975), 'one of three units of a discounted line');
select is(tests.sale(1), 'confirmed:975', 'the sale stays confirmed');
select is(tests.lines(1), '1/3:975 0/2:0', 'the line counts what came back');
select is(tests.level('R-A'), '16/0', 'the unit is back in stock');
select results_eq($$select kind::text, sale_id, reason, refund_method::text, refund_cents, created_by, created_by_name
  from public.sale_returns where id = tests.rid(10)$$,
  $$values ('return', tests.sid(1), 'Cambio de talla', 'transfer', 975::bigint, tests.uid('r-admin@test.dev'), 'r-admin')$$,
  'the return records reason, method, amount and author');
select results_eq($$select sale_item_id, quantity, refund_cents from public.sale_return_items
  where return_id = tests.rid(10)$$,
  $$values (tests.line(1, 'R-A'), 1, 975::bigint)$$, 'and its lines');
select results_eq($$select type::text, quantity, on_hand_after, reason, sale_id, return_id, created_by
  from public.inventory_movements where return_id = tests.rid(10)$$,
  $$values ('return', 1, 16, 'Cambio de talla', tests.sid(1), tests.rid(10), tests.uid('r-admin@test.dev'))$$,
  'one return movement with the reason');

-- The same id again is the same return.
select is(tests.give_back(10, 1, array[tests.back(1, 'R-A', 1)], 'Cambio de talla', 'transfer'),
  jsonb_build_object('id', tests.rid(10), 'refund_cents', 975), 'a repeated id returns the stored result');
select tests.rejected($$select tests.give_back(10, 1, array[tests.back(1, 'R-A', 2)], 'Cambio de talla', 'transfer')$$, 'request_already_applied',
  'the same id with other units');
select tests.rejected($$select tests.give_back(10, 1, array[tests.back(1, 'R-A', 1), tests.back(1, 'R-B', 1)], 'Cambio de talla', 'transfer')$$,
  'request_already_applied', 'the same id with another line');
select tests.rejected($$select tests.give_back(10, 1, array[tests.back(1, 'R-A', 1)], 'Otro motivo', 'transfer')$$,
  'request_already_applied', 'the same id with another reason');
select tests.rejected($$select tests.give_back(10, 1, array[tests.back(1, 'R-A', 1)], 'Cambio de talla', 'cash')$$,
  'request_already_applied', 'the same id with another method');
select is(tests.lines(1), '1/3:975 0/2:0', 'without applying it again');
select is(tests.level('R-A'), '16/0', 'nor moving stock');
select tests.rejected($$select tests.give_back(10, 5, array[tests.back(5, 'R-A', 1)])$$, 'invalid_payload',
  'the same id for another sale');
select tests.rejected($$select tests.void(10, 1)$$, 'invalid_payload', 'or to void');
select tests.logout();
select tests.login('r-admin2@test.dev');
select tests.rejected($$select tests.give_back(10, 1, array[tests.back(1, 'R-A', 1)])$$, 'invalid_payload',
  'or from another author');
select tests.logout();
select tests.login('r-admin@test.dev');

-- Uneven rounding: 1331 over 7 units, returned as 1 + 2 + 3 + 1.
select is(tests.give_back(20, 2, array[tests.back(2, 'R-C', 1)]) ->> 'refund_cents', '190', 'floor of 1331/7');
select is(tests.give_back(21, 2, array[tests.back(2, 'R-C', 2)]) ->> 'refund_cents', '380', 'cumulative: 570 - 190');
select is(tests.give_back(22, 2, array[tests.back(2, 'R-C', 3)]) ->> 'refund_cents', '570', 'cumulative: 1140 - 570');
select tests.rejected($$select tests.give_back(23, 2, array[tests.back(2, 'R-C', 2)])$$, 'excess_quantity',
  'only one unit is left');
select is(tests.give_back(23, 2, array[tests.back(2, 'R-C', 1)]) ->> 'refund_cents', '191', 'the last unit takes the rest');
select is(tests.sale(2), 'confirmed:1331', 'returning everything refunds exactly what was paid and keeps it confirmed');
select is(tests.lines(2), '7/7:1331', 'every unit came back');
select is(tests.level('R-C'), '20/0', 'and is in stock');
select tests.rejected($$select tests.give_back(24, 2, array[tests.back(2, 'R-C', 1)])$$, 'excess_quantity',
  'nothing else can be returned');
select tests.rejected($$select tests.void(24, 2)$$, 'nothing_to_return', 'nor is there anything to void');

-- Void ------------------------------------------------------------------------
-- After the partial return of sale 1: 2 × R-A (1950) and 2 × R-B (975) remain.
select is(tests.void(30, 1, 'Venta equivocada', 'cash'),
  jsonb_build_object('id', tests.rid(30), 'refund_cents', 2925), 'a void refunds the remainder');
select is(tests.sale(1), 'voided:3900', 'the sale is voided and fully refunded');
select is(tests.lines(1), '3/3:2925 2/2:975', 'every unit came back');
select is(tests.level('R-A') || ' ' || tests.level('R-B'), '18/0 20/1', 'only the draft keeps its reservation');
select results_eq($$select type::text, quantity, reason from public.inventory_movements
  where return_id = tests.rid(30) order by quantity, id$$,
  $$values ('void', 2, 'Venta equivocada'), ('void', 2, 'Venta equivocada')$$, 'one void movement per remaining line');
select results_eq($$select kind::text, refund_cents from public.sale_returns where id = tests.rid(30)$$,
  $$values ('void', 2925::bigint)$$, 'the void is stored with the returns');
select isnt((select voided_at from public.sales where id = tests.sid(1)), null, 'with its date');
select is(tests.void(30, 1, 'Venta equivocada', 'cash') ->> 'refund_cents', '2925',
  'a repeated void returns the stored result');
select tests.rejected($$select tests.void(30, 1, 'Otro motivo', 'cash')$$, 'request_already_applied',
  'the same id with another reason is not a repeat');
select tests.rejected($$select tests.void(31, 1)$$, 'sale_not_confirmed', 'a voided sale cannot be voided again');
select tests.rejected($$select tests.give_back(31, 1, array[tests.back(1, 'R-A', 1)])$$, 'sale_not_confirmed',
  'nor returned');
select is(tests.give_back(10, 1, array[tests.back(1, 'R-A', 1)], 'Cambio de talla', 'transfer') ->> 'refund_cents', '975',
  'an earlier return still answers its retry');

-- Free sales and archived variants --------------------------------------------
select is(tests.give_back(40, 3, array[tests.back(3, 'R-FREE', 1)]) ->> 'refund_cents', '0', 'a free unit refunds nothing');
select is(tests.level('R-FREE'), '4/0', 'but returns to stock');
select is(tests.void(41, 3) ->> 'refund_cents', '0', 'voiding a free sale');
select is(tests.sale(3) || ' ' || tests.level('R-FREE'), 'voided:0 5/0', 'returns the rest');

select tests.logout();
update public.product_variants set status = 'archived' where sku = 'R-OLD';
select tests.login('r-admin@test.dev');
select is(tests.give_back(42, 4, array[tests.back(4, 'R-OLD', 1)]) ->> 'refund_cents', '100',
  'an archived variant can be returned');
select is(tests.level('R-OLD'), '4/0', 'into its stock');

-- The list --------------------------------------------------------------------
select results_eq($$select id, refunded_cents, has_returns, fully_returned from public.sales_list
  where id in (tests.sid(1), tests.sid(2), tests.sid(3), tests.sid(4), tests.sid(5)) order by id$$,
  $$values (tests.sid(1), 3900::bigint, true, true), (tests.sid(2), 1331::bigint, true, true),
    (tests.sid(3), 0::bigint, true, true), (tests.sid(4), 100::bigint, true, false),
    (tests.sid(5), 0::bigint, false, false)$$, 'the list says what was refunded and returned');
select is((select count(*)::int from public.sale_returns where id::text like '4e70%'), 9, 'an admin reads every return');
select tests.logout();

-- Sellers ---------------------------------------------------------------------
select tests.login('r-ana@test.dev');
select is((select count(*)::int from public.sale_returns), 9, 'a seller reads the returns of their sales');
select is((select count(*)::int from public.sale_return_items), 10, 'with their lines');
select is((select created_by_name from public.sale_returns where id = tests.rid(10)), 'r-admin',
  'and who did them');
select tests.logout();
select tests.login('r-beto@test.dev');
select is_empty('select * from public.sale_returns', 'another seller reads none');
select is_empty('select * from public.sale_return_items', 'nor their lines');
select tests.logout();

-- The ledger ------------------------------------------------------------------
select throws_ok($$update public.sale_returns set refund_cents = 0$$, 'P0001', 'returns_append_only',
  'even postgres cannot update returns');
select throws_ok($$delete from public.sale_return_items$$, 'P0001', 'returns_append_only', 'nor delete their lines');
select throws_ok($$truncate public.sale_returns cascade$$, 'P0001', null, 'nor truncate them');
select throws_ok($$update public.sale_items set returned_quantity = quantity + 1 where sale_id = tests.sid(5)$$,
  '23514', null, 'no more units back than sold');
select throws_ok($$update public.sale_items set refunded_cents = net_cents + 1 where sale_id = tests.sid(5)$$,
  '23514', null, 'no more refunded than paid');
select throws_ok($$update public.sales set status = 'voided' where id = tests.sid(5)$$, '23514', null,
  'a voided sale has its date');

select is_empty($$select s.id from public.sales s
  where s.id::text like '5a1e%' and (s.refunded_cents > s.total_cents
    or s.refunded_cents <> (select coalesce(sum(r.refund_cents), 0) from public.sale_returns r where r.sale_id = s.id)
    or s.refunded_cents <> (select coalesce(sum(i.refunded_cents), 0) from public.sale_items i where i.sale_id = s.id))$$,
  'the refunds of a sale, its returns and its lines agree');
select is_empty($$select l.variant_id from public.inventory_levels l
  join public.product_variants v on v.id = l.variant_id and v.sku like 'R-%'
  left join public.inventory_movements m on m.variant_id = l.variant_id
  group by l.variant_id, l.on_hand having l.on_hand <> coalesce(sum(m.quantity), 0)$$,
  'on hand equals the sum of movements');

-- Adjustments are safe to retry -----------------------------------------------
create function tests.adjust(p_r int, p_sku text, p_mode text, p_quantity int) returns int language sql as $$
  select public.adjust_stock(tests.vid(p_sku), p_mode, p_quantity, 'Motivo', tests.rid(p_r))
$$;
create function tests.moves(p_sku text) returns bigint language sql security definer as $$
  select count(*) from public.inventory_movements where variant_id = tests.vid(p_sku)
$$;
grant execute on function tests.adjust(int, text, text, int), tests.moves(text) to authenticated;

select tests.login('r-admin@test.dev');
select is(tests.adjust(100, 'R-B', 'increase', 5), 25, 'an adjustment');
select is(tests.adjust(101, 'R-B', 'decrease', 2), 23, 'another one');
select is(tests.adjust(100, 'R-B', 'increase', 5), 25, 'a repeat returns the original result');
select is(tests.level('R-B') || ' ' || tests.moves('R-B'), '23/1 5', 'without a new movement');
select is(tests.adjust(102, 'R-B', 'count', 30), 30, 'a count');
select is(tests.adjust(102, 'R-B', 'count', 30), 30, 'repeated, is not "no change"');
select throws_ok($$select tests.adjust(100, 'R-B', 'increase', 6)$$, 'P0001', 'request_already_applied',
  'the same id with another quantity');
select throws_ok($$select tests.adjust(100, 'R-B', 'decrease', 5)$$, 'P0001', 'request_already_applied',
  'the same id with another mode');
select throws_ok($$select tests.adjust(102, 'R-B', 'count', 31)$$, 'P0001', 'request_already_applied',
  'the same id with another count');
select throws_ok($$select public.adjust_stock(tests.vid('R-B'), 'increase', 5, 'Otro', tests.rid(100))$$, 'P0001',
  'request_already_applied', 'the same id with another reason');
select is(tests.level('R-B') || ' ' || tests.moves('R-B'), '30/1 6', 'none of them changes the stock');
select throws_ok($$select tests.adjust(100, 'R-A', 'increase', 5)$$, 'P0001', 'invalid_adjustment',
  'the same id with another variant');
select throws_ok($$select public.adjust_stock(tests.vid('R-A'), 'increase', 1, 'x', null)$$, 'P0001',
  'invalid_adjustment', 'the id is required');
select throws_ok($$select tests.adjust(103, 'R-B', 'decrease', 30)$$, 'P0001', 'insufficient_stock',
  'a rejected adjustment');
select is(tests.adjust(103, 'R-B', 'decrease', 1), 29, 'keeps its id free');
select tests.logout();
select tests.login('r-admin2@test.dev');
select throws_ok($$select tests.adjust(100, 'R-B', 'increase', 5)$$, 'P0001', 'invalid_adjustment',
  'the same id from another author');
select tests.logout();
select is((select count(*)::int from pg_proc where proname = 'adjust_stock'), 1, 'the old signature is gone');

select * from finish();
rollback;
