begin;
\ir helpers/setup.psql
select plan(29);

select tests.create_user('admin@test.dev', 'admin');
select tests.create_user('seller@test.dev', 'seller');
select tests.create_user('inactive@test.dev', 'seller', false);
select tests.create_user('pending@test.dev', 'seller', true, true);

set local role anon;
select throws_ok('select * from public.customers', '42501', null, 'anonymous visitors cannot read customers');
select throws_ok($$insert into public.customers (full_name, identification, address) values ('x', 'anon-1', 'x')$$,
  '42501', null, 'anonymous visitors cannot create customers');
reset role;

insert into public.customers (full_name, identification, address, created_at, updated_at)
values ('Cliente Antiguo', 'test-old', 'Calle 1', '2000-01-01', '2000-01-01');

select tests.login('seller@test.dev');
select lives_ok($$insert into public.customers (full_name, identification, address)
  values ('JOSÉ Núñez Agüero', 'TEST-AbC', 'Av. Central')$$, 'a seller creates a customer with only the required fields');
select is((select search_text from public.customers where identification = 'TEST-AbC'),
  'jose nunez aguero test-abc', 'the search text is lower case without accents');
select lives_ok($$update public.customers set full_name = 'Íñigo ÑANDÚ', phone = '0999', email = 'i@test.dev'
  where identification = 'test-old'$$, 'a seller edits a customer');
select is((select search_text from public.customers where identification = 'test-old'),
  'inigo nandu test-old', 'the search text follows edits');
select ok((select updated_at > '2000-01-01' from public.customers where identification = 'test-old'),
  'editing refreshes updated_at');

select throws_ok($$insert into public.customers (full_name, identification, address) values ('x', 'test-abc', 'x')$$,
  '23505', null, 'the identification is unique ignoring case');
select throws_ok($$update public.customers set identification = 'test-ABC' where identification = 'test-old'$$,
  '23505', null, 'an edit cannot take another identification');

select throws_ok($$insert into public.customers (full_name, identification, address) values ('  ', 'test-1', 'x')$$,
  '23514', null, 'the name cannot be blank');
select throws_ok($$insert into public.customers (full_name, identification, address) values ('x', '', 'x')$$,
  '23514', null, 'the identification cannot be blank');
select throws_ok($$insert into public.customers (full_name, identification, address) values ('x', ' test-2 ', 'x')$$,
  '23514', null, 'the identification is stored trimmed');
select throws_ok($$insert into public.customers (full_name, identification, address) values ('x', 'test-3', '   ')$$,
  '23514', null, 'the address cannot be blank');
select throws_ok($$insert into public.customers (identification, address) values ('test-4', 'x')$$,
  '23502', null, 'the name is required');
select throws_ok($$insert into public.customers (full_name, address) values ('x', 'x')$$,
  '23502', null, 'the identification is required');
select throws_ok($$insert into public.customers (full_name, identification) values ('x', 'test-5')$$,
  '23502', null, 'the address is required');
select throws_ok($$insert into public.customers (full_name, identification, address, phone) values ('x', 'test-6', 'x', ' ')$$,
  '23514', null, 'the phone is never a blank string');
select throws_ok($$insert into public.customers (full_name, identification, address, email) values ('x', 'test-7', 'x', '')$$,
  '23514', null, 'the email is never a blank string');
select throws_ok($$insert into public.customers (full_name, identification, address) values (repeat('a', 121), 'test-8', 'x')$$,
  '23514', null, 'the name has a length limit');

select throws_ok('delete from public.customers', '42501', null, 'customers cannot be deleted');
select throws_ok($$update public.customers set search_text = 'x'$$, '428C9', null, 'the search text is generated');
select throws_ok($$update public.customers set created_at = now()$$, '42501', null, 'timestamps are not writable');
select throws_ok($$insert into public.customers (id, full_name, identification, address)
  values (gen_random_uuid(), 'x', 'test-9', 'x')$$, '42501', null, 'the id is not writable');
select tests.logout();

select tests.login('admin@test.dev');
select lives_ok($$insert into public.customers (full_name, identification, address)
  values ('De Admin', 'test-admin', 'x')$$, 'an admin creates customers');
select tests.logout();

select tests.login('inactive@test.dev');
select is_empty('select * from public.customers', 'a deactivated user reads nothing');
select throws_ok($$insert into public.customers (full_name, identification, address) values ('x', 'test-10', 'x')$$,
  '42501', null, 'a deactivated user cannot create customers');
select is_empty($$update public.customers set address = 'hacked' returning id$$,
  'a deactivated user cannot edit customers');
select tests.logout();

select tests.login('pending@test.dev');
select is_empty('select * from public.customers', 'a temporary password gives no access');
select tests.logout();

select is((select count(*)::int from public.customers where address = 'hacked'), 0, 'no row was changed');

select * from finish();
rollback;
