create type public.sale_status as enum ('draft', 'confirmed', 'cancelled', 'voided');
create type public.discount_type as enum ('amount', 'percent');
create type public.payment_method as enum ('cash', 'transfer');

-- Outside the Data API: numbers are only taken by `checkout_sale`.
create sequence private.sale_number_seq;

create table public.sales (
  -- Chosen by the browser, so a retried request names the same sale.
  id uuid primary key,
  number bigint unique,
  status public.sale_status not null default 'draft',
  -- Null is the final consumer.
  customer_id uuid references public.customers (id),
  customer_name text,
  customer_identification text,
  seller_id uuid not null references public.profiles (id),
  subtotal_cents bigint not null default 0 check (subtotal_cents >= 0),
  discount_type public.discount_type,
  discount_value bigint check (discount_value >= 0),
  discount_cents bigint not null default 0,
  total_cents bigint not null default 0 check (total_cents >= 0),
  payment_method public.payment_method,
  received_cents bigint,
  change_cents bigint,
  transfer_reference text check (char_length(transfer_reference) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  check ((discount_type is null) = (discount_value is null)),
  check (discount_cents between 0 and subtotal_cents and total_cents = subtotal_cents - discount_cents),
  check ((status in ('confirmed', 'voided')) = (number is not null)),
  check ((status in ('confirmed', 'voided')) = (confirmed_at is not null)),
  check ((status in ('confirmed', 'voided')) = (payment_method is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check ((customer_name is null) = (customer_identification is null)),
  check ((customer_name is not null) = (status in ('confirmed', 'voided') and customer_id is not null)),
  check (case when payment_method = 'cash'
    then received_cents is not null and change_cents is not null
      and received_cents >= total_cents and change_cents = received_cents - total_cents
    else received_cents is null and change_cents is null end),
  check (transfer_reference is null or payment_method is not distinct from 'transfer')
);

create index sales_seller_idx on public.sales (seller_id);
create index sales_customer_idx on public.sales (customer_id);
create index sales_date_idx on public.sales ((coalesce(confirmed_at, created_at)) desc, id);

create trigger sales_updated_at before update on public.sales
  for each row execute function private.set_updated_at();

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id),
  -- No cascade: a sold variant can only be archived.
  variant_id uuid not null references public.product_variants (id),
  position smallint not null check (position between 1 and 200),
  product_name text not null,
  variant_name text not null,
  sku text not null,
  unit_price_cents integer not null check (unit_price_cents >= 0),
  quantity integer not null check (quantity between 1 and 10000),
  discount_type public.discount_type,
  discount_value bigint check (discount_value >= 0),
  discount_cents bigint not null,
  total_cents bigint not null,
  -- The line after its share of the order discount: what a return refunds from.
  net_cents bigint not null,
  unique (sale_id, variant_id),
  check ((discount_type is null) = (discount_value is null)),
  check (discount_cents >= 0 and total_cents >= 0
    and total_cents = unit_price_cents::bigint * quantity - discount_cents),
  check (net_cents between 0 and total_cents)
);

create index sale_items_variant_idx on public.sale_items (variant_id);

alter table public.inventory_movements
  add column sale_id uuid references public.sales (id),
  add check (type <> 'sale' or sale_id is not null);

create index inventory_movements_sale_idx on public.inventory_movements (sale_id);

drop function private.move_stock(uuid, public.movement_type, integer, text, uuid);

-- The only way on hand changes. Callers lock the level and check the rules first.
create function private.move_stock(
  p_variant_id uuid, p_type public.movement_type, p_quantity integer, p_reason text, p_user_id uuid,
  p_sale_id uuid default null
) returns bigint language plpgsql set search_path = '' as $$
declare
  v_on_hand integer;
  v_movement_id bigint;
begin
  update public.inventory_levels set on_hand = on_hand + p_quantity
  where variant_id = p_variant_id
  returning on_hand into v_on_hand;
  if not found then
    raise exception 'variant_not_found';
  end if;

  insert into public.inventory_movements (variant_id, type, quantity, on_hand_after, reason, created_by, sale_id)
  values (p_variant_id, p_type, p_quantity, v_on_hand, p_reason, p_user_id, p_sale_id)
  returning id into v_movement_id;
  return v_movement_id;
end $$;

create or replace view public.movement_history with (security_invoker = on) as
select
  m.id,
  m.variant_id,
  m.type,
  m.quantity,
  m.on_hand_after,
  m.reason,
  m.created_at,
  p.name as product_name,
  v.name as variant_name,
  v.sku,
  a.full_name as author_name,
  p.search_text || ' ' || v.search_text as search_text,
  m.sale_id,
  s.number as sale_number
from public.inventory_movements m
join public.product_variants v on v.id = m.variant_id
join public.products p on p.id = v.product_id
join public.profiles a on a.id = m.created_by
left join public.sales s on s.id = m.sale_id;

create view public.sales_list with (security_invoker = on) as
select
  s.id,
  s.number,
  s.status,
  s.seller_id,
  p.full_name as seller_name,
  s.customer_id,
  coalesce(s.customer_name, c.full_name) as customer_name,
  s.total_cents,
  s.created_at,
  coalesce(s.confirmed_at, s.created_at) as sale_date,
  concat_ws(' ', s.number::text, private.normalize_text(coalesce(
    s.customer_name || ' ' || s.customer_identification,
    c.full_name || ' ' || c.identification,
    'Consumidor final'))) as search_text
from public.sales s
join public.profiles p on p.id = s.seller_id
left join public.customers c on c.id = s.customer_id;

-- Read only: every write goes through the functions below.
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

revoke all on public.sales, public.sale_items, public.sales_list from anon, authenticated, service_role;
grant select on public.sales, public.sale_items, public.sales_list to authenticated, service_role;

create policy "Admins read all sales, sellers their own" on public.sales
  for select to authenticated
  using ((select private.is_admin())
    or (seller_id = (select auth.uid()) and (select private.is_active_user())));

-- The subquery is filtered by the policy of `sales`.
create policy "Items follow their sale" on public.sale_items
  for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));

create function private.payload_integer(value jsonb, label text, min_value bigint, max_value bigint)
returns bigint language plpgsql immutable set search_path = '' as $$
declare v_number numeric;
begin
  if value is null or jsonb_typeof(value) <> 'number' then
    raise exception 'invalid_payload' using detail = label;
  end if;
  v_number := (value #>> '{}')::numeric;
  if v_number <> trunc(v_number) or v_number < min_value or v_number > max_value then
    raise exception 'invalid_payload' using detail = label;
  end if;
  return v_number::bigint;
end $$;

-- A discount of `{type, value}` or null over `base`. Must match `modules/sales/totals.ts`.
create function private.apply_discount(
  p_discount jsonb, p_base bigint, p_label text,
  out discount_type public.discount_type, out discount_value bigint, out discount_cents bigint
) language plpgsql immutable set search_path = '' as $$
declare
  v_value numeric;
begin
  discount_cents := 0;
  if p_discount is null or jsonb_typeof(p_discount) = 'null' then
    return;
  end if;
  if jsonb_typeof(p_discount) <> 'object' then
    raise exception 'invalid_payload' using detail = 'discount';
  end if;
  if coalesce(p_discount ->> 'type', '') not in ('amount', 'percent')
     or coalesce(jsonb_typeof(p_discount -> 'value'), '') <> 'number' then
    raise exception 'invalid_discount' using detail = p_label;
  end if;
  discount_type := (p_discount ->> 'type')::public.discount_type;
  v_value := (p_discount ->> 'value')::numeric;
  if v_value <> trunc(v_value) or v_value < 0
     or v_value > (case when discount_type = 'percent' then 10000 else p_base end) then
    raise exception 'invalid_discount' using detail = p_label;
  end if;
  discount_value := v_value::bigint;
  -- Percentages are basis points, rounded half up. `numeric` because the product can exceed bigint.
  discount_cents := case when discount_type = 'amount' then discount_value
    else div(p_base::numeric * discount_value + 5000, 10000)::bigint end;
end $$;

-- Creates the sale or replaces the content of a draft and moves the reservations to match.
-- Lock order: the sale, then every affected level by variant id.
create function private.write_sale_draft(payload jsonb, p_user_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_sale public.sales;
  v_customer_id uuid;
  v_items jsonb;
  v_item jsonb;
  v_variant_id uuid;
  v_variant_ids uuid[] := '{}';
  v_quantity integer;
  v_old public.sale_items;
  v_old_items public.sale_items[];
  v_line public.sale_items;
  v_lines public.sale_items[] := '{}';
  v_free integer;
  v_label text;
  v_discount record;
  v_subtotal bigint := 0;
  v_position smallint := 0;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'invalid_payload' using detail = 'payload';
  end if;
  v_id := private.payload_uuid(payload -> 'id', 'id');
  if v_id is null then
    raise exception 'invalid_payload' using detail = 'id';
  end if;
  v_customer_id := private.payload_uuid(payload -> 'customer_id', 'customer_id');
  v_items := private.payload_array(payload -> 'items', 'items', 200);
  if jsonb_array_length(v_items) = 0 then
    raise exception 'empty_sale';
  end if;
  for v_item in select value from jsonb_array_elements(v_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'invalid_payload' using detail = 'items';
    end if;
    v_variant_id := private.payload_uuid(v_item -> 'variant_id', 'variant_id');
    if v_variant_id is null then
      raise exception 'invalid_payload' using detail = 'variant_id';
    end if;
    perform private.payload_integer(v_item -> 'quantity', 'quantity', 1, 10000);
    if v_variant_id = any (v_variant_ids) then
      raise exception 'duplicate_item';
    end if;
    v_variant_ids := v_variant_ids || v_variant_id;
  end loop;

  -- A concurrent request with the same id waits here until the first one ends.
  insert into public.sales (id, seller_id) values (v_id, p_user_id) on conflict (id) do nothing;
  select * into v_sale from public.sales where id = v_id for update;
  if v_sale.seller_id <> p_user_id and not private.is_admin() then
    raise exception 'sale_not_found';
  end if;
  if v_sale.status <> 'draft' then
    raise exception 'sale_not_draft';
  end if;
  if v_customer_id is not null and not exists (select 1 from public.customers where id = v_customer_id) then
    raise exception 'customer_not_found';
  end if;

  select coalesce(array_agg(i), '{}') into v_old_items from public.sale_items i where i.sale_id = v_id;

  perform 1 from public.inventory_levels
  where variant_id in (
    select unnest(v_variant_ids) union select variant_id from unnest(v_old_items))
  order by variant_id
  for update;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_position := v_position + 1;
    v_variant_id := (v_item ->> 'variant_id')::uuid;
    v_quantity := (v_item ->> 'quantity')::numeric::integer;

    select * into v_old from unnest(v_old_items) o where o.variant_id = v_variant_id;
    if found then
      v_line := v_old;
    else
      v_line := null;
      select p.name, v.name, v.sku, v.price_cents
      into v_line.product_name, v_line.variant_name, v_line.sku, v_line.unit_price_cents
      from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = v_variant_id and v.status = 'active' and p.status = 'active';
      if not found then
        select p.name || ' · ' || v.name into v_label
        from public.product_variants v
        join public.products p on p.id = v.product_id
        where v.id = v_variant_id;
        raise exception 'variant_unavailable' using detail = coalesce(v_label, '');
      end if;
    end if;
    v_label := v_line.product_name || ' · ' || v_line.variant_name;

    select l.on_hand - l.reserved into v_free from public.inventory_levels l where l.variant_id = v_variant_id;
    if v_quantity - coalesce(v_old.quantity, 0) > v_free then
      -- What this draft already holds is available to it.
      raise exception 'insufficient_stock' using detail = jsonb_build_object(
        'name', v_label, 'sku', v_line.sku, 'available', v_free + coalesce(v_old.quantity, 0))::text;
    end if;

    select * into v_discount from private.apply_discount(
      v_item -> 'discount', v_line.unit_price_cents::bigint * v_quantity, v_label);

    v_line.id := gen_random_uuid();
    v_line.sale_id := v_id;
    v_line.variant_id := v_variant_id;
    v_line.position := v_position;
    v_line.quantity := v_quantity;
    v_line.discount_type := v_discount.discount_type;
    v_line.discount_value := v_discount.discount_value;
    v_line.discount_cents := v_discount.discount_cents;
    v_line.total_cents := v_line.unit_price_cents::bigint * v_quantity - v_discount.discount_cents;
    v_line.net_cents := v_line.total_cents;
    v_lines := v_lines || v_line;
    v_subtotal := v_subtotal + v_line.total_cents;
  end loop;

  select * into v_discount from private.apply_discount(payload -> 'discount', v_subtotal, 'order');

  update public.inventory_levels l set reserved = l.reserved + d.delta
  from (
    select variant_id, sum(quantity)::integer as delta
    from (
      select variant_id, quantity from unnest(v_lines)
      union all
      select variant_id, -quantity from unnest(v_old_items)
    ) changes
    group by variant_id
  ) d
  where l.variant_id = d.variant_id and d.delta <> 0;

  delete from public.sale_items where sale_id = v_id;
  insert into public.sale_items select (unnest(v_lines)).*;

  -- Cumulative rounding, so the shares of the order discount add up to it exactly.
  if v_subtotal > 0 then
    update public.sale_items i set net_cents = i.total_cents - s.share
    from (
      select id,
        div(v_discount.discount_cents::numeric * sum(total_cents) over (order by position), v_subtotal)
        - div(v_discount.discount_cents::numeric * (sum(total_cents) over (order by position) - total_cents),
            v_subtotal) as share
      from public.sale_items where sale_id = v_id
    ) s
    where i.id = s.id;
  end if;

  update public.sales set
    customer_id = v_customer_id,
    subtotal_cents = v_subtotal,
    discount_type = v_discount.discount_type,
    discount_value = v_discount.discount_value,
    discount_cents = v_discount.discount_cents,
    total_cents = v_subtotal - v_discount.discount_cents
  where id = v_id;
  return v_id;
end $$;

create function public.save_sale_draft(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := private.require_user();
  v_id uuid;
begin
  v_id := private.write_sale_draft(payload, v_user_id);
  return (select jsonb_build_object('id', id, 'total_cents', total_cents) from public.sales where id = v_id);
end $$;

create function public.checkout_sale(payload jsonb, payment jsonb, expected_total_cents bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := private.require_user();
  v_id uuid;
  v_total bigint;
  v_customer_id uuid;
  v_method text;
  v_received bigint;
  v_reference text;
  v_item record;
  v_number bigint;
begin
  v_id := private.write_sale_draft(payload, v_user_id);
  select total_cents, customer_id into v_total, v_customer_id from public.sales where id = v_id;

  if expected_total_cents is null then
    raise exception 'invalid_payload' using detail = 'expected_total_cents';
  end if;
  if v_total <> expected_total_cents then
    raise exception 'total_changed' using detail = v_total::text;
  end if;

  if payment is null or jsonb_typeof(payment) <> 'object' then
    raise exception 'invalid_payload' using detail = 'payment';
  end if;
  v_method := payment ->> 'method';
  if coalesce(v_method, '') not in ('cash', 'transfer') then
    raise exception 'invalid_payload' using detail = 'method';
  end if;
  if v_method = 'cash' then
    if payment ->> 'reference' is not null then
      raise exception 'invalid_payload' using detail = 'reference';
    end if;
    if payment ->> 'received_cents' is null then
      raise exception 'insufficient_payment';
    end if;
    v_received := private.payload_integer(payment -> 'received_cents', 'received_cents', 0, 9007199254740991);
    if v_received < v_total then
      raise exception 'insufficient_payment';
    end if;
  else
    if payment ->> 'received_cents' is not null then
      raise exception 'invalid_payload' using detail = 'received_cents';
    end if;
    v_reference := private.payload_text(payment -> 'reference', 'reference', 100, false);
  end if;

  -- The levels are still locked by the draft write.
  for v_item in
    select variant_id, quantity from public.sale_items where sale_id = v_id order by variant_id
  loop
    update public.inventory_levels set reserved = reserved - v_item.quantity where variant_id = v_item.variant_id;
    perform private.move_stock(v_item.variant_id, 'sale', -v_item.quantity, null, v_user_id, v_id);
  end loop;

  v_number := nextval('private.sale_number_seq');
  update public.sales set
    status = 'confirmed',
    number = v_number,
    confirmed_at = now(),
    customer_name = (select full_name from public.customers where id = v_customer_id),
    customer_identification = (select identification from public.customers where id = v_customer_id),
    payment_method = v_method::public.payment_method,
    received_cents = v_received,
    change_cents = v_received - v_total,
    transfer_reference = v_reference
  where id = v_id;

  return jsonb_build_object('id', v_id, 'number', v_number, 'total_cents', v_total,
    'change_cents', v_received - v_total);
end $$;

create function public.cancel_sale_draft(p_sale_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := private.require_user();
  v_sale public.sales;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found or (v_sale.seller_id <> v_user_id and not private.is_admin()) then
    raise exception 'sale_not_found';
  end if;
  if v_sale.status <> 'draft' then
    raise exception 'sale_not_draft';
  end if;

  perform 1 from public.inventory_levels
  where variant_id in (select variant_id from public.sale_items where sale_id = p_sale_id)
  order by variant_id
  for update;

  update public.inventory_levels l set reserved = l.reserved - i.quantity
  from public.sale_items i
  where i.sale_id = p_sale_id and l.variant_id = i.variant_id;

  update public.sales set status = 'cancelled', cancelled_at = now() where id = p_sale_id;
end $$;

grant execute on function public.save_sale_draft(jsonb), public.checkout_sale(jsonb, jsonb, bigint),
  public.cancel_sale_draft(uuid) to authenticated;
