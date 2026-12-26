-- AI usage recording + monthly plan quota (owner-side assistant).
--
-- Before: the chat route only rate-limited; ai_messages was never written, so subscription_plans.ai_monthly_quota
-- was shown on the subscription page but never enforced, and the usage counter always read 0.
--
-- Model:
--   * One ai_messages pair per answered question: role 'user' (the request, counted against the quota) and role
--     'assistant' (carries tokens_in / tokens_out). Content is NOT stored ('' — data minimisation: no screen reads
--     chat history, and questions may name tenants). One ai_conversations row per user per VN month.
--   * Quota = count of role 'user' rows of the owner (owner + managers + staff together) since the first day of the
--     current Asia/Ho_Chi_Minh month, against private.owner_plan(owner).ai_monthly_quota (null = unlimited).
--   * The route checks ai_quota_status() before calling the model and record_ai_usage() after, only when the
--     provider actually billed tokens. Concurrent requests can overshoot by at most the in-flight count (bounded by
--     the per-user rate limit) — a soft quota, never a financial ledger.
--   * Tenant-portal questions are not counted against the owner's plan (they stay under the per-user rate limit).
--   * Writes go only through record_ai_usage(): direct insert/update/delete on both tables is revoked, and the old
--     user-level delete policy is dropped, so deleting a conversation can no longer reset the month's count.
--
-- Rollback: drop function public.record_ai_usage(uuid, integer, integer, boolean);
--           drop function public.ai_quota_status(uuid); drop function private.ai_requests_this_month(uuid);
--           re-create the dropped policies from 20261207000700 and re-grant insert/update/delete to authenticated.

-- ── 1. lock down direct writes ──────────────────────────────────────────────
drop policy if exists ai_conversations_insert on public.ai_conversations;
drop policy if exists ai_conversations_update on public.ai_conversations;
drop policy if exists ai_conversations_delete on public.ai_conversations;
drop policy if exists ai_messages_insert on public.ai_messages;
revoke insert, update, delete, truncate on public.ai_conversations from public, anon, authenticated;
revoke insert, update, delete, truncate on public.ai_messages from public, anon, authenticated;
grant select on public.ai_conversations, public.ai_messages to authenticated;
grant all on public.ai_conversations, public.ai_messages to service_role;

create index if not exists ai_messages_owner_usage_idx on public.ai_messages (owner_id, created_at) where role = 'user';

-- ── 2. usage counter ────────────────────────────────────────────────────────
create or replace function private.ai_month_start()
returns timestamptz
language sql stable
set search_path = ''
as $$
  select (date_trunc('month', private.today_vn()::timestamp)) at time zone 'Asia/Ho_Chi_Minh';
$$;

create or replace function private.ai_requests_this_month(p_owner_id uuid)
returns integer
language sql stable security definer
set search_path = ''
as $$
  select count(*)::integer from public.ai_messages m
  where m.owner_id = p_owner_id and m.role = 'user' and m.created_at >= private.ai_month_start();
$$;

-- { used, quota (null = unlimited), allowed } for the caller's owner scope. Any OWNER/MANAGER/STAFF of the owner.
create or replace function public.ai_quota_status(p_owner_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_quota integer;
  v_used integer;
begin
  if (select auth.uid()) is null or not private.has_owner_access(p_owner_id) then
    perform private.forbid();
  end if;
  v_quota := (private.owner_plan(p_owner_id)).ai_monthly_quota;
  v_used := private.ai_requests_this_month(p_owner_id);
  return jsonb_build_object('used', v_used, 'quota', v_quota, 'allowed', v_quota is null or v_used < v_quota);
end;
$$;

-- Record one answered (or attempted-and-billed) question. Returns the month's count after recording.
create or replace function public.record_ai_usage(
  p_owner_id uuid,
  p_tokens_in integer,
  p_tokens_out integer,
  p_answered boolean default true
)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_conv uuid;
  v_month_start timestamptz := private.ai_month_start();
begin
  if v_uid is null or not private.has_owner_access(p_owner_id) then
    perform private.forbid();
  end if;
  if p_tokens_in is null or p_tokens_out is null or p_tokens_in < 0 or p_tokens_out < 0
     or p_tokens_in > 10000000 or p_tokens_out > 10000000 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  -- serialise per user so two answers in the same second share one conversation row
  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || v_uid::text, 0));

  select c.id into v_conv from public.ai_conversations c
  where c.owner_id = p_owner_id and c.user_id = v_uid and c.created_at >= v_month_start
  order by c.created_at desc limit 1;
  if v_conv is null then
    insert into public.ai_conversations (owner_id, user_id, title)
    values (p_owner_id, v_uid, 'Trợ lý Homi ' || to_char(private.today_vn(), 'MM/YYYY'))
    returning id into v_conv;
  else
    update public.ai_conversations set updated_at = now() where id = v_conv;
  end if;

  insert into public.ai_messages (owner_id, conversation_id, role, content, tokens_in, tokens_out)
  values (p_owner_id, v_conv, 'user', '',
          case when p_answered then null else p_tokens_in end,
          case when p_answered then null else p_tokens_out end);
  if p_answered then
    insert into public.ai_messages (owner_id, conversation_id, role, content, tokens_in, tokens_out)
    values (p_owner_id, v_conv, 'assistant', '', p_tokens_in, p_tokens_out);
  end if;

  return private.ai_requests_this_month(p_owner_id);
end;
$$;

revoke all on function private.ai_month_start() from public, anon;
revoke all on function private.ai_requests_this_month(uuid) from public, anon, authenticated;
grant execute on function private.ai_month_start() to authenticated, service_role;
grant execute on function private.ai_requests_this_month(uuid) to service_role;
revoke all on function public.ai_quota_status(uuid) from public, anon;
revoke all on function public.record_ai_usage(uuid, integer, integer, boolean) from public, anon;
grant execute on function public.ai_quota_status(uuid) to authenticated, service_role;
grant execute on function public.record_ai_usage(uuid, integer, integer, boolean) to authenticated, service_role;
