-- The VAT included in every price and cost, in basis points.
create function private.vat_bp() returns integer
language sql immutable parallel safe set search_path = '' as $$ select 1500 $$;

-- What each sold line had cost when the sale was confirmed.
-- A separate table so RLS can hide it from sellers, who can read `sale_items`.
create table public.sale_item_costs (
  sale_item_id uuid primary key references public.sale_items (id),
  -- Per unit, VAT included. 0 means the product had no cost entered.
  unit_cost_cents integer not null check (unit_cost_cents >= 0),
  -- Kept per line, so a new rate does not rewrite past results.
  vat_bp integer not null default private.vat_bp() check (vat_bp between 0 and 10000),
  -- True for sales older than this table: filled in with the cost of that day.
  is_estimated boolean not null default false
);

alter table public.sale_item_costs enable row level security;
revoke all on public.sale_item_costs from anon, authenticated, service_role;
grant select on public.sale_item_costs to authenticated, service_role;

create policy "Admins read sale costs" on public.sale_item_costs
  for select to authenticated using ((select private.is_admin()));

-- The lines of a sale are final once it leaves the draft.
create function private.keep_sale_costs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sale_item_costs (sale_item_id, unit_cost_cents)
  select i.id, coalesce(c.cost_cents, 0)
  from public.sale_items i
  left join public.variant_costs c on c.variant_id = i.variant_id
  where i.sale_id = new.id;
  return null;
end $$;

create trigger sales_keep_costs after update of status on public.sales
  for each row when (old.status = 'draft' and new.status = 'confirmed')
  execute function private.keep_sale_costs();

insert into public.sale_item_costs (sale_item_id, unit_cost_cents, is_estimated)
select i.id, coalesce(c.cost_cents, 0), true
from public.sale_items i
join public.sales s on s.id = i.sale_id and s.number is not null
left join public.variant_costs c on c.variant_id = i.variant_id;
