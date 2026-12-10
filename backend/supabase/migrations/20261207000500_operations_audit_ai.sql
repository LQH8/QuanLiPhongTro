-- SmartHost AI — 0500: maintenance, notifications, audit log, AI conversations

create table public.maintenance_requests (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null,
  room_id               uuid not null,
  tenant_id             uuid,
  reported_by           uuid references public.profiles (id) on delete set null,
  title                 text not null check (char_length(title) between 1 and 120),
  description           text not null check (char_length(description) between 1 and 2000),
  category              text not null check (category in ('electric', 'plumbing', 'furniture', 'appliance', 'internet', 'other')),
  priority              text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status                text not null default 'open'
                        check (status in ('open', 'assigned', 'in_progress', 'resolved', 'closed', 'cancelled')),
  assigned_employee_id  uuid,
  photo_paths           text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  cost_amount           bigint check (cost_amount is null or cost_amount >= 0),
  resolved_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete restrict,
  foreign key (owner_id, tenant_id) references public.tenants (owner_id, id) on delete set null (tenant_id),
  foreign key (owner_id, assigned_employee_id) references public.employees (owner_id, id) on delete set null (assigned_employee_id)
);
create index maintenance_owner_status_idx on public.maintenance_requests (owner_id, status, created_at desc);
create index maintenance_room_idx on public.maintenance_requests (room_id);

create table public.notifications (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid references public.profiles (id) on delete cascade,
  recipient_user_id  uuid not null references public.profiles (id) on delete cascade,
  type               text not null,
  title              text not null,
  body               text not null,
  data               jsonb not null default '{}',
  channel            text not null default 'in_app' check (channel in ('in_app', 'email', 'push', 'zalo')),
  status             text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'read')),
  attempts           integer not null default 0 check (attempts >= 0),
  sent_at            timestamptz,
  read_at            timestamptz,
  created_at         timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_user_id, created_at desc);
create index notifications_outbox_idx on public.notifications (status, created_at) where status = 'pending';

-- Append-only. Written by triggers (SECURITY DEFINER); no client write grants.
create table public.audit_logs (
  id           bigint generated always as identity primary key,
  owner_id     uuid,
  actor_id     uuid,
  action       text not null,
  entity_type  text not null,
  entity_id    text,
  before       jsonb,
  after        jsonb,
  ip           text,
  user_agent   text,
  created_at   timestamptz not null default now()
);
create index audit_logs_owner_idx on public.audit_logs (owner_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

create table public.ai_conversations (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  title       text not null default 'Cuộc trò chuyện mới',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (owner_id, id)
);
create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);

create table public.ai_messages (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null,
  conversation_id  uuid not null,
  role             text not null check (role in ('user', 'assistant', 'tool')),
  content          text not null,
  tool_calls       jsonb,
  tokens_in        integer check (tokens_in is null or tokens_in >= 0),
  tokens_out       integer check (tokens_out is null or tokens_out >= 0),
  created_at       timestamptz not null default now(),
  foreign key (owner_id, conversation_id) references public.ai_conversations (owner_id, id) on delete cascade
);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);
