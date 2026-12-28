-- Renter portal + platform admin: contract requests, maintenance ratings, owner account lock, plans, monitoring.
-- Run: npx supabase test db  (needs the local stack / Docker). The same rules are also checked without Docker by
-- `npm run db:validate` (scripts/lib/portal-admin-checks.mjs).
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);
\ir ../fixtures.psql

-- extra actors: a platform admin
reset role;
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
values ('a1000000-0000-4000-8000-0000000000ad', 'admin@test.vn', '{"full_name":"Quản trị"}', now());
insert into public.user_roles (user_id, role) values ('a1000000-0000-4000-8000-0000000000ad', 'SUPER_ADMIN');
create temp table mx (id uuid);
grant all on mx to authenticated;
set local role authenticated;

-- ── contract requests ───────────────────────────────────────────────────────
select pg_temp.login('c0000000-0000-4000-8000-00000000000c');
select lives_ok(
  format('select public.create_contract_request(%L, %L, %L::date)', (select contract_id from fx), 'move_out', current_date + 20),
  'renter files a move-out request on own contract');
select throws_ok(
  format('select public.create_contract_request(%L, %L, %L::date)', (select contract_id from fx), 'move_out', current_date + 25),
  'P0001', 'CONTRACT_REQUEST_PENDING', 'only one pending request per kind');
select throws_ok(
  format('select public.create_contract_request(gen_random_uuid(), %L, %L::date)', 'renewal', current_date + 400),
  'P0001', 'CONTRACT_NOT_FOUND', 'unknown / foreign contract looks the same');
select throws_ok(
  format('insert into public.contract_requests (owner_id, contract_id, tenant_id, type, desired_date) values (%L, %L, %L, %L, current_date)',
         'a0000000-0000-4000-8000-00000000000a', (select contract_id from fx), (select tenant_id from fx), 'move_out'),
  '42501', null, 'renter cannot insert requests directly');
select is((select count(*) from public.contract_requests), 1::bigint, 'renter sees own request');

select pg_temp.login('b0000000-0000-4000-8000-00000000000b');
select is((select count(*) from public.contract_requests), 0::bigint, 'owner B sees no requests of A');
select throws_ok(
  format('select public.respond_contract_request(%L, %L)', (select id from public.contract_requests limit 1), 'accepted'),
  'P0001', null, 'owner B cannot answer');

select pg_temp.login('a0000000-0000-4000-8000-00000000000a');
select is((select count(*) from public.contract_requests), 1::bigint, 'owner A sees the request');
select is((select count(*) from public.notifications where type = 'contract_request'), 1::bigint, 'owner A was notified');

-- ── maintenance ratings ─────────────────────────────────────────────────────
select pg_temp.login('c0000000-0000-4000-8000-00000000000c');
insert into mx select public.create_maintenance_request((select room_id from fx), 'Đèn hỏng', 'Đèn không sáng', 'electric');
select throws_ok(format('select public.rate_maintenance_request(%L, 5)', (select id from mx)),
  'P0001', 'MAINTENANCE_NOT_COMPLETED', 'open repair cannot be rated');

select pg_temp.login('a0000000-0000-4000-8000-00000000000a');
update public.maintenance_requests set status = 'resolved', resolved_at = now() where id = (select id from mx);
select throws_ok(format('select public.rate_maintenance_request(%L, 5)', (select id from mx)),
  'P0001', 'MAINTENANCE_NOT_FOUND', 'owner cannot rate on behalf of the renter');
select throws_ok(format('update public.maintenance_requests set rating = 5, rated_at = now() where id = %L', (select id from mx)),
  '42501', 'FORBIDDEN', 'owner cannot write a rating directly');

select pg_temp.login('c0000000-0000-4000-8000-00000000000c');
select lives_ok(format('select public.rate_maintenance_request(%L, 4, %L)', (select id from mx), 'Nhanh'), 'renter rates the finished repair');
select throws_ok(format('select public.rate_maintenance_request(%L, 5)', (select id from mx)),
  'P0001', 'MAINTENANCE_ALREADY_RATED', 'only once');

-- ── plans ───────────────────────────────────────────────────────────────────
select throws_ok($$ insert into public.subscription_plans (code, name) values ('hack', 'Hack') $$,
  '42501', null, 'non-admin cannot create plans');
select pg_temp.login('a1000000-0000-4000-8000-0000000000ad');
select lives_ok($$ insert into public.subscription_plans (code, name, is_active) values ('starter', 'Khởi đầu', false) $$,
  'admin creates a plan');

-- ── owner account lock ──────────────────────────────────────────────────────
select pg_temp.login('b0000000-0000-4000-8000-00000000000b');
select throws_ok($$ select public.admin_set_owner_lock('a0000000-0000-4000-8000-00000000000a', true, 'Vi phạm điều khoản') $$,
  '42501', 'FORBIDDEN', 'owner cannot lock another owner');
select pg_temp.login('a1000000-0000-4000-8000-0000000000ad');
select lives_ok($$ select public.admin_set_owner_lock('a0000000-0000-4000-8000-00000000000a', true, 'Vi phạm điều khoản') $$,
  'admin locks owner A');
select pg_temp.login('a0000000-0000-4000-8000-00000000000a');
select is((select count(*) from public.rooms), 0::bigint, 'locked owner sees no rooms');
select pg_temp.login('c0000000-0000-4000-8000-00000000000c');
select is((select count(*) from public.invoices), 1::bigint, 'renter of a locked owner still sees the invoice');

-- ── monitoring ──────────────────────────────────────────────────────────────
select pg_temp.login('a0000000-0000-4000-8000-00000000000a');
select throws_ok('select public.admin_system_monitoring(7)', '42501', 'FORBIDDEN', 'monitoring is admin-only');
select is((select count(*) from public.cron_runs), 0::bigint, 'owners see no cron runs');

select * from finish();
rollback;
