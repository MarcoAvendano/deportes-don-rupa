-- `save_product` as in the products migration, plus `initial_stock` in each new
-- variant: its units enter with their movement, in the same transaction.
create or replace function public.save_product(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_name text;
  v_sku text;
  v_description text;
  v_status public.catalog_status;
  v_updated_at timestamptz;
  v_options jsonb;
  v_variants jsonb;
  v_option jsonb;
  v_variant jsonb;
  v_values jsonb;
  v_value text;
  v_variant_id uuid;
  v_variant_sku text;
  v_variant_name text;
  v_option_count int;
  v_option_id uuid;
  v_option_ids uuid[] := '{}';
  v_value_ids uuid[];
  v_value_id uuid;
  v_ids uuid[] := '{}';
  v_payload_ids uuid[] := '{}';
  v_skus text[] := '{}';
  v_combinations text[] := '{}';
  v_combination text;
  v_old_paths text[] := '{}';
  v_removed jsonb;
  v_constraint text;
  i int;
  j int;
  v_stock integer;
begin
  perform private.require_admin();

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using detail = 'payload';
  end if;
  v_id := private.payload_uuid(payload -> 'id', 'id');
  v_name := private.payload_text(payload -> 'name', 'name', 120);
  v_sku := private.payload_text(payload -> 'sku', 'sku', 64);
  v_description := private.payload_text(payload -> 'description', 'description', 2000, false);
  v_value := private.payload_text(payload -> 'status', 'status', 8);
  if v_value not in ('active', 'inactive', 'archived') then
    raise exception 'invalid_payload' using detail = 'status';
  end if;
  v_status := v_value::public.catalog_status;
  v_options := private.payload_array(payload -> 'options', 'options', 3);
  v_variants := private.payload_array(payload -> 'variants', 'variants', 100);
  perform private.payload_array(payload -> 'images', 'images', 2);
  v_option_count := jsonb_array_length(v_options);
  if jsonb_array_length(v_variants) = 0 then
    raise exception 'invalid_payload' using detail = 'variants';
  end if;

  if v_id is not null then
    select updated_at into v_updated_at from public.products where id = v_id for update;
    if not found then
      raise exception 'product_not_found' using detail = v_name;
    end if;
    -- The payload replaces everything, so it must start from the current version.
    if v_updated_at is distinct from (payload ->> 'version')::timestamptz then
      raise exception 'product_changed' using detail = v_name;
    end if;
  end if;
  if exists (select 1 from public.products where lower(sku) = lower(v_sku) and id is distinct from v_id) then
    raise exception 'duplicate_product_sku' using detail = v_sku;
  end if;

  if v_id is null then
    insert into public.products (name, sku, description, status)
    values (v_name, v_sku, v_description, v_status)
    returning id into v_id;
  else
    select coalesce(array_agg(path), '{}') into v_old_paths
    from public.product_images where product_id = v_id;
    -- Always written, so `updated_at` also versions changes to variants.
    update public.products
    set name = v_name, sku = v_sku, description = v_description, status = v_status
    where id = v_id;
    -- Options are rewritten on every save; variants keep their ids.
    delete from public.product_options where product_id = v_id;
  end if;

  for i in 0 .. v_option_count - 1 loop
    v_option := v_options -> i;
    v_value := private.payload_text(v_option -> 'name', 'options', 40);
    if exists (select 1 from public.product_options where product_id = v_id and lower(name) = lower(v_value)) then
      raise exception 'invalid_payload' using detail = v_value;
    end if;
    insert into public.product_options (product_id, name, position)
    values (v_id, v_value, i + 1)
    returning id into v_option_id;
    v_option_ids := v_option_ids || v_option_id;

    v_values := private.payload_array(v_option -> 'values', v_value, 100);
    if jsonb_array_length(v_values) = 0 then
      raise exception 'invalid_payload' using detail = v_value;
    end if;
    for j in 0 .. jsonb_array_length(v_values) - 1 loop
      v_value := private.payload_text(v_values -> j, 'values', 40);
      if exists (select 1 from public.product_option_values
                 where option_id = v_option_id and lower(value) = lower(v_value)) then
        raise exception 'invalid_payload' using detail = v_value;
      end if;
      insert into public.product_option_values (option_id, value, position)
      values (v_option_id, v_value, j + 1);
    end loop;
  end loop;

  if v_option_count = 0 and jsonb_array_length(v_variants) <> 1 then
    raise exception 'invalid_variant' using detail = v_name;
  end if;

  -- Ids named by the payload must be variants of this product.
  for v_variant in select value from jsonb_array_elements(v_variants) loop
    if jsonb_typeof(v_variant) <> 'object' then
      raise exception 'invalid_payload' using detail = 'variants';
    end if;
    v_variant_id := private.payload_uuid(v_variant -> 'id', 'id');
    if v_variant_id is null then continue; end if;
    if v_variant_id = any (v_payload_ids) or not exists (
      select 1 from public.product_variants where id = v_variant_id and product_id = v_id
    ) then
      raise exception 'invalid_variant' using detail = private.payload_text(v_variant -> 'name', 'name', 200);
    end if;
    v_payload_ids := v_payload_ids || v_variant_id;
  end loop;

  -- Removals come first: they free SKUs, and a variant archived now can be restored below.
  for v_variant_id in
    select id from public.product_variants
    where product_id = v_id and status <> 'archived' and id <> all (v_payload_ids)
  loop
    perform private.remove_variant(v_variant_id);
  end loop;

  -- Resolve which row each variant of the payload writes to (null: a new one).
  for i in 0 .. jsonb_array_length(v_variants) - 1 loop
    v_variant := v_variants -> i;
    v_variant_name := private.payload_text(v_variant -> 'name', 'name', 200);
    v_variant_sku := private.payload_text(v_variant -> 'sku', 'sku', 64);
    if lower(v_variant_sku) = any (v_skus) then
      raise exception 'duplicate_variant_sku' using detail = v_variant_sku;
    end if;
    v_skus := v_skus || lower(v_variant_sku);

    v_variant_id := private.payload_uuid(v_variant -> 'id', 'id');
    if v_variant_id is null then
      select id into v_variant_id from public.product_variants
      where product_id = v_id and status = 'archived'
        and lower(sku) = lower(v_variant_sku) and id <> all (v_payload_ids);
    end if;
    v_ids := array_append(v_ids, v_variant_id);
  end loop;

  -- Restored variants, in the order that sales and returns lock them.
  perform 1 from public.inventory_levels
  where variant_id = any (v_ids) and variant_id <> all (v_payload_ids)
  order by variant_id
  for update;

  -- Frees the old SKUs first so variants can exchange them.
  update public.product_variants set sku = id::text where id = any (v_ids);

  delete from public.product_images
  where product_id = v_id and (variant_id is null or variant_id = any (v_ids));
  perform private.save_images(v_id, null, payload -> 'images');

  for i in 0 .. jsonb_array_length(v_variants) - 1 loop
    v_variant := v_variants -> i;
    v_variant_name := private.payload_text(v_variant -> 'name', 'name', 200);
    v_variant_sku := private.payload_text(v_variant -> 'sku', 'sku', 64);
    v_value := private.payload_text(v_variant -> 'status', 'status', 8);
    if v_value not in ('active', 'inactive', 'archived') then
      raise exception 'invalid_payload' using detail = v_variant_name;
    end if;

    v_values := private.payload_array(v_variant -> 'option_values', v_variant_name, 3);
    if jsonb_array_length(v_values) <> v_option_count then
      raise exception 'invalid_variant' using detail = v_variant_name;
    end if;
    v_value_ids := '{}';
    for j in 0 .. v_option_count - 1 loop
      select id into v_value_id from public.product_option_values
      where option_id = v_option_ids[j + 1]
        and lower(value) = lower(private.payload_text(v_values -> j, v_variant_name, 40));
      if not found then
        raise exception 'invalid_variant' using detail = v_variant_name;
      end if;
      v_value_ids := v_value_ids || v_value_id;
    end loop;
    v_combination := array_to_string(v_value_ids, ',');
    if v_combination = any (v_combinations) then
      raise exception 'duplicate_variant_combination' using detail = v_variant_name;
    end if;
    v_combinations := v_combinations || v_combination;

    v_stock := 0;
    if coalesce(jsonb_typeof(v_variant -> 'initial_stock'), 'null') <> 'null' then
      v_stock := private.payload_integer(v_variant -> 'initial_stock', v_variant_name, 0, 1000000);
    end if;

    v_variant_id := v_ids[i + 1];
    -- Only a variant that starts now: the stock of the others changes in the inventory.
    if v_stock > 0 and (v_variant_id = any (v_payload_ids) or exists (
      select 1 from public.inventory_levels where variant_id = v_variant_id and on_hand > 0
    )) then
      raise exception 'initial_stock_not_allowed' using detail = v_variant_name;
    end if;
    if exists (select 1 from public.product_variants
               where lower(sku) = lower(v_variant_sku) and id is distinct from v_variant_id) then
      raise exception 'duplicate_variant_sku' using detail = v_variant_sku;
    end if;

    if v_variant_id is null then
      insert into public.product_variants (product_id, sku, name, price_cents, status, position)
      values (v_id, v_variant_sku, v_variant_name,
        private.payload_cents(v_variant -> 'price_cents', v_variant_name),
        v_value::public.catalog_status, i + 1)
      returning id into v_variant_id;
    else
      update public.product_variants
      set sku = v_variant_sku, name = v_variant_name,
        price_cents = private.payload_cents(v_variant -> 'price_cents', v_variant_name),
        status = v_value::public.catalog_status, position = i + 1
      where id = v_variant_id;
      delete from public.variant_option_values where variant_id = v_variant_id;
    end if;

    insert into public.variant_costs (variant_id, cost_cents)
    values (v_variant_id, private.payload_cents(v_variant -> 'cost_cents', v_variant_name))
    on conflict (variant_id) do update set cost_cents = excluded.cost_cents;

    insert into public.variant_option_values (variant_id, option_id, option_value_id)
    select v_variant_id, option_id, value_id
    from unnest(v_option_ids, v_value_ids) as link (option_id, value_id);

    perform private.save_images(v_id, v_variant_id, v_variant -> 'images');

    if v_stock > 0 then
      perform private.move_stock(v_variant_id, 'adjustment', v_stock, 'Inicial', auth.uid());
    end if;
  end loop;

  select coalesce(jsonb_agg(distinct old.path order by old.path), '[]') into v_removed
  from unnest(v_old_paths) as old (path)
  where not exists (select 1 from public.product_images where product_images.path = old.path);

  return jsonb_build_object('id', v_id, 'removed_image_paths', v_removed);
exception when unique_violation then
  -- Only a concurrent save gets here: the checks above report everything else.
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint = 'products_sku_key' then
    raise exception 'duplicate_product_sku' using detail = v_sku;
  elsif v_constraint = 'product_variants_sku_key' then
    raise exception 'duplicate_variant_sku' using detail = v_variant_sku;
  end if;
  raise;
end $$;
