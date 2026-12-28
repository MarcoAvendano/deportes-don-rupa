create type public.movement_type as enum ('adjustment', 'sale', 'void', 'return');

create table public.inventory_levels (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  on_hand integer not null default 0,
  reserved integer not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  check (reserved <= on_hand)
);

-- No cascade: a variant with movements can only be archived.
create table public.inventory_movements (
  id bigint generated always as identity primary key,
  variant_id uuid not null references public.product_variants (id),
  type public.movement_type not null,
  quantity integer not null check (quantity <> 0),
  on_hand_after integer not null check (on_hand_after >= 0),
  reason text check (reason = btrim(reason, E' \t\r\n') and char_length(reason) between 1 and 200),
  created_by uuid not null references public.profiles (id),
  -- Taken while the level is locked, so dates follow the order of the changes.
  created_at timestamptz not null default clock_timestamp()
);

create index inventory_movements_date_idx on public.inventory_movements (created_at desc, id desc);
create index inventory_movements_variant_idx
  on public.inventory_movements (variant_id, created_at desc, id desc);

create trigger inventory_levels_updated_at before update on public.inventory_levels
  for each row execute function private.set_updated_at();

create function private.reject_movement_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'movements_append_only';
end $$;

create trigger inventory_movements_append_only
  before update or delete or truncate on public.inventory_movements
  for each statement execute function private.reject_movement_change();

create function private.create_inventory_level() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.inventory_levels (variant_id) values (new.id);
  return new;
end $$;

create trigger product_variants_inventory_level after insert on public.product_variants
  for each row execute function private.create_inventory_level();

insert into public.inventory_levels (variant_id) select id from public.product_variants;

-- The only way on hand changes. Callers lock the level and check the rules first.
create function private.move_stock(
  p_variant_id uuid, p_type public.movement_type, p_quantity integer, p_reason text, p_user_id uuid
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

  insert into public.inventory_movements (variant_id, type, quantity, on_hand_after, reason, created_by)
  values (p_variant_id, p_type, p_quantity, v_on_hand, p_reason, p_user_id)
  returning id into v_movement_id;
  return v_movement_id;
end $$;

create function public.adjust_stock(p_variant_id uuid, p_mode text, p_quantity integer, p_reason text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := private.require_admin();
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\r\n');
  v_on_hand integer;
  v_reserved integer;
  v_change integer;
begin
  if coalesce(p_mode, '') not in ('increase', 'decrease', 'count') then
    raise exception 'invalid_adjustment' using detail = 'mode';
  end if;
  if p_quantity is null or p_quantity > 1000000 or p_quantity < (case when p_mode = 'count' then 0 else 1 end) then
    raise exception 'invalid_adjustment' using detail = 'quantity';
  end if;
  if char_length(v_reason) not between 1 and 200 then
    raise exception 'invalid_adjustment' using detail = 'reason';
  end if;

  select on_hand, reserved into v_on_hand, v_reserved
  from public.inventory_levels where variant_id = p_variant_id for update;
  if not found then
    raise exception 'variant_not_found';
  end if;

  v_change := case p_mode
    when 'increase' then p_quantity
    when 'decrease' then -p_quantity
    else p_quantity - v_on_hand
  end;
  if v_change = 0 then
    raise exception 'no_change';
  end if;
  if v_on_hand + v_change < v_reserved then
    raise exception 'insufficient_stock' using detail = (v_on_hand - v_reserved)::text;
  end if;

  perform private.move_stock(p_variant_id, 'adjustment', v_change, v_reason, v_user_id);
  return v_on_hand + v_change;
end $$;

grant execute on function public.adjust_stock(uuid, text, integer, text) to authenticated;

create or replace function private.remove_variant(p_variant_id uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_name text;
  v_on_hand integer;
  v_reserved integer;
begin
  -- A save may remove several variants: locking every level of the product at once
  -- keeps the variant id order that sales also follow.
  perform 1 from public.inventory_levels l
  join public.product_variants v on v.id = l.variant_id
  where v.product_id = (select product_id from public.product_variants where id = p_variant_id)
  order by l.variant_id
  for update of l;

  select v.name, l.on_hand, l.reserved into v_name, v_on_hand, v_reserved
  from public.product_variants v
  join public.inventory_levels l on l.variant_id = v.id
  where v.id = p_variant_id;
  if v_on_hand > 0 or v_reserved > 0 then
    raise exception 'variant_has_stock' using detail = v_name;
  end if;

  begin
    delete from public.product_variants where id = p_variant_id;
  exception when foreign_key_violation then
    update public.product_variants set status = 'archived' where id = p_variant_id;
  end;
end $$;

-- What can be sold or stocked. Costs are deliberately left out.
create view public.variant_catalog with (security_invoker = on) as
select
  v.id as variant_id,
  p.id as product_id,
  p.name as product_name,
  v.name as variant_name,
  v.sku,
  v.price_cents,
  p.status as product_status,
  v.status as variant_status,
  l.on_hand,
  l.reserved,
  l.on_hand - l.reserved as available,
  coalesce(
    (select i.path from public.product_images i where i.variant_id = v.id order by i.position limit 1),
    (select i.path from public.product_images i
     where i.product_id = p.id and i.variant_id is null order by i.position limit 1)
  ) as image_path,
  p.search_text || ' ' || v.search_text as search_text
from public.product_variants v
join public.products p on p.id = v.product_id
join public.inventory_levels l on l.variant_id = v.id;

-- A view so one search term can match the product or the variant.
create view public.movement_history with (security_invoker = on) as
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
  p.search_text || ' ' || v.search_text as search_text
from public.inventory_movements m
join public.product_variants v on v.id = m.variant_id
join public.products p on p.id = v.product_id
join public.profiles a on a.id = m.created_by;

-- Read only, also for the service role: stock changes only through movements.
alter table public.inventory_levels enable row level security;
alter table public.inventory_movements enable row level security;

revoke all on public.inventory_levels, public.inventory_movements,
  public.variant_catalog, public.movement_history from anon, authenticated, service_role;
grant select on public.inventory_levels, public.inventory_movements,
  public.variant_catalog, public.movement_history to authenticated, service_role;

create policy "Active users read levels" on public.inventory_levels
  for select to authenticated using ((select private.is_active_user()));
create policy "Admins read movements" on public.inventory_movements
  for select to authenticated using ((select private.is_admin()));
