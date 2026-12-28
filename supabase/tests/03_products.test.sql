begin;
\ir helpers/setup.psql
select plan(72);

select tests.create_user('admin@test.dev', 'admin');
select tests.create_user('seller@test.dev', 'seller');

-- Builders for `save_product` payloads.
create function tests.variant(p_sku text, p_values text[] default '{}', p_extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object(
    'sku', p_sku, 'name', coalesce(nullif(array_to_string(p_values, ' / '), ''), 'Única'),
    'price_cents', 1000, 'cost_cents', 600, 'status', 'active',
    'option_values', to_jsonb(p_values), 'images', '[]'::jsonb) || p_extra
$$;

create function tests.option(p_name text, variadic p_values text[]) returns jsonb
language sql as $$
  select jsonb_build_object('name', p_name, 'values', to_jsonb(p_values))
$$;

create function tests.product(p_sku text, p_variants jsonb[], p_options jsonb[] default '{}', p_extra jsonb default '{}')
returns jsonb language sql as $$
  select jsonb_build_object(
    'name', 'Producto ' || p_sku, 'sku', p_sku, 'description', '', 'status', 'active',
    'images', '[]'::jsonb, 'options', to_jsonb(p_options), 'variants', to_jsonb(p_variants),
    -- What an editor that just loaded the product would send.
    'version', (select updated_at from public.products where id = (p_extra ->> 'id')::uuid)) || p_extra
$$;

create function tests.product_id(p_sku text) returns uuid
language sql as $$ select id from public.products where sku = p_sku $$;
create function tests.variant_id(p_sku text) returns uuid
language sql as $$ select id from public.product_variants where sku = p_sku $$;
create function tests.image(p_number int) returns text
language sql as $$ select format('products/00000000-0000-0000-0000-%s.png', lpad(p_number::text, 12, '0')) $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Access ---------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.products', '42501', null, 'anonymous visitors cannot read products');
select throws_ok($$select public.save_product('{}')$$, '42501', null, 'anonymous visitors cannot save products');
reset role;

select tests.login('seller@test.dev');
select throws_ok($$select public.save_product(tests.product('T-SELL', array[tests.variant('T-SELL')]))$$,
  '42501', 'not_authorized', 'a seller cannot save products');
select tests.logout();

-- Default variant ------------------------------------------------------------
select tests.login('admin@test.dev');
select lives_ok($$select public.save_product(tests.product('  T-Base  ', array[tests.variant(' T-Base ')], '{}',
  '{"name": "  Balón Ñandú ", "description": "   "}'))$$, 'an admin saves a product without options');
select results_eq($$select name, sku, description, search_text from public.products where sku = 'T-Base'$$,
  $$values ('Balón Ñandú', 'T-Base', null::text, 'balon nandu t-base')$$,
  'text is trimmed, an empty description is null and the search text is normalized');
select results_eq($$select v.sku, v.name, v.price_cents, c.cost_cents from public.product_variants v
  join public.variant_costs c on c.variant_id = v.id where v.product_id = tests.product_id('T-Base')$$,
  $$values ('T-Base', 'Única', 1000, 600)$$, 'the default variant may reuse the product SKU');
select throws_ok($$insert into public.products (name, sku) values ('x', 'x')$$, '42501', null, 'no direct inserts');
select throws_ok($$update public.product_variants set price_cents = 1$$, '42501', null, 'no direct updates');
select throws_ok($$delete from public.variant_costs$$, '42501', null, 'no direct deletes');
select tests.logout();

select tests.login('seller@test.dev');
select ok((select count(*) > 0 from public.product_variants), 'a seller reads products and variants');
select is_empty('select * from public.variant_costs', 'a seller cannot read costs');
select tests.logout();

-- Payload rules --------------------------------------------------------------
select tests.login('admin@test.dev');
select throws_ok($$select public.save_product(tests.product('T-BASE', array[tests.variant('T-other')]))$$,
  'P0001', 'duplicate_product_sku', 'product SKUs are unique ignoring case');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('t-base')]))$$,
  'P0001', 'duplicate_variant_sku', 'variant SKUs are unique ignoring case');
select throws_ok($$select public.save_product(tests.product('T-2',
  array[tests.variant('T-2-A', '{A}'), tests.variant('t-2-a', '{B}')], array[tests.option('Talla', 'A', 'B')]))$$,
  'P0001', 'duplicate_variant_sku', 'a payload cannot repeat a SKU');
select throws_ok($$select public.save_product(tests.product('T-2',
  array[tests.variant('T-2-A', '{A}'), tests.variant('T-2-B', '{a}')], array[tests.option('Talla', 'A')]))$$,
  'P0001', 'duplicate_variant_combination', 'combinations are unique ignoring case');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2-A'), tests.variant('T-2-B')]))$$,
  'P0001', 'invalid_variant', 'without options there is exactly one variant');
select throws_ok($$select public.save_product(tests.product('T-2', '{}'))$$,
  'P0001', 'invalid_payload', 'a product needs a variant');
select throws_ok($$select public.save_product(tests.product('T-2',
  array(select tests.variant('T-2-' || n, array[n::text]) from generate_series(1, 101) n),
  array[jsonb_build_object('name', 'N', 'values', (select jsonb_agg(n::text) from generate_series(1, 101) n))]))$$,
  'P0001', 'invalid_payload', 'at most 100 variants');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2-A', '{a,b,c,d}')],
  array[tests.option('1', 'a'), tests.option('2', 'b'), tests.option('3', 'c'), tests.option('4', 'd')]))$$,
  'P0001', 'invalid_payload', 'at most three options');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2-A', '{A}')],
  array[tests.option('Talla', 'A'), tests.option('talla', 'B')]))$$,
  'P0001', 'invalid_payload', 'option names are unique ignoring case');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2-A', '{A}')],
  array[tests.option('Talla', 'A', 'a')]))$$, 'P0001', 'invalid_payload', 'option values are unique ignoring case');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2-A', '{Z}')],
  array[tests.option('Talla', 'A')]))$$, 'P0001', 'invalid_variant', 'a value must belong to its option');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2-A')],
  array[tests.option('Talla', 'A')]))$$, 'P0001', 'invalid_variant', 'a variant has one value per option');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2', '{}',
  jsonb_build_object('id', tests.variant_id('T-Base')))]))$$,
  'P0001', 'invalid_variant', 'a variant of another product is rejected');
select throws_ok($$select public.save_product(tests.product('T-Base', array[tests.variant('T-Base')], '{}',
  jsonb_build_object('id', (select id from public.products where sku = 'T-Base'), 'version', now() - interval '1 day')))$$,
  'P0001', 'product_changed', 'saving over a newer version is rejected');
select throws_ok($$select public.save_product(tests.product('T-Base', array[tests.variant('T-Base')], '{}',
  jsonb_build_object('id', (select id from public.products where sku = 'T-Base'), 'version', null)))$$,
  'P0001', 'product_changed', 'an update must say which version it started from');
select lives_ok($$select public.save_product(tests.product('T-Base', array[tests.variant('T-Base')], '{}',
  (select jsonb_build_object('id', id, 'version', updated_at) from public.products where sku = 'T-Base')))$$,
  'saving over the version that was read succeeds');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2')], '{}',
  jsonb_build_object('id', gen_random_uuid())))$$, 'P0001', 'product_not_found', 'an unknown product id is rejected');
select throws_ok($$select public.save_product(tests.product('T-2',
  array[tests.variant('T-2', '{}', '{"price_cents": -1}')]))$$, 'P0001', 'invalid_payload', 'prices are not negative');
select throws_ok($$select public.save_product(tests.product('T-2',
  array[tests.variant('T-2', '{}', '{"cost_cents": 1000000000}')]))$$, 'P0001', 'invalid_payload', 'costs have a maximum');
select throws_ok($$select public.save_product(tests.product('T-2',
  array[tests.variant('T-2', '{}', '{"price_cents": 1.5}')]))$$, 'P0001', 'invalid_payload', 'money is whole cents');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2')], '{}',
  jsonb_build_object('images', jsonb_build_array(tests.image(1), tests.image(2), tests.image(3)))))$$,
  'P0001', 'invalid_payload', 'at most two images per product');
select throws_ok($$select public.save_product(tests.product('T-2', array[tests.variant('T-2')], '{}',
  '{"images": ["../secret.svg"]}'))$$, 'P0001', 'invalid_payload', 'image paths are checked');
select throws_ok($$select public.save_product('[]')$$, 'P0001', 'invalid_payload', 'the payload is an object');
select is((select count(*)::int from public.products where sku like 'T-2%'), 0,
  'a failing save leaves nothing half-written');

-- Options and edits ----------------------------------------------------------
select lives_ok($$select public.save_product(tests.product('T-Base',
  array[tests.variant('T-31', '{31}'), tests.variant('T-32', '{32}')], array[tests.option('Talla', '31', '32')],
  jsonb_build_object('id', tests.product_id('T-Base'))))$$,
  'options are generated on a product that only had the default variant');
select is((select string_agg(sku, ',' order by position) from public.product_variants
  where product_id = tests.product_id('T-Base')), 'T-31,T-32', 'the unused default variant is deleted');

create temp table ids on commit drop as
  select sku, id from public.product_variants where product_id = tests.product_id('T-Base');

select lives_ok($$select public.save_product(tests.product('T-Base',
  array[
    tests.variant('T-32', '{32}', jsonb_build_object('id', tests.variant_id('T-31'), 'price_cents', 1500)),
    tests.variant('T-31', '{31}', jsonb_build_object('id', tests.variant_id('T-32')))
  ], array[tests.option('Talla', '31', '32')], jsonb_build_object('id', tests.product_id('T-Base'))))$$,
  'an edit can swap SKUs between variants');
select results_eq($$select v.id from public.product_variants v where product_id = tests.product_id('T-Base')
  order by position$$, $$select id from ids order by sku$$, 'an edit keeps variant ids');
select throws_ok($$select public.save_product(tests.product('T-Base',
  array[tests.variant('T-new', '{31}'), tests.variant('t-base-x', '{99}')], array[tests.option('Talla', '31')],
  jsonb_build_object('id', tests.product_id('T-Base'), 'name', 'Changed')))$$,
  'P0001', 'invalid_variant', 'a failing edit is rejected');
select is((select name from public.products where sku = 'T-Base'), 'Producto T-Base', 'and changes nothing');

-- Removal, archive and restore -----------------------------------------------
select tests.logout();
create table tests.history (variant_id uuid not null references public.product_variants (id));
insert into tests.history values (tests.variant_id('T-31'));
select tests.login('admin@test.dev');

create temp table archived on commit drop as select tests.variant_id('T-31') as id;

select lives_ok($$select public.save_product(tests.product('T-Base', array[tests.variant('T-ONE')], '{}',
  jsonb_build_object('id', tests.product_id('T-Base'))))$$, 'every option can be removed');
select is((select status::text from public.product_variants where id = (select id from archived)), 'archived',
  'a referenced variant is archived');
select is((select count(*)::int from public.product_variants where id in (select id from ids)), 1,
  'an unreferenced variant is deleted');
select lives_ok($$select public.save_product(tests.product('T-Base',
  array[tests.variant('T-ONE-31', '{31}')], array[tests.option('Talla', '31')],
  jsonb_build_object('id', tests.product_id('T-Base'))))$$, 'an archived variant does not block recombining options');
select is((select status::text from public.product_variants where id = (select id from archived)), 'archived',
  'an archived variant that is not in the payload stays as it is');
select throws_ok($$select public.save_product(tests.product('T-3', array[tests.variant('t-31')]))$$,
  'P0001', 'duplicate_variant_sku', 'another product cannot take an archived SKU');
select lives_ok($$select public.save_product(tests.product('T-Base',
  array[tests.variant('t-31', '{31}')], array[tests.option('Talla', '31')],
  jsonb_build_object('id', tests.product_id('T-Base'))))$$, 'a new variant with an archived SKU is saved');
select results_eq($$select id, status::text from public.product_variants
  where product_id = tests.product_id('T-Base') and status <> 'archived'$$,
  $$select id, 'active' from archived$$, 'and restores the archived row');
select lives_ok($$select public.save_product(tests.product('T-Base',
  array[tests.variant('T-31', '{31}')], array[tests.option('Talla', '31')],
  jsonb_build_object('id', tests.product_id('T-Base'))))$$,
  'a referenced variant removed and added again in one save is accepted');
select is(tests.variant_id('T-31'), (select id from archived), 'and keeps its row');

-- Images ---------------------------------------------------------------------
select lives_ok($$select public.save_product(tests.product('T-IMG',
  array[tests.variant('T-IMG', '{}', jsonb_build_object('images', jsonb_build_array(tests.image(3))))], '{}',
  jsonb_build_object('images', jsonb_build_array(tests.image(1), tests.image(2)))))$$,
  'images are saved for the product and the variant');
select results_eq($$select variant_id is null, position::int, path from public.product_images
  where product_id = tests.product_id('T-IMG') order by path$$,
  $$values (true, 1, tests.image(1)), (true, 2, tests.image(2)), (false, 1, tests.image(3))$$,
  'in payload order');
select is((select public.save_product(tests.product('T-IMG',
  array[tests.variant('T-IMG', '{}', jsonb_build_object('id', tests.variant_id('T-IMG')))], '{}',
  jsonb_build_object('id', tests.product_id('T-IMG'), 'images', jsonb_build_array(tests.image(2)))))
    -> 'removed_image_paths'),
  jsonb_build_array(tests.image(1), tests.image(3)), 'replaced files are reported for removal');

-- Storage --------------------------------------------------------------------
select tests.logout();

select results_eq($$select public, file_size_limit, allowed_mime_types from storage.buckets
  where id = 'product-images'$$,
  $$values (true, 5242880::bigint, array['image/png', 'image/jpeg', 'image/webp'])$$,
  'the bucket is public and limited to small raster images');

-- Initial stock ---------------------------------------------------------------
create function tests.edit_is(p_variants jsonb[]) returns jsonb language sql as $$
  select public.save_product(tests.product('IS-1', p_variants, array[tests.option('Talla', '31', '32', '33', '34')],
    jsonb_build_object('id', tests.product_id('IS-1'))))
$$;
create function tests.kept_is(p_extra jsonb default '{}') returns jsonb[] language sql as $$
  select array_agg(tests.variant('IS-1-' || t, array[t],
    jsonb_build_object('id', tests.variant_id('IS-1-' || t)) || case t when '31' then p_extra else '{}' end) order by t)
  from unnest(array['31', '32', '33']) t
$$;
grant execute on function tests.edit_is(jsonb[]), tests.kept_is(jsonb) to authenticated;

select tests.login('admin@test.dev');
select lives_ok($$select public.save_product(tests.product('IS-1', array[
  tests.variant('IS-1-31', '{31}', '{"initial_stock": 7}'), tests.variant('IS-1-32', '{32}', '{"initial_stock": 0}'),
  tests.variant('IS-1-33', '{33}')], array[tests.option('Talla', '31', '32', '33')]))$$, 'a product with initial stock');
select results_eq($$select v.sku, l.on_hand, l.reserved from public.inventory_levels l
  join public.product_variants v on v.id = l.variant_id where v.sku like 'IS-1-%' order by v.sku$$,
  $$values ('IS-1-31', 7, 0), ('IS-1-32', 0, 0), ('IS-1-33', 0, 0)$$, 'each variant starts with its own stock');
select results_eq($$select v.sku, m.type::text, m.quantity, m.on_hand_after, m.reason, m.created_by
  from public.inventory_movements m join public.product_variants v on v.id = m.variant_id where v.sku like 'IS-1-%'$$,
  $$values ('IS-1-31', 'adjustment', 7, 7, 'Inicial', auth.uid())$$, 'one movement, only where there are units');

select throws_ok($$select tests.edit_is(tests.kept_is('{"initial_stock": 9}'))$$, 'P0001', 'initial_stock_not_allowed',
  'a saved variant does not take initial stock');
select lives_ok($$select tests.edit_is(tests.kept_is() || tests.variant('IS-1-34', '{34}', '{"initial_stock": 4}'))$$,
  'a variant added while editing does');
select results_eq($$select v.sku, m.quantity, m.reason from public.inventory_movements m
  join public.product_variants v on v.id = m.variant_id where v.sku like 'IS-1-%' order by v.sku$$,
  $$values ('IS-1-31', 7, 'Inicial'), ('IS-1-34', 4, 'Inicial')$$, 'and the others keep their stock and history');

-- An archived variant that comes back is new for whoever adds it.
select public.adjust_stock(tests.variant_id('IS-1-34'), 'count', 0, 'x', gen_random_uuid());
select tests.edit_is(tests.kept_is());
select is((select status::text from public.product_variants where sku = 'IS-1-34'), 'archived', 'removed, it is archived');
select tests.edit_is(tests.kept_is() || tests.variant('IS-1-34', '{34}', '{"initial_stock": 3}'));
select is((select status || ':' || on_hand from public.product_variants v
  join public.inventory_levels l on l.variant_id = v.id where v.sku = 'IS-1-34'), 'active:3',
  'restored by its SKU, it takes initial stock');

select throws_ok($$select public.save_product(tests.product('IS-2', array[tests.variant('IS-2', '{}', '{"initial_stock": -1}')]))$$,
  'P0001', 'invalid_payload', 'not negative');
select throws_ok($$select public.save_product(tests.product('IS-2', array[tests.variant('IS-2', '{}', '{"initial_stock": 1.5}')]))$$,
  'P0001', 'invalid_payload', 'nor fractions');
select throws_ok($$select public.save_product(tests.product('IS-2', array[tests.variant('IS-2', '{}', '{"initial_stock": 1000001}')]))$$,
  'P0001', 'invalid_payload', 'nor over the limit of an adjustment');
select is_empty($$select 1 from public.products where sku = 'IS-2'$$, 'a rejected stock leaves no product behind');
select tests.logout();

-- Storage forbids direct deletes unless this is set; the policies still apply.
set local storage.allow_delete_query = 'true';

select tests.login('seller@test.dev');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('product-images', 'products/seller.png')$$,
  '42501', null, 'a seller cannot upload');
select tests.logout();

select tests.login('admin@test.dev');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('product-images', 'products/admin.png')$$,
  'an admin can upload');
select tests.logout();

select tests.login('seller@test.dev');
select is_empty($$select * from storage.objects where bucket_id = 'product-images'$$, 'a seller cannot list files');
select is_empty($$delete from storage.objects where bucket_id = 'product-images' returning id$$,
  'a seller cannot delete files');
select tests.logout();

select tests.login('admin@test.dev');
select isnt_empty($$delete from storage.objects where bucket_id = 'product-images' and name = 'products/admin.png'
  returning id$$, 'an admin can delete files');
select tests.logout();

select * from finish();
rollback;
