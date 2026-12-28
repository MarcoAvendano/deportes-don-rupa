-- Search columns and `src/shared/lib/search.ts` must normalize the same way.
-- Accents are replaced before `lower` so the result does not depend on the locale.
create function private.normalize_text(value text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select lower(translate(value, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'))
$$;

-- Generated columns run it with the privileges of whoever writes the row.
grant execute on function private.normalize_text(text) to authenticated, service_role;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null
    check (char_length(btrim(full_name)) > 0 and char_length(full_name) <= 120),
  identification text not null
    check (identification = btrim(identification, E' \t\r\n') and char_length(identification) between 1 and 30),
  address text not null
    check (char_length(btrim(address)) > 0 and char_length(address) <= 250),
  phone text check (char_length(btrim(phone)) > 0 and char_length(phone) <= 30),
  email text check (char_length(btrim(email)) > 0 and char_length(email) <= 254),
  search_text text not null
    generated always as (private.normalize_text(full_name || ' ' || identification)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index customers_identification_key on public.customers (lower(identification));
create index customers_full_name_idx on public.customers (full_name, id);

create trigger customers_updated_at before update on public.customers
  for each row execute function private.set_updated_at();

alter table public.customers enable row level security;

grant select on public.customers to authenticated;
grant insert (full_name, identification, address, phone, email) on public.customers to authenticated;
grant update (full_name, identification, address, phone, email) on public.customers to authenticated;
grant select, insert, update, delete on public.customers to service_role;

create policy "Active users read customers" on public.customers
  for select to authenticated
  using ((select private.is_active_user()));

create policy "Active users create customers" on public.customers
  for insert to authenticated
  with check ((select private.is_active_user()));

create policy "Active users update customers" on public.customers
  for update to authenticated
  using ((select private.is_active_user())) with check ((select private.is_active_user()));
