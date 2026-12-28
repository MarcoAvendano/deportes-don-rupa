-- Nothing is reachable through the Data API unless a migration grants it.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;

-- Helpers live here: the Data API does not expose this schema.
create schema private;
grant usage on schema private to authenticated, service_role;

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create type public.app_role as enum ('admin', 'seller');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  role public.app_role not null default 'seller',
  is_active boolean not null default true,
  must_change_password boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- The role is read from the table, not from the token, so changes apply at once.
create function private.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active and not must_change_password
  )
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active and not must_change_password and role = 'admin'
  )
$$;

grant execute on function private.is_active_user(), private.is_admin() to authenticated;

-- Guards for the security definer functions of the other modules.
create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not private.is_active_user() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function private.require_admin() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- The store must always keep someone able to manage it.
create function private.protect_last_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.is_active) then
    -- Serializes concurrent changes so two admins cannot remove each other.
    perform pg_advisory_xact_lock(hashtext('protect_last_admin'));
    if not exists (
      select 1 from public.profiles where role = 'admin' and is_active and id <> old.id
    ) then
      raise exception 'last_admin';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger profiles_protect_last_admin before update or delete on public.profiles
  for each row execute function private.protect_last_admin();

alter table public.profiles enable row level security;

grant select on public.profiles to authenticated;
grant update (full_name, role, is_active) on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

create policy "Users read their profile, admins read all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "Admins update profiles" on public.profiles
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
