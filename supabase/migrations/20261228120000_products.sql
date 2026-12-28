create type public.catalog_status as enum ('active', 'inactive', 'archived');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name, E' \t\r\n') and char_length(name) between 1 and 120),
  sku text not null check (sku = btrim(sku, E' \t\r\n') and char_length(sku) between 1 and 64),
  description text check (char_length(btrim(description)) > 0 and char_length(description) <= 2000),
  status public.catalog_status not null default 'active',
  search_text text not null
    generated always as (private.normalize_text(name || ' ' || sku)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index products_sku_key on public.products (lower(sku));
create index products_name_idx on public.products (name, id);

create table public.product_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (name = btrim(name, E' \t\r\n') and char_length(name) between 1 and 40),
  position smallint not null check (position between 1 and 3),
  unique (product_id, position)
);

create unique index product_options_name_key on public.product_options (product_id, lower(name));

create table public.product_option_values (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.product_options (id) on delete cascade,
  value text not null check (value = btrim(value, E' \t\r\n') and char_length(value) between 1 and 40),
  position smallint not null check (position between 1 and 100),
  unique (option_id, position),
  unique (id, option_id)
);

create unique index product_option_values_value_key on public.product_option_values (option_id, lower(value));

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null check (sku = btrim(sku, E' \t\r\n') and char_length(sku) between 1 and 64),
  name text not null check (name = btrim(name, E' \t\r\n') and char_length(name) between 1 and 200),
  price_cents integer not null check (price_cents between 0 and 999999999),
  status public.catalog_status not null default 'active',
  position smallint not null check (position between 1 and 100),
  search_text text not null
    generated always as (private.normalize_text(name || ' ' || sku)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, product_id)
);

create unique index product_variants_sku_key on public.product_variants (lower(sku));
create index product_variants_product_idx on public.product_variants (product_id, position);

create table public.variant_option_values (
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  option_id uuid not null references public.product_options (id) on delete cascade,
  option_value_id uuid not null,
  primary key (variant_id, option_id),
  foreign key (option_value_id, option_id)
    references public.product_option_values (id, option_id) on delete cascade
);

create index variant_option_values_value_idx on public.variant_option_values (option_value_id, option_id);
create index variant_option_values_option_idx on public.variant_option_values (option_id);

-- A separate table so RLS can hide costs from sellers.
create table public.variant_costs (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  cost_cents integer not null check (cost_cents between 0 and 999999999)
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid,
  path text not null check (path ~ '^products/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(png|jpg|webp)$'),
  position smallint not null check (position between 1 and 2),
  unique nulls not distinct (product_id, variant_id, position),
  foreign key (variant_id, product_id)
    references public.product_variants (id, product_id) on delete cascade
);

create index product_images_variant_idx on public.product_images (variant_id);
create index product_images_path_idx on public.product_images (path);

create trigger products_updated_at before update on public.products
  for each row execute function private.set_updated_at();
create trigger product_variants_updated_at before update on public.product_variants
  for each row execute function private.set_updated_at();

-- Read only: every write goes through `save_product`.
alter table public.products enable row level security;
alter table public.product_options enable row level security;
alter table public.product_option_values enable row level security;
alter table public.product_variants enable row level security;
alter table public.variant_option_values enable row level security;
alter table public.variant_costs enable row level security;
alter table public.product_images enable row level security;

grant select on public.products, public.product_options, public.product_option_values,
  public.product_variants, public.variant_option_values, public.variant_costs, public.product_images
  to authenticated, service_role;

create policy "Active users read products" on public.products
  for select to authenticated using ((select private.is_active_user()));
create policy "Active users read options" on public.product_options
  for select to authenticated using ((select private.is_active_user()));
create policy "Active users read option values" on public.product_option_values
  for select to authenticated using ((select private.is_active_user()));
create policy "Active users read variants" on public.product_variants
  for select to authenticated using ((select private.is_active_user()));
create policy "Active users read variant options" on public.variant_option_values
  for select to authenticated using ((select private.is_active_user()));
create policy "Active users read images" on public.product_images
  for select to authenticated using ((select private.is_active_user()));
create policy "Admins read costs" on public.variant_costs
  for select to authenticated using ((select private.is_admin()));

-- Payload readers: anything with the wrong shape is `invalid_payload`.
create function private.payload_text(value jsonb, label text, max_length int, required boolean default true)
returns text language plpgsql immutable set search_path = '' as $$
declare v_text text;
begin
  if value is not null and jsonb_typeof(value) not in ('string', 'null') then
    raise exception 'invalid_payload' using detail = label;
  end if;
  v_text := btrim(coalesce(value #>> '{}', ''), E' \t\r\n');
  if char_length(v_text) > max_length or (required and v_text = '') then
    raise exception 'invalid_payload' using detail = label;
  end if;
  return nullif(v_text, '');
end $$;

create function private.payload_array(value jsonb, label text, max_length int)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if value is null or jsonb_typeof(value) <> 'array' or jsonb_array_length(value) > max_length then
    raise exception 'invalid_payload' using detail = label;
  end if;
  return value;
end $$;

create function private.payload_cents(value jsonb, label text)
returns integer language plpgsql immutable set search_path = '' as $$
declare v_number numeric;
begin
  if value is null or jsonb_typeof(value) <> 'number' then
    raise exception 'invalid_payload' using detail = label;
  end if;
  v_number := (value #>> '{}')::numeric;
  if v_number <> trunc(v_number) or v_number < 0 or v_number > 999999999 then
    raise exception 'invalid_payload' using detail = label;
  end if;
  return v_number::integer;
end $$;

create function private.payload_uuid(value jsonb, label text)
returns uuid language plpgsql immutable set search_path = '' as $$
declare v_text text := private.payload_text(value, label, 36, false);
begin
  if v_text is null then return null; end if;
  if v_text !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception 'invalid_payload' using detail = label;
  end if;
  return v_text::uuid;
end $$;

-- Inventory replaces this to also protect stock.
create function private.remove_variant(p_variant_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.product_variants where id = p_variant_id;
exception when foreign_key_violation then
  update public.product_variants set status = 'archived' where id = p_variant_id;
end $$;

create function private.save_images(p_product_id uuid, p_variant_id uuid, p_images jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  perform private.payload_array(p_images, 'images', 2);
  insert into public.product_images (product_id, variant_id, path, position)
  select p_product_id, p_variant_id, private.payload_text(image.value, 'images', 200), image.position
  from jsonb_array_elements(p_images) with ordinality as image (value, position);
exception when check_violation then
  raise exception 'invalid_payload' using detail = 'images';
end $$;

-- `payload` is the complete desired state of one product.
create function public.save_product(payload jsonb) returns jsonb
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

    v_variant_id := v_ids[i + 1];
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

grant execute on function public.save_product(jsonb) to authenticated;

-- Public so images are served by URL; SVG is left out because it can carry scripts.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Admins upload product images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and (select private.is_admin()));
create policy "Admins list product images" on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and (select private.is_admin()));
create policy "Admins delete product images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and (select private.is_admin()));
