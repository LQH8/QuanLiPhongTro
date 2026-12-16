-- Homi — 20261216000800: platform admin — plan editing audit, cron run log, system monitoring
-- docs/DATABASE_DESIGN.md §2 (cron_runs), §4 (admin_system_monitoring), §7
-- Additive only. Rollback block at the end.
--
-- Security model
--   * subscription_plans: SUPER_ADMIN already has insert/update through RLS (plans_admin_insert / plans_admin_update,
--     20261207000700); there is still no DELETE grant (plans are deactivated, never deleted — subscriptions reference them).
--     New here: every create/edit is written to audit_logs by the standard trigger.
--   * cron_runs: system table written ONLY by the server with the secret key (service role) from the cron Route Handlers.
--     SUPER_ADMIN may read it; nobody else (no owner data in it).
--   * admin_system_monitoring(): SUPER_ADMIN only. Returns aggregates + the latest problem webhook events WITHOUT the
--     transfer content / payload (may contain renters' names) and with the bank account masked to its last 4 digits.

-- ── plans: audit every change ────────────────────────────────────────────────
create trigger audit after insert or update on public.subscription_plans
  for each row execute function private.audit_row();

-- ── cron run log ──────────────────────────────────────────────────────────
create table public.cron_runs (
  id             bigint generated always as identity primary key,
  job_name       text not null check (job_name ~ '^[a-z0-9_.-]{1,64}$'),
  status         text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  rows_affected  integer check (rows_affected is null or rows_affected >= 0),
  -- short, non-sensitive error code/message (never a stack trace or SQL)
  error          text check (error is null or char_length(error) <= 500),
  request_id     text check (request_id is null or char_length(request_id) <= 64),
  check (status = 'running' or finished_at is not null)
);
create index cron_runs_job_idx on public.cron_runs (job_name, started_at desc);
create index cron_runs_failed_idx on public.cron_runs (started_at desc) where status = 'failed';

alter table public.cron_runs enable row level security;
create policy cron_runs_select on public.cron_runs for select to authenticated
  using ((select private.is_super_admin()));
revoke all on public.cron_runs from anon, authenticated;
grant select on public.cron_runs to authenticated;          -- rows still filtered by RLS (admins only)
grant all on public.cron_runs to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ── monitoring snapshot for /admin/monitoring ──────────────────────────────
create or replace function public.admin_system_monitoring(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 90);
  v_since timestamptz := now() - make_interval(days => v_days);
begin
  if not private.is_super_admin() then perform private.forbid(); end if;
  return jsonb_build_object(
    'days', v_days,
    'webhooks', jsonb_build_object(
      'byStatus', coalesce((
        select jsonb_object_agg(match_status, n) from (
          select w.match_status, count(*) as n from public.payment_webhook_events w
          where w.received_at >= v_since group by w.match_status
        ) x), '{}'::jsonb),
      'withError', (select count(*) from public.payment_webhook_events w where w.received_at >= v_since and w.error is not null),
      'problems', coalesce((
        select jsonb_agg(row_to_json(x) order by x."receivedAt" desc) from (
          select w.id, w.provider_event_id as "providerEventId", w.amount, w.match_status as "matchStatus",
                 left(w.error, 200) as error, w.received_at as "receivedAt", w.transfer_type as "transferType",
                 right(w.account_number, 4) as "accountLast4", p.full_name as "ownerName"
            from public.payment_webhook_events w
            left join public.profiles p on p.id = w.owner_id
           where w.received_at >= v_since and (w.error is not null or w.match_status in ('unmatched', 'manual'))
           order by w.received_at desc
           limit 50
        ) x), '[]'::jsonb)
    ),
    'ai', jsonb_build_object(
      'conversations', (select count(distinct m.conversation_id) from public.ai_messages m where m.created_at >= v_since),
      'userMessages', (select count(*) from public.ai_messages m where m.created_at >= v_since and m.role = 'user'),
      'assistantMessages', (select count(*) from public.ai_messages m where m.created_at >= v_since and m.role = 'assistant'),
      'tokensIn', (select coalesce(sum(m.tokens_in), 0) from public.ai_messages m where m.created_at >= v_since),
      'tokensOut', (select coalesce(sum(m.tokens_out), 0) from public.ai_messages m where m.created_at >= v_since),
      'activeOwners', (select count(distinct m.owner_id) from public.ai_messages m where m.created_at >= v_since),
      'byDay', coalesce((
        select jsonb_agg(jsonb_build_object('day', d.day, 'messages', d.messages, 'tokensIn', d.tokens_in, 'tokensOut', d.tokens_out) order by d.day)
        from (
          select (m.created_at at time zone 'Asia/Ho_Chi_Minh')::date as day, count(*) filter (where m.role = 'user') as messages,
                 coalesce(sum(m.tokens_in), 0) as tokens_in, coalesce(sum(m.tokens_out), 0) as tokens_out
            from public.ai_messages m where m.created_at >= v_since group by 1
        ) d), '[]'::jsonb)
    ),
    'cron', jsonb_build_object(
      'latest', coalesce((
        select jsonb_agg(row_to_json(x) order by x."jobName") from (
          select distinct on (c.job_name) c.job_name as "jobName", c.status, c.started_at as "startedAt",
                 c.finished_at as "finishedAt", c.rows_affected as "rowsAffected", c.error
            from public.cron_runs c order by c.job_name, c.started_at desc
        ) x), '[]'::jsonb),
      'failures', coalesce((
        select jsonb_agg(row_to_json(x) order by x."startedAt" desc) from (
          select c.id, c.job_name as "jobName", c.started_at as "startedAt", c.error
            from public.cron_runs c where c.status = 'failed' and c.started_at >= v_since
           order by c.started_at desc limit 20
        ) x), '[]'::jsonb),
      'runs', (select count(*) from public.cron_runs c where c.started_at >= v_since)
    )
  );
end;
$$;

revoke execute on function public.admin_system_monitoring(integer) from public, anon;
grant execute on function public.admin_system_monitoring(integer) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): drop function public.admin_system_monitoring(integer); drop table public.cron_runs;
--   drop trigger audit on public.subscription_plans;
-- ────────────────────────────────────────────────────────────────────────────
