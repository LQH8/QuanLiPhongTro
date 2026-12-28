-- Homi — 20270101000100: push notifications to phones and browsers (Web Push)
-- docs/DATABASE_DESIGN.md · skills database-architect, multi-tenant-security
--
-- §1 push_subscriptions   one row per browser / phone that turned notifications on
-- §2 private.push_queue   notifications waiting to be pushed; filled by a trigger on public.notifications
-- §3 wake-up              pg_net calls POST /api/push/dispatch right after the transaction commits
-- §4 claim / finish       the web server (service role) takes a batch, sends it, reports back

-- ════════════════════════════════════════════════════════════════════════════
-- §1 A device belongs to a person, not to a landlord (staff may work for two): no owner_id, isolated by user_id.
--    The server later POSTs to `endpoint`, so only the hosts of real push services are accepted (no SSRF).
-- ════════════════════════════════════════════════════════════════════════════
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  endpoint    text not null unique check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))/[!-~]+$'
  ),
  p256dh      text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}=?$'),
  auth        text not null check (auth ~ '^[A-Za-z0-9_-]{22}(==)?$'),
  created_at  timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id, created_at desc);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
-- the keys are never read back by a client
grant select (id, user_id, endpoint, created_at), delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Saves this browser for the signed-in person. The same browser used by someone else before moves to the new person,
-- so the previous one stops receiving here. At most 10 devices each: the oldest goes.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then
    perform private.forbid();
  end if;
  insert into public.push_subscriptions as s (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now()
  returning s.id into v_id;
  delete from public.push_subscriptions
   where user_id = v_uid and id <> v_id
     and id not in (select x.id from public.push_subscriptions x where x.user_id = v_uid and x.id <> v_id order by x.created_at desc limit 9);
  return v_id;
end;
$$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- §2 Only notifications whose recipient has a device are queued.
-- ════════════════════════════════════════════════════════════════════════════
create table private.push_queue (
  notification_id uuid primary key references public.notifications (id) on delete cascade,
  attempts        integer not null default 0,
  claimed_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index push_queue_created_idx on private.push_queue (created_at);
alter table private.push_queue enable row level security;
revoke all on private.push_queue from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- §3 Address and secret live in Vault (push_dispatch_url, push_dispatch_secret), never in a migration. Without them, or
--    without pg_net, nothing is called and the daily cron sends what is waiting. pg_net sends after commit.
-- ════════════════════════════════════════════════════════════════════════════
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end;
$$;

create or replace function private.wake_push()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    return;
  end if;
  execute $q$select max(decrypted_secret) filter (where name = 'push_dispatch_url'),
                    max(decrypted_secret) filter (where name = 'push_dispatch_secret')
               from vault.decrypted_secrets where name in ('push_dispatch_url', 'push_dispatch_secret')$q$
    into v_url, v_secret;
  if v_url is null or v_secret is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 10000)'
    using v_url, jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret);
end;
$$;

-- Runs inside invoicing and payment transactions: a push problem must never undo them.
create or replace function private.queue_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into private.push_queue (notification_id)
    select n.id from new_rows n
     where n.channel = 'in_app'
       and exists (select 1 from public.push_subscriptions s where s.user_id = n.recipient_user_id)
    on conflict do nothing;
    if found then
      perform private.wake_push();
    end if;
  exception when others then
    raise warning 'queue_push failed: %', sqlstate;
  end;
  return null;
end;
$$;
create trigger queue_push after insert on public.notifications
  referencing new table as new_rows
  for each statement execute function private.queue_push();
revoke all on function private.wake_push(), private.queue_push() from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- §4 A claimed row is hidden from other workers for 5 minutes, then tried again, 3 times at most. Dropped without sending:
--    older than a day, already read, or a locked recipient.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.claim_push_batch(p_limit integer default 50)
returns table (notification_id uuid, owner_id uuid, recipient_user_id uuid, type text, title text, body text, data jsonb, devices jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_service_role() then
    perform private.forbid();
  end if;
  delete from private.push_queue q
   using public.notifications n
   join public.profiles p on p.id = n.recipient_user_id
   where n.id = q.notification_id
     and (q.claimed_at is null or q.claimed_at < now() - interval '5 minutes')
     and (q.created_at < now() - interval '1 day' or q.attempts >= 3 or n.read_at is not null or p.locked_at is not null);
  return query
  with picked as (
    select q.notification_id from private.push_queue q
     where q.claimed_at is null or q.claimed_at < now() - interval '5 minutes'
     order by q.created_at
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
     for update skip locked
  ), claimed as (
    update private.push_queue q set claimed_at = now(), attempts = q.attempts + 1
      from picked where q.notification_id = picked.notification_id
    returning q.notification_id
  )
  select n.id, n.owner_id, n.recipient_user_id, n.type, n.title, n.body, n.data,
         coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                     from public.push_subscriptions s where s.user_id = n.recipient_user_id), '[]'::jsonb)
    from claimed c join public.notifications n on n.id = c.notification_id;
end;
$$;

-- p_done: finished notifications. p_gone: devices the push service says no longer exist.
create or replace function public.finish_push_batch(p_done uuid[], p_gone uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() then
    perform private.forbid();
  end if;
  delete from private.push_queue where notification_id = any (p_done);
  delete from public.push_subscriptions where id = any (p_gone);
end;
$$;
revoke all on function public.claim_push_batch(integer), public.finish_push_batch(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.claim_push_batch(integer), public.finish_push_batch(uuid[], uuid[]) to service_role;

-- ROLLBACK (manual, reviewed): drop trigger queue_push on public.notifications; drop functions private.queue_push(),
--   private.wake_push(), public.claim_push_batch(integer), public.finish_push_batch(uuid[], uuid[]),
--   public.save_push_subscription(text, text, text); drop tables private.push_queue, public.push_subscriptions;
--   delete the two push_dispatch_* secrets from Vault.
