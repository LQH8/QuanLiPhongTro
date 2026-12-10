-- Payment idempotency, overpayment capping and contract overlap.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);
\ir ../fixtures.psql

select pg_temp.login('a0000000-0000-4000-8000-00000000000a');
select lives_ok(
  format('select public.apply_payment(%L, 500000, %L, now(), null, %L)', (select invoice_id from fx), 'cash', 'key-1'),
  'first cash payment');
select lives_ok(
  format('select public.apply_payment(%L, 500000, %L, now(), null, %L)', (select invoice_id from fx), 'cash', 'key-1'),
  'retry with same idempotency key');
select is((select count(*) from public.payments), 1::bigint, 'only one payment recorded');
select is((select status from public.invoices), 'partially_paid', 'invoice partially paid');

select lives_ok(
  format('select public.apply_payment(%L, 9000000, %L, now(), null, %L)', (select invoice_id from fx), 'cash', 'key-2'),
  'overpayment is capped');
select is((select paid_amount from public.invoices), 3000000::bigint, 'paid_amount never exceeds total');

select throws_ok(
  format('select public.create_rental_contract(%L, %L, %L, current_date, current_date + 60, 1, 0, 5)',
         (select room_id from fx), (select tenant_id from fx), '{}'),
  'P0001', 'ROOM_NOT_AVAILABLE', 'overlapping active contract rejected');

select * from finish();
rollback;
