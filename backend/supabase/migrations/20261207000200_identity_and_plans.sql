-- SmartHost AI — 0200: identity, roles, plans, subscriptions, verification, employees

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  email       text,
  phone       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.user_roles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        text not null check (role in ('SUPER_ADMIN', 'OWNER', 'MANAGER', 'STAFF', 'TENANT')),
  created_at  timestamptz not null default now(),
  unique (user_id, role)
);
create index user_roles_user_idx on public.user_roles (user_id);

create table public.subscription_plans (
  id                    uuid primary key default gen_random_uuid(),
  code                  text not null unique check (code ~ '^[a-z0-9_]+$'),
  name                  text not null,
  description           text,
  price_monthly_amount  bigint not null default 0 check (price_monthly_amount >= 0),
  price_yearly_amount   bigint not null default 0 check (price_yearly_amount >= 0),
  max_properties        integer check (max_properties is null or max_properties >= 0),
  max_rooms             integer check (max_rooms is null or max_rooms >= 0),
  max_employees         integer check (max_employees is null or max_employees >= 0),
  ai_monthly_quota      integer check (ai_monthly_quota is null or ai_monthly_quota >= 0),
  features              text[] not null default '{}',
  is_active             boolean not null default true,
  sort_order            integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table public.subscriptions (
  id                    uuid primary key default gen_random_uuid(),
  owner_id              uuid not null references public.profiles (id) on delete restrict,
  plan_id               uuid not null references public.subscription_plans (id) on delete restrict,
  status                text not null check (status in ('trialing', 'active', 'past_due', 'cancelled', 'expired')),
  current_period_start  timestamptz not null,
  current_period_end    timestamptz not null,
  cancel_at             timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (current_period_end > current_period_start)
);
-- at most one live subscription per owner
create unique index subscriptions_one_live_per_owner
  on public.subscriptions (owner_id) where status in ('trialing', 'active', 'past_due');

create table public.owner_verifications (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles (id) on delete restrict,
  status            text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  business_name     text,
  tax_code          text check (tax_code is null or tax_code ~ '^\d{10}(\d{3})?$'),
  id_number_last4   text check (id_number_last4 is null or id_number_last4 ~ '^\d{4}$'),
  document_paths    text[] not null default '{}',
  submitted_at      timestamptz not null default now(),
  reviewed_by       uuid references public.profiles (id) on delete set null,
  reviewed_at       timestamptz,
  rejection_reason  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (status <> 'rejected' or rejection_reason is not null)
);
create unique index owner_verifications_one_pending
  on public.owner_verifications (owner_id) where status = 'pending';

create table public.employees (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete restrict,
  user_id     uuid references public.profiles (id) on delete set null,
  full_name   text not null check (char_length(full_name) between 1 and 120),
  phone       text,
  email       text not null,
  role        text not null check (role in ('MANAGER', 'STAFF')),
  status      text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  invited_at  timestamptz not null default now(),
  joined_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, email),
  unique (owner_id, user_id),
  check (user_id is null or user_id <> owner_id)
);
create index employees_user_idx on public.employees (user_id) where status = 'active';
