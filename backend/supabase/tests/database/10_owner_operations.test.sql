-- Owner operations (migrations 20261216000100 … 0400): manual SePay matching, contract renewal, employee lock,
-- first-run setup writes. Run: npx supabase test db  (needs the local stack / Docker).
-- The same scenarios run without Docker in `npm run db:validate` (scripts/lib/owner-ops-checks.mjs).
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);
\ir ../fixtures.psql

-- a bank transfer for owner A that the webhook could not match (no payment code in the content)
reset role;
insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content,
  transfer_type, transaction_at, payload, match_status, error)
values ('a0000000-0000-4000-8000-00000000000a', 'sepay', 'pgtap-1', '0011001234567', 1000000, 'CK TIEN PHONG',
  'in', now(), '{}', 'unmatched', 'NO_PAYMENT_CODE');
create temp table ev as select id from public.payment_webhook_events where provider_event_id = 'pgtap-1';
-- employees need a paid plan (free plan: max_employees = 0)
insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
select 'a0000000-0000-4000-8000-00000000000a', id, 'active', now(), now() + interval '30 days'
from public.subscription_plans where code = 'pro';
grant select on ev to authenticated;
set local role authenticated;

-- ── manual matching ────────────────────────────────────────────────────────
select pg_temp.login('b0000000-0000-4000-8000-00000000000b');
select throws_ok(
  format('select public.match_webhook_event(%L, %L)', (select id from ev), (select invoice_id from fx)),
  '42501', 'FORBIDDEN', 'owner B cannot match owner A''s transfer');

select pg_temp.login('c0000000-0000-4000-8000-00000000000c');
select throws_ok(
  format('select public.match_webhook_event(%L, %L)', (select id from ev), (select invoice_id from fx)),
  '42501', 'FORBIDDEN', 'the renter cannot match a transfer');

select pg_temp.login('a0000000-0000-4000-8000-00000000000a');
select lives_ok(
  format('select public.match_webhook_event(%L, %L, %L)', (select id from ev), (select invoice_id from fx), 'Khách ghi sai nội dung'),
  'owner A matches the transfer to the invoice');
select is((select paid_amount from public.invoices), 1000000::bigint, 'paid_amount changed through the core only');
select is((select status from public.invoices), 'partially_paid', 'invoice partially paid');
select is((select match_status from public.payment_webhook_events where id = (select id from ev)), 'partial', 'event flagged partial');
select is((select count(*) from public.payments where webhook_event_id = (select id from ev)), 1::bigint, 'one payment for the event');
select throws_ok(
  format('select public.match_webhook_event(%L, %L)', (select id from ev), (select invoice_id from fx)),
  'P0001', 'EVENT_ALREADY_MATCHED', 'double match rejected');
select throws_ok(
  format('select public.apply_payment(%L, 1000, %L, now(), %L)', (select invoice_id from fx), 'bank_transfer', (select id from ev)),
  '42501', 'FORBIDDEN', 'a client still cannot attach an event through apply_payment');
select throws_ok(
  format('update public.payment_webhook_events set match_status = %L', 'matched'),
  '42501', null, 'events are not client-writable');

-- ── contract renewal (annex, 20261228000200) ─────────────────────────────────
select throws_ok(
  format('select public.propose_contract_amendment(%L, (select end_date from public.rental_contracts), null, null, null)', (select contract_id from fx)),
  'P0001', 'RENEWAL_END_DATE_INVALID', 'new end date must be after the current one');
select lives_ok(
  format('select public.confirm_paper_amendment(public.propose_contract_amendment(%L, current_date + 700, null, null, %L))', (select contract_id from fx), 'Gia hạn'),
  'owner records a signed paper annex');
select is((select end_date from public.rental_contracts), current_date + 700, 'end date extended');
select is((select status from public.contract_amendments), 'accepted', 'annex accepted');
select is((select count(*) from public.audit_logs where action = 'rental_contracts.amend'), 1::bigint, 'renewal audited');

select pg_temp.login('b0000000-0000-4000-8000-00000000000b');
select throws_ok(
  format('select public.propose_contract_amendment(%L, current_date + 900, null, null, null)', (select contract_id from fx)),
  '42501', 'FORBIDDEN', 'owner B cannot renew owner A''s contract');

-- ── employee lock ──────────────────────────────────────────────────────────
select pg_temp.login('a0000000-0000-4000-8000-00000000000a');
select lives_ok(
  $$ select public.invite_employee('Nhân viên', 'staff@test.vn', null, 'STAFF', array[(select property_id from fx)]) $$,
  'owner invites a staff member');
select throws_ok(
  format('select public.set_employee_locked(%L, true, %L)', (select id from public.employees limit 1), ''),
  'P0001', 'INVALID_INPUT', 'a reason is required to lock');
select is(
  public.set_employee_locked((select id from public.employees limit 1), true, 'Nghỉ việc'),
  'disabled', 'owner locks the employee');
select throws_ok(
  format('update public.employees set status = %L', 'active'),
  '42501', null, 'status is not directly writable');

-- ── setup writes ───────────────────────────────────────────────────────────
select throws_ok(
  $$ select public.set_utility_rate('a0000000-0000-4000-8000-00000000000a', null, 'electricity', 'tiered', null,
       '[{"from":5,"to":null,"unit_price_amount":2000}]'::jsonb) $$,
  'P0001', 'INVALID_TIERS', 'tiers must start at 0');

select pg_temp.login('b0000000-0000-4000-8000-00000000000b');
select throws_ok(
  $$ select public.save_bank_account('a0000000-0000-4000-8000-00000000000a', '970422', 'MB', 'MB Bank', '0123456789', 'X') $$,
  '42501', 'FORBIDDEN', 'owner B cannot add a bank account to owner A');

select * from finish();
rollback;
