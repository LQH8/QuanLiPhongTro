-- Cross-owner and tenant isolation. Run: npx supabase test db  (needs the local stack / Docker)
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);
\ir ../fixtures.psql

-- owner B sees nothing of owner A
select pg_temp.login('b0000000-0000-4000-8000-00000000000b');
select is((select count(*) from public.properties), 0::bigint, 'owner B sees no properties of A');
select is((select count(*) from public.rooms), 0::bigint, 'owner B sees no rooms of A');
select is((select count(*) from public.invoices), 0::bigint, 'owner B sees no invoices of A');
select throws_ok(
  $$ insert into public.properties (owner_id, name, address, province)
     values ('a0000000-0000-4000-8000-00000000000a', 'Hack', 'x', 'y') $$,
  '42501', null, 'owner B cannot insert into owner A');
select throws_ok(
  format('select public.apply_payment(%L, 1000, %L)', (select invoice_id from fx), 'cash'),
  '42501', 'FORBIDDEN', 'owner B cannot record a payment on A''s invoice');

-- tenant sees only own data and cannot confirm payments
select pg_temp.login('c0000000-0000-4000-8000-00000000000c');
select is((select count(*) from public.invoices), 1::bigint, 'tenant sees exactly own invoice');
select is((select count(*) from public.rooms), 1::bigint, 'tenant sees exactly own room');
select is((select count(*) from public.properties), 1::bigint, 'tenant sees only the property of own room');
select throws_ok(
  format('insert into public.payments (owner_id, invoice_id, amount, method) values (%L, %L, 1, %L)',
         'a0000000-0000-4000-8000-00000000000a', (select invoice_id from fx), 'cash'),
  '42501', null, 'tenant cannot insert payments');
select throws_ok(
  format('select public.apply_payment(%L, 3000000, %L)', (select invoice_id from fx), 'bank_transfer'),
  '42501', 'FORBIDDEN', 'tenant cannot confirm a payment via RPC');

select * from finish();
rollback;
