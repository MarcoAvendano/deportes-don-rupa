create type public.return_kind as enum ('return', 'void');

-- Every refund of a sale, a void included.
create table public.sale_returns (
  -- Chosen by the browser, so a retried request names the same return.
  id uuid primary key,
  sale_id uuid not null references public.sales (id),
  kind public.return_kind not null,
  reason text not null check (reason = btrim(reason, E' \t\r\n') and char_length(reason) between 1 and 200),
  refund_method public.payment_method not null,
  refund_cents bigint not null check (refund_cents >= 0),
  created_by uuid not null references public.profiles (id),
  -- A snapshot: sellers cannot read the profile of the administrator.
  created_by_name text not null,
  created_at timestamptz not null default clock_timestamp()
);

create index sale_returns_sale_idx on public.sale_returns (sale_id, created_at);
create index sale_returns_author_idx on public.sale_returns (created_by);
create unique index sale_returns_one_void_idx on public.sale_returns (sale_id) where kind = 'void';

create table public.sale_return_items (
  return_id uuid not null references public.sale_returns (id),
  sale_item_id uuid not null references public.sale_items (id),
  quantity integer not null check (quantity > 0),
  refund_cents bigint not null check (refund_cents >= 0),
  primary key (return_id, sale_item_id)
);

create index sale_return_items_item_idx on public.sale_return_items (sale_item_id);

create function private.reject_return_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'returns_append_only';
end $$;

create trigger sale_returns_append_only
  before update or delete or truncate on public.sale_returns
  for each statement execute function private.reject_return_change();
create trigger sale_return_items_append_only
  before update or delete or truncate on public.sale_return_items
  for each statement execute function private.reject_return_change();

alter table public.sale_items
  add column returned_quantity integer not null default 0,
  add column refunded_cents bigint not null default 0,
  add check (returned_quantity between 0 and quantity),
  add check (refunded_cents between 0 and net_cents);

-- `write_sale_draft` inserts whole rows, so the column defaults never apply there.
create function private.default_return_counters() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.returned_quantity := coalesce(new.returned_quantity, 0);
  new.refunded_cents := coalesce(new.refunded_cents, 0);
  return new;
end $$;

create trigger sale_items_return_counters before insert on public.sale_items
  for each row execute function private.default_return_counters();

alter table public.sales
  add column refunded_cents bigint not null default 0,
  add column voided_at timestamptz,
  add check (refunded_cents between 0 and total_cents),
  add check ((status = 'voided') = (voided_at is not null));

alter table public.inventory_movements
  add column return_id uuid references public.sale_returns (id),
  -- Chosen by the browser for adjustments, so a retry cannot apply twice.
  add column request_id uuid unique,
  add check (type not in ('return', 'void') or (sale_id is not null and return_id is not null));

create index inventory_movements_return_idx on public.inventory_movements (return_id);

alter table public.sale_returns enable row level security;
alter table public.sale_return_items enable row level security;

revoke all on public.sale_returns, public.sale_return_items from anon, authenticated, service_role;
grant select on public.sale_returns, public.sale_return_items to authenticated, service_role;

-- The subqueries are filtered by the policies of `sales` and `sale_returns`.
create policy "Returns follow their sale" on public.sale_returns
  for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));
create policy "Returned lines follow their return" on public.sale_return_items
  for select to authenticated
  using (exists (select 1 from public.sale_returns r where r.id = return_id));

drop function private.move_stock(uuid, public.movement_type, integer, text, uuid, uuid);

-- The only way on hand changes. Callers lock the level and check the rules first.
create function private.move_stock(
  p_variant_id uuid, p_type public.movement_type, p_quantity integer, p_reason text, p_user_id uuid,
  p_sale_id uuid default null, p_return_id uuid default null, p_request_id uuid default null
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

  insert into public.inventory_movements
    (variant_id, type, quantity, on_hand_after, reason, created_by, sale_id, return_id, request_id)
  values
    (p_variant_id, p_type, p_quantity, v_on_hand, p_reason, p_user_id, p_sale_id, p_return_id, p_request_id)
  returning id into v_movement_id;
  return v_movement_id;
end $$;

-- Locks the sale. Returns the stored result when this request was already applied.
create function private.begin_return(
  p_return_id uuid, p_sale_id uuid, p_kind public.return_kind, p_items jsonb,
  p_reason text, p_refund_method public.payment_method, p_user_id uuid
) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_status public.sale_status;
  v_return public.sale_returns;
begin
  if p_return_id is null then
    raise exception 'invalid_payload' using detail = 'id';
  end if;
  select status into v_status from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'sale_not_found';
  end if;

  -- Read after the lock, so a concurrent request with this id is already visible.
  select * into v_return from public.sale_returns where id = p_return_id;
  if found then
    if v_return.sale_id <> p_sale_id or v_return.kind <> p_kind or v_return.created_by <> p_user_id then
      raise exception 'invalid_payload' using detail = 'id';
    end if;
    -- Only an identical request is a retry; a changed one must not pass for applied.
    if v_return.reason is distinct from btrim(p_reason, E' \t\r\n')
       or v_return.refund_method is distinct from p_refund_method
       or (p_kind = 'return' and (
         select jsonb_object_agg(sale_item_id, quantity) from public.sale_return_items where return_id = p_return_id
       ) is distinct from (
         select jsonb_object_agg(coalesce(item ->> 'sale_item_id', ''), item -> 'quantity')
         from jsonb_array_elements(private.payload_array(p_items, 'items', 200)) as item
       )) then
      raise exception 'request_already_applied' using detail = v_return.refund_cents::text;
    end if;
    return jsonb_build_object('id', v_return.id, 'refund_cents', v_return.refund_cents);
  end if;

  if v_status <> 'confirmed' then
    raise exception 'sale_not_confirmed';
  end if;
  return null;
end $$;

-- Applies checked quantities, `{sale_item_id: units}`, to a locked sale.
create function private.apply_return(
  p_return_id uuid, p_sale_id uuid, p_kind public.return_kind, p_quantities jsonb,
  p_reason text, p_refund_method public.payment_method, p_user_id uuid
) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\r\n');
  v_refunds jsonb;
  v_total bigint;
  v_line record;
begin
  if char_length(v_reason) not between 1 and 200 then
    raise exception 'invalid_reason';
  end if;
  if p_refund_method is null then
    raise exception 'invalid_payload' using detail = 'refund_method';
  end if;

  perform 1 from public.inventory_levels
  where variant_id in (
    select variant_id from public.sale_items where sale_id = p_sale_id and p_quantities ? id::text)
  order by variant_id
  for update;

  -- Cumulative, so returning a line in any number of steps refunds exactly its net.
  select jsonb_object_agg(id, refund), coalesce(sum(refund), 0) into v_refunds, v_total
  from (
    select id,
      div(net_cents::numeric * (returned_quantity + (p_quantities ->> id::text)::integer), quantity)::bigint
        - refunded_cents as refund
    from public.sale_items
    where sale_id = p_sale_id and p_quantities ? id::text
  ) lines;

  -- The sale lock does not stop another sale from using the same id at once.
  insert into public.sale_returns
    (id, sale_id, kind, reason, refund_method, refund_cents, created_by, created_by_name)
  select p_return_id, p_sale_id, p_kind, v_reason, p_refund_method, v_total, p_user_id, full_name
  from public.profiles where id = p_user_id
  on conflict (id) do nothing;
  if not found then
    raise exception 'invalid_payload' using detail = 'id';
  end if;

  for v_line in
    select id, variant_id, (p_quantities ->> id::text)::integer as units, (v_refunds ->> id::text)::bigint as refund
    from public.sale_items
    where sale_id = p_sale_id and p_quantities ? id::text
    order by variant_id
  loop
    insert into public.sale_return_items (return_id, sale_item_id, quantity, refund_cents)
    values (p_return_id, v_line.id, v_line.units, v_line.refund);
    update public.sale_items set
      returned_quantity = returned_quantity + v_line.units,
      refunded_cents = refunded_cents + v_line.refund
    where id = v_line.id;
    perform private.move_stock(v_line.variant_id, p_kind::text::public.movement_type, v_line.units,
      v_reason, p_user_id, p_sale_id, p_return_id);
  end loop;

  update public.sales set refunded_cents = refunded_cents + v_total where id = p_sale_id;
  return jsonb_build_object('id', p_return_id, 'refund_cents', v_total);
end $$;

create function public.return_sale_items(
  p_return_id uuid, p_sale_id uuid, items jsonb, p_reason text, p_refund_method public.payment_method
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := private.require_admin();
  v_result jsonb;
  v_item jsonb;
  v_item_id uuid;
  v_units bigint;
  v_line public.sale_items;
  v_quantities jsonb := '{}';
begin
  v_result := private.begin_return(
    p_return_id, p_sale_id, 'return', items, p_reason, p_refund_method, v_user_id);
  if v_result is not null then
    return v_result;
  end if;

  if jsonb_array_length(private.payload_array(items, 'items', 200)) = 0 then
    raise exception 'invalid_payload' using detail = 'items';
  end if;
  for v_item in select value from jsonb_array_elements(items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'invalid_payload' using detail = 'items';
    end if;
    v_item_id := private.payload_uuid(v_item -> 'sale_item_id', 'sale_item_id');
    if v_item_id is null then
      raise exception 'invalid_payload' using detail = 'sale_item_id';
    end if;
    v_units := private.payload_integer(v_item -> 'quantity', 'quantity', 1, 10000);
    if v_quantities ? v_item_id::text then
      raise exception 'duplicate_item';
    end if;
    select * into v_line from public.sale_items where id = v_item_id and sale_id = p_sale_id;
    if not found then
      raise exception 'item_not_found';
    end if;
    if v_units > v_line.quantity - v_line.returned_quantity then
      raise exception 'excess_quantity' using detail = jsonb_build_object(
        'name', v_line.product_name || ' · ' || v_line.variant_name,
        'returnable', v_line.quantity - v_line.returned_quantity)::text;
    end if;
    v_quantities := v_quantities || jsonb_build_object(v_item_id, v_units);
  end loop;

  return private.apply_return(
    p_return_id, p_sale_id, 'return', v_quantities, p_reason, p_refund_method, v_user_id);
end $$;

create function public.void_sale(
  p_return_id uuid, p_sale_id uuid, p_reason text, p_refund_method public.payment_method
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := private.require_admin();
  v_result jsonb;
  v_quantities jsonb;
begin
  v_result := private.begin_return(
    p_return_id, p_sale_id, 'void', null, p_reason, p_refund_method, v_user_id);
  if v_result is not null then
    return v_result;
  end if;

  select jsonb_object_agg(id, quantity - returned_quantity) into v_quantities
  from public.sale_items where sale_id = p_sale_id and returned_quantity < quantity;
  if v_quantities is null then
    raise exception 'nothing_to_return';
  end if;

  v_result := private.apply_return(
    p_return_id, p_sale_id, 'void', v_quantities, p_reason, p_refund_method, v_user_id);
  update public.sales set status = 'voided', voided_at = now() where id = p_sale_id;
  return v_result;
end $$;

drop function public.adjust_stock(uuid, text, integer, text);

create function public.adjust_stock(
  p_variant_id uuid, p_mode text, p_quantity integer, p_reason text, p_request_id uuid
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := private.require_admin();
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\r\n');
  v_previous public.inventory_movements;
  v_on_hand integer;
  v_reserved integer;
  v_change integer;
begin
  if p_request_id is null then
    raise exception 'invalid_adjustment' using detail = 'request_id';
  end if;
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

  -- Read after the lock, so a concurrent request with this id is already visible.
  select * into v_previous from public.inventory_movements where request_id = p_request_id;
  if found then
    if v_previous.variant_id <> p_variant_id or v_previous.created_by <> v_user_id then
      raise exception 'invalid_adjustment' using detail = 'request_id';
    end if;
    -- Only an identical request is a retry; a changed one must not pass for applied.
    if v_previous.reason <> v_reason or (case p_mode
      when 'increase' then v_previous.quantity <> p_quantity
      when 'decrease' then v_previous.quantity <> -p_quantity
      else v_previous.on_hand_after <> p_quantity
    end) then
      raise exception 'request_already_applied' using detail = v_previous.on_hand_after::text;
    end if;
    return v_previous.on_hand_after;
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

  begin
    perform private.move_stock(
      p_variant_id, 'adjustment', v_change, v_reason, v_user_id, p_request_id => p_request_id);
  exception when unique_violation then
    -- Another variant took this id at the same time.
    raise exception 'invalid_adjustment' using detail = 'request_id';
  end;
  return v_on_hand + v_change;
end $$;

create or replace view public.sales_list with (security_invoker = on) as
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
    'Consumidor final'))) as search_text,
  s.refunded_cents,
  exists (select 1 from public.sale_items i where i.sale_id = s.id and i.returned_quantity > 0) as has_returns,
  not exists (select 1 from public.sale_items i where i.sale_id = s.id and i.returned_quantity < i.quantity)
    as fully_returned
from public.sales s
join public.profiles p on p.id = s.seller_id
left join public.customers c on c.id = s.customer_id;

grant execute on function
  public.return_sale_items(uuid, uuid, jsonb, text, public.payment_method),
  public.void_sale(uuid, uuid, text, public.payment_method),
  public.adjust_stock(uuid, text, integer, text, uuid)
to authenticated;
