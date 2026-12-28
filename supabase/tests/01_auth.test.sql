begin;
\ir helpers/setup.psql
select plan(17);

select tests.create_user('admin@test.dev', 'admin');
select tests.create_user('seller@test.dev', 'seller');
select tests.create_user('inactive@test.dev', 'admin', false);
select tests.create_user('pending@test.dev', 'admin', true, true);

set local role anon;
select throws_ok('select * from public.profiles', '42501', null, 'anonymous visitors cannot read profiles');
reset role;

select tests.login('seller@test.dev');
select results_eq('select email from public.profiles', array['seller@test.dev'], 'a seller reads only their own profile');
select throws_ok('insert into public.profiles (id, email, full_name, role) values (gen_random_uuid(), ''x@x.dev'', ''x'', ''admin'')',
  '42501', null, 'nobody inserts profiles through the Data API');
update public.profiles set role = 'admin' where id = auth.uid();
select is((select role::text from public.profiles), 'seller', 'a seller cannot promote themselves');
select throws_ok('update public.profiles set must_change_password = false', '42501', null, 'the password flag is not writable by users');
select is(private.is_admin(), false, 'a seller is not an admin');
select is(private.is_active_user(), true, 'a seller is an active user');
select tests.logout();

select tests.login('admin@test.dev');
select is((select count(*)::int from public.profiles where email like '%@test.dev'), 4, 'an admin reads every profile');
select is(private.is_admin(), true, 'an admin is an admin');
select lives_ok($$update public.profiles set is_active = false where email = 'seller@test.dev'$$, 'an admin deactivates a seller');
select tests.logout();

select tests.login('seller@test.dev');
select is(private.is_active_user(), false, 'deactivation applies to an already open session');
select tests.logout();

select tests.login('inactive@test.dev');
select is(private.is_admin(), false, 'a deactivated admin has no admin access');
select tests.logout();

select tests.login('pending@test.dev');
select is(private.is_active_user(), false, 'no data access until the initial password is changed');
select results_eq('select email from public.profiles', array['pending@test.dev'], 'but the own profile stays readable');
select tests.logout();

update public.profiles set is_active = false where email <> 'admin@test.dev';
select throws_ok($$update public.profiles set is_active = false where email = 'admin@test.dev'$$,
  'P0001', 'last_admin', 'the last active admin cannot be deactivated');
select throws_ok($$update public.profiles set role = 'seller' where email = 'admin@test.dev'$$,
  'P0001', 'last_admin', 'the last active admin cannot be demoted');
select throws_ok($$delete from public.profiles where email = 'admin@test.dev'$$,
  'P0001', 'last_admin', 'the last active admin cannot be deleted');

select * from finish();
rollback;
