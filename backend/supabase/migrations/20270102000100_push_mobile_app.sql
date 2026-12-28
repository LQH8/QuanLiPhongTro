-- Homi — 20270102000100: push notifications for the renter's mobile app (Expo push service)
-- docs/PUSH_NOTIFICATIONS.md · skills database-architect, multi-tenant-security
--
-- §1 push_subscriptions also holds Expo push tokens: endpoint = ExponentPushToken[…], no keys. The app saves one with
--    save_push_subscription(token, null, null); ownership, takeover and the 10-device cap are unchanged.
-- §2 private.push_tickets   Expo only says later (receipt, ~15 minutes) that an app was uninstalled

-- ════════════════════════════════════════════════════════════════════════════
-- §1
-- ════════════════════════════════════════════════════════════════════════════
alter table public.push_subscriptions
  alter column p256dh drop not null,
  alter column auth drop not null,
  drop constraint push_subscriptions_endpoint_check,
  add constraint push_subscriptions_endpoint_check check (
    char_length(endpoint) <= 1000
    and case
      when endpoint ~ '^Expo(nent)?PushToken\[' then
        endpoint ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$' and p256dh is null and auth is null
      else
        endpoint ~ '^https://(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))/[!-~]+$'
        and p256dh is not null and auth is not null
    end
  );

-- ════════════════════════════════════════════════════════════════════════════
-- §2
-- ════════════════════════════════════════════════════════════════════════════
create table private.push_tickets (
  ticket_id       text primary key check (char_length(ticket_id) <= 100),
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  created_at      timestamptz not null default now()
);
create index push_tickets_created_idx on private.push_tickets (created_at);
create index push_tickets_subscription_idx on private.push_tickets (subscription_id);
alter table private.push_tickets enable row level security;
revoke all on private.push_tickets from public, anon, authenticated;

-- p_tickets: [{"ticket": "…", "device": "<push_subscriptions.id>"}]
create or replace function public.save_push_tickets(p_tickets jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() then
    perform private.forbid();
  end if;
  insert into private.push_tickets (ticket_id, subscription_id)
  select t.ticket, s.id
    from jsonb_to_recordset(p_tickets) as t(ticket text, device uuid)
    join public.push_subscriptions s on s.id = t.device
   where t.ticket is not null
  on conflict do nothing;
end;
$$;

-- Hands out tickets old enough to have a receipt, once. Expo keeps receipts for a day.
create or replace function public.take_push_tickets()
returns table (ticket_id text, device_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_service_role() then
    perform private.forbid();
  end if;
  delete from private.push_tickets where created_at < now() - interval '1 day';
  return query
  delete from private.push_tickets t
   where t.ticket_id in (
     select x.ticket_id from private.push_tickets x
      where x.created_at < now() - interval '15 minutes'
      order by x.created_at limit 300 for update skip locked)
  returning t.ticket_id, t.subscription_id;
end;
$$;
revoke all on function public.save_push_tickets(jsonb), public.take_push_tickets() from public, anon, authenticated;
grant execute on function public.save_push_tickets(jsonb), public.take_push_tickets() to service_role;

-- ROLLBACK (manual, reviewed): drop functions public.save_push_tickets(jsonb), public.take_push_tickets();
--   drop table private.push_tickets; delete the ExponentPushToken rows; restore the check and NOT NULLs of 20270101000100.
