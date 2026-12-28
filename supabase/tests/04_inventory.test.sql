begin;
\ir helpers/setup.psql
select plan(67);

select tests.create_user('admin@test.dev', 'admin');
select tests.create_user('seller@test.dev', 'seller');

create function tests.variant(p_sku text, p_name text default 'Única', p_values text[] default '{}',
  p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('sku', p_sku, 'name', p_name, 'price_cents', 1000, 'cost_cents', 600,
    'status', 'active', 'option_values', to_jsonb(p_values), 'images', '[]'::jsonb) || p_extra
$$;

-- A product whose options are one "Talla" per variant of `p_skus`; values are the SKUs.
create function tests.product(p_name text, p_sku text, p_skus text[], p_extra jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object('name', p_name, 'sku', p_sku, 'description', '', 'status', 'active',
    'images', '[]'::jsonb,
    'options', jsonb_build_array(jsonb_build_object('name', 'Talla', 'values', to_jsonb(p_skus))),
    'variants', (select jsonb_agg(tests.variant(s, s, array[s],
        coalesce((select jsonb_build_object('id', id) from public.product_variants where sku = s), '{}'))
        order by n) from unnest(p_skus) with ordinality as u (s, n))) || p_extra
$$;

create function tests.variant_id(p_sku text) returns uuid
language sql security definer as $$ select id from public.product_variants where sku = p_sku $$;

create function tests.adjust(p_sku text, p_mode text, p_quantity int, p_reason text default 'Motivo') returns int
language sql as $$
  select public.adjust_stock(tests.variant_id(p_sku), p_mode, p_quantity, p_reason, gen_random_uuid())
$$;

create function tests.level(p_sku text) returns text language sql security definer as $$
  select on_hand || '/' || reserved from public.inventory_levels where variant_id = tests.variant_id(p_sku)
$$;

create function tests.history(p_sku text) returns bigint language sql security definer as $$
  select count(*) from public.inventory_movements where variant_id = tests.variant_id(p_sku)
$$;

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
grant usage on schema tests to service_role;

-- Levels ----------------------------------------------------------------------
select tests.login('admin@test.dev');
select public.save_product(tests.product('Zapato Ñandú', 'I-P', array['I-1', 'I-2', 'I-3', 'I-4']));
select tests.logout();

select is(tests.level('I-1'), '0/0', 'a new variant gets an empty level');
select is_empty($$select 1 from public.product_variants v
  left join public.inventory_levels l on l.variant_id = v.id where l.variant_id is null$$,
  'every variant has a level, including the ones that existed before');
select throws_ok($$update public.inventory_levels set reserved = -1 where variant_id = tests.variant_id('I-1')$$,
  '23514', null, 'reserved is not negative');
select throws_ok($$update public.inventory_levels set reserved = 1 where variant_id = tests.variant_id('I-1')$$,
  '23514', null, 'reserved never exceeds on hand');

-- Access ----------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.inventory_levels', '42501', null, 'anonymous cannot read levels');
select throws_ok('select * from public.inventory_movements', '42501', null, 'anonymous cannot read movements');
select throws_ok('select * from public.variant_catalog', '42501', null, 'anonymous cannot read the catalog');
select throws_ok($$select public.adjust_stock(gen_random_uuid(), 'increase', 1, 'x', gen_random_uuid())$$, '42501', null,
  'anonymous cannot adjust');
reset role;

set local role service_role;
select throws_ok($$update public.inventory_levels set on_hand = 5$$, '42501', null,
  'not even the service role changes stock without a movement');
select throws_ok($$insert into public.inventory_movements (variant_id, type, quantity, on_hand_after, created_by)
  values (tests.variant_id('I-1'), 'adjustment', 1, 1, tests.uid('admin@test.dev'))$$, '42501', null,
  'nor writes movements by hand');
reset role;

select tests.login('admin@test.dev');
select throws_ok($$update public.inventory_levels set on_hand = 5$$, '42501', null, 'no direct level writes');
select throws_ok($$delete from public.inventory_movements$$, '42501', null, 'no direct movement writes');
select throws_ok($$select private.move_stock(tests.variant_id('I-1'), 'adjustment', 1, 'x', auth.uid())$$,
  '42501', null, 'move_stock is internal');

-- Adjustments -----------------------------------------------------------------
select is(tests.adjust('I-1', 'increase', 10, E'  Compra inicial \n'), 10, 'increase returns the new on hand');
select is(tests.level('I-1'), '10/0', 'and updates the level');
select results_eq($$select type::text, quantity, on_hand_after, reason, created_by
  from public.inventory_movements where variant_id = tests.variant_id('I-1')$$,
  $$values ('adjustment', 10, 10, 'Compra inicial', tests.uid('admin@test.dev'))$$,
  'the movement records type, quantity, result, trimmed reason and author');
select is(tests.adjust('I-1', 'decrease', 3), 7, 'decrease subtracts');
select is(tests.adjust('I-1', 'count', 12), 12, 'count sets the counted quantity');
select is(tests.adjust('I-1', 'count', 5), 5, 'count can lower it');
select results_eq($$select quantity, on_hand_after from public.inventory_movements
  where variant_id = tests.variant_id('I-1') order by id$$,
  $$values (10, 10), (-3, 7), (5, 12), (-7, 5)$$, 'quantities are signed differences');
select is(tests.adjust('I-2', 'increase', 1000000, repeat('a', 200)), 1000000, 'the limits are inclusive');
select is(tests.adjust('I-2', 'count', 0), 0, 'a count of zero empties the stock');

-- Rejections ------------------------------------------------------------------
select throws_ok($$select tests.adjust('I-1', 'increase', 0)$$, 'P0001', 'invalid_adjustment', 'increase zero');
select throws_ok($$select tests.adjust('I-1', 'increase', -1)$$, 'P0001', 'invalid_adjustment', 'increase negative');
select throws_ok($$select tests.adjust('I-1', 'decrease', 0)$$, 'P0001', 'invalid_adjustment', 'decrease zero');
select throws_ok($$select tests.adjust('I-1', 'decrease', -1)$$, 'P0001', 'invalid_adjustment', 'decrease negative');
select throws_ok($$select tests.adjust('I-1', 'count', -1)$$, 'P0001', 'invalid_adjustment', 'negative count');
select throws_ok($$select tests.adjust('I-1', 'increase', 1000001)$$, 'P0001', 'invalid_adjustment', 'too large');
select throws_ok($$select tests.adjust('I-1', 'count', 1000001)$$, 'P0001', 'invalid_adjustment', 'count too large');
select throws_ok($$select tests.adjust('I-1', 'other', 1)$$, 'P0001', 'invalid_adjustment', 'unknown mode');
select throws_ok($$select tests.adjust('I-1', null, 1)$$, 'P0001', 'invalid_adjustment', 'missing mode');
select throws_ok($$select tests.adjust('I-1', 'increase', null)$$, 'P0001', 'invalid_adjustment', 'missing quantity');
select throws_ok($$select tests.adjust('I-1', 'increase', 1, null)$$, 'P0001', 'invalid_adjustment', 'missing reason');
select throws_ok($$select tests.adjust('I-1', 'increase', 1, E' \n ')$$, 'P0001', 'invalid_adjustment', 'blank reason');
select throws_ok($$select tests.adjust('I-1', 'increase', 1, repeat('a', 201))$$,
  'P0001', 'invalid_adjustment', 'reason too long');
select is(tests.detail($$select tests.adjust('I-1', 'increase', 1, '')$$), 'reason', 'the detail names the input');
select throws_ok($$select public.adjust_stock(gen_random_uuid(), 'increase', 1, 'x', gen_random_uuid())$$,
  'P0001', 'variant_not_found', 'unknown variant');
select throws_ok($$select tests.adjust('I-1', 'count', 5)$$, 'P0001', 'no_change', 'count equal to on hand');
select throws_ok($$select tests.adjust('I-2', 'count', 0)$$, 'P0001', 'no_change', 'count zero on empty stock');

select tests.logout();
update public.inventory_levels set reserved = 2 where variant_id = tests.variant_id('I-1');
select tests.login('admin@test.dev');
select throws_ok($$select tests.adjust('I-1', 'decrease', 4)$$, 'P0001', 'insufficient_stock',
  'a decrease cannot take reserved units');
select is(tests.detail($$select tests.adjust('I-1', 'decrease', 4)$$), '3', 'the detail is the units available');
select throws_ok($$select tests.adjust('I-1', 'count', 1)$$, 'P0001', 'insufficient_stock',
  'a count cannot go below reserved');
select is(tests.level('I-1'), '5/2', 'rejected adjustments leave the level');
select is(tests.history('I-1'), 4::bigint, 'and the history unchanged');
select is(tests.adjust('I-1', 'decrease', 3), 2, 'available units can all leave');

-- Sellers ---------------------------------------------------------------------
select tests.logout();
select tests.login('seller@test.dev');
select is((select on_hand from public.inventory_levels where variant_id = tests.variant_id('I-1')), 2,
  'a seller reads levels');
select is((select available from public.variant_catalog where sku = 'I-1'), 0, 'and the catalog');
select is_empty('select * from public.inventory_movements', 'a seller cannot read movements');
select is_empty('select * from public.movement_history', 'nor the history view');
select throws_ok($$select tests.adjust('I-1', 'increase', 1)$$, '42501', 'not_authorized', 'a seller cannot adjust');
select tests.logout();

-- The ledger ------------------------------------------------------------------
select throws_ok($$update public.inventory_movements set quantity = 1$$, 'P0001', 'movements_append_only',
  'even postgres cannot update movements');
select throws_ok($$delete from public.inventory_movements$$, 'P0001', 'movements_append_only', 'nor delete them');
select throws_ok($$truncate public.inventory_movements$$, 'P0001', 'movements_append_only', 'nor truncate them');
select is_empty($$select l.variant_id from public.inventory_levels l
  join public.product_variants v on v.id = l.variant_id and v.sku like 'I-%'
  left join public.inventory_movements m on m.variant_id = l.variant_id
  group by l.variant_id, l.on_hand having l.on_hand <> coalesce(sum(m.quantity), 0)$$,
  'on hand equals the sum of movements');

-- Catalog ---------------------------------------------------------------------
select results_eq($$select product_name, variant_name, sku, price_cents, product_status::text, variant_status::text,
    on_hand, reserved, available, image_path, search_text from public.variant_catalog where sku = 'I-1'$$,
  $$values ('Zapato Ñandú', 'I-1', 'I-1', 1000, 'active', 'active', 2, 2, 0, null::text,
    'zapato nandu i-p i-1 i-1')$$, 'the catalog joins product, variant and stock');
insert into public.product_images (product_id, path, position)
  select product_id, 'products/00000000-0000-0000-0000-000000000001.png', 1
  from public.product_variants where sku = 'I-1';
select is((select image_path from public.variant_catalog where sku = 'I-2'),
  'products/00000000-0000-0000-0000-000000000001.png', 'the product image is the fallback');
insert into public.product_images (product_id, variant_id, path, position)
  select product_id, id, 'products/00000000-0000-0000-0000-000000000002.png', 1
  from public.product_variants where sku = 'I-1';
select is((select image_path from public.variant_catalog where sku = 'I-1'),
  'products/00000000-0000-0000-0000-000000000002.png', 'the variant image comes first');
select results_eq($$select product_name, variant_name, sku, author_name, quantity from public.movement_history
  where variant_id = tests.variant_id('I-1') order by id limit 1$$,
  $$values ('Zapato Ñandú', 'I-1', 'I-1', 'admin', 10)$$, 'the history view names product, variant and author');

-- The seam with save_product --------------------------------------------------
create temp table ids on commit drop as
  select sku, id, product_id from public.product_variants where sku like 'I-%';
grant select on ids to authenticated;
update public.inventory_levels set reserved = 0 where variant_id = tests.variant_id('I-1');

create function tests.save(p_skus text[]) returns jsonb language sql as $$
  select public.save_product(tests.product('Zapato Ñandú', 'I-P', p_skus,
    (select jsonb_build_object('id', id, 'version', updated_at) from public.products where sku = 'I-P')))
$$;
grant execute on function tests.save(text[]) to authenticated;

select tests.login('admin@test.dev');
select throws_ok($$select tests.save(array['I-2', 'I-3', 'I-4'])$$, 'P0001', 'variant_has_stock',
  'a variant with stock cannot be removed');
select is(tests.detail($$select tests.save(array['I-2', 'I-3', 'I-4'])$$), 'I-1', 'the detail is its name');
select is(tests.level('I-1'), '2/0', 'and nothing changes');
select tests.logout();

-- Reserved units alone cannot exist without stock, so this has both.
update public.inventory_levels set reserved = 2 where variant_id = tests.variant_id('I-1');
select tests.login('admin@test.dev');
select throws_ok($$select tests.save(array['I-2', 'I-3', 'I-4'])$$, 'P0001', 'variant_has_stock',
  'nor one with reserved units');
select tests.logout();
update public.inventory_levels set reserved = 0 where variant_id = tests.variant_id('I-1');

select tests.login('admin@test.dev');
select tests.adjust('I-1', 'count', 0);
select lives_ok($$select tests.save(array['I-2', 'I-4'])$$, 'empty variants can be removed');
select is((select status::text from public.product_variants where id = (select id from ids where sku = 'I-1')),
  'archived', 'a variant with movements is archived');
select is((select count(*)::int from public.inventory_movements
  where variant_id = (select id from ids where sku = 'I-1')), 6, 'and keeps its history');
select is((select count(*)::int from public.product_variants where id = (select id from ids where sku = 'I-3')), 0,
  'a variant never moved is deleted');
select is((select count(*)::int from public.inventory_levels where variant_id = (select id from ids where sku = 'I-3')),
  0, 'with its level');
select tests.logout();

select * from finish();
rollback;
