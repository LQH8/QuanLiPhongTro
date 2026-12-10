-- SmartHost AI — 0300: properties → buildings → floors → rooms, tenants, contracts
-- Every owned table has unique (owner_id, id); children reference (owner_id, parent_id) so the database
-- itself rejects cross-owner links even if application code is wrong.

create table public.properties (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references public.profiles (id) on delete restrict,
  name         text not null check (char_length(name) between 1 and 120),
  address      text not null check (char_length(address) between 1 and 255),
  ward         text,
  district     text,
  province     text not null,
  description  text,
  status       text not null default 'active' check (status in ('active', 'archived')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (owner_id, id)
);
create index properties_owner_idx on public.properties (owner_id, status);

create table public.buildings (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null,
  property_id   uuid not null,
  name          text not null check (char_length(name) between 1 and 120),
  code          text not null check (code ~ '^[A-Za-z0-9-]{1,20}$'),
  floors_count  integer not null default 1 check (floors_count between 1 and 100),
  status        text not null default 'active' check (status in ('active', 'archived')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, property_id, id),
  unique (property_id, code),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete restrict
);
create index buildings_owner_property_idx on public.buildings (owner_id, property_id);

create table public.floors (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null,
  building_id  uuid not null,
  name         text not null,
  level        integer not null check (level between -5 and 200),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (owner_id, id),
  unique (building_id, id),
  unique (building_id, level),
  foreign key (owner_id, building_id) references public.buildings (owner_id, id) on delete cascade
);

create table public.rooms (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null,
  property_id       uuid not null,
  building_id       uuid not null,
  floor_id          uuid,
  code              text not null check (char_length(code) between 1 and 20),
  area_m2           numeric(7, 2) check (area_m2 is null or area_m2 > 0),
  base_rent_amount  bigint not null default 0 check (base_rent_amount >= 0),
  deposit_amount    bigint not null default 0 check (deposit_amount >= 0),
  max_occupants     integer not null default 2 check (max_occupants between 1 and 20),
  status            text not null default 'vacant' check (status in ('vacant', 'occupied', 'reserved', 'maintenance')),
  amenities         text[] not null default '{}',
  description       text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (owner_id, id),
  unique (building_id, code),
  -- room's building must belong to the same owner AND the same property
  foreign key (owner_id, property_id, building_id) references public.buildings (owner_id, property_id, id) on delete restrict,
  foreign key (building_id, floor_id) references public.floors (building_id, id) on delete restrict
);
create index rooms_owner_status_idx on public.rooms (owner_id, status);
create index rooms_property_idx on public.rooms (property_id);

create table public.room_qr_codes (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null,
  room_id     uuid not null,
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  purpose     text not null check (purpose in ('room_info', 'tenant_onboarding', 'maintenance_report')),
  expires_at  timestamptz,
  revoked_at  timestamptz,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete cascade
);
create index room_qr_codes_room_idx on public.room_qr_codes (owner_id, room_id);

create table public.tenants (
  id                       uuid primary key default gen_random_uuid(),
  owner_id                 uuid not null references public.profiles (id) on delete restrict,
  user_id                  uuid references public.profiles (id) on delete set null,
  full_name                text not null check (char_length(full_name) between 1 and 120),
  phone                    text not null,
  email                    text,
  date_of_birth            date,
  gender                   text check (gender is null or gender in ('male', 'female', 'other')),
  -- HMAC-SHA256 (hex) of the CCCD number; the raw number is never stored
  id_number_hash           text check (id_number_hash is null or id_number_hash ~ '^[0-9a-f]{64}$'),
  id_number_last4          text check (id_number_last4 is null or id_number_last4 ~ '^\d{4}$'),
  id_consent_at            timestamptz,
  permanent_address        text,
  occupation               text,
  emergency_contact_name   text,
  emergency_contact_phone  text,
  status                   text not null default 'active' check (status in ('active', 'inactive')),
  notes                    text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, user_id),
  -- identity data requires consent
  check (id_number_hash is null or id_consent_at is not null)
);
create index tenants_owner_idx on public.tenants (owner_id, status);
create index tenants_user_idx on public.tenants (user_id) where user_id is not null;

create table public.rental_contracts (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null,
  room_id             uuid not null,
  primary_tenant_id   uuid not null,
  contract_no         text not null,
  start_date          date not null,
  end_date            date not null,
  rent_amount         bigint not null check (rent_amount >= 0),
  deposit_amount      bigint not null default 0 check (deposit_amount >= 0),
  billing_day         smallint not null default 5 check (billing_day between 1 and 28),
  payment_due_days    smallint not null default 5 check (payment_due_days between 0 and 30),
  status              text not null default 'draft' check (status in ('draft', 'active', 'expired', 'terminated')),
  terms               text,
  signed_at           timestamptz,
  terminated_at       timestamptz,
  termination_reason  text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, contract_no),
  check (end_date > start_date),
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete restrict,
  foreign key (owner_id, primary_tenant_id) references public.tenants (owner_id, id) on delete restrict,
  -- one active contract per room per day
  constraint rental_contracts_no_overlap exclude using gist (
    room_id with =,
    daterange(start_date, end_date, '[]') with &&
  ) where (status = 'active')
);
create index rental_contracts_owner_status_idx on public.rental_contracts (owner_id, status, end_date);
create index rental_contracts_room_idx on public.rental_contracts (room_id);

create table public.contract_tenants (
  owner_id     uuid not null,
  contract_id  uuid not null,
  tenant_id    uuid not null,
  is_primary   boolean not null default false,
  joined_at    date not null default current_date,
  left_at      date,
  created_at   timestamptz not null default now(),
  primary key (contract_id, tenant_id),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete cascade,
  foreign key (owner_id, tenant_id) references public.tenants (owner_id, id) on delete restrict
);
create index contract_tenants_tenant_idx on public.contract_tenants (tenant_id);

create table public.employee_assignments (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null,
  employee_id  uuid not null,
  property_id  uuid not null,
  building_id  uuid,
  created_at   timestamptz not null default now(),
  unique nulls not distinct (employee_id, property_id, building_id),
  foreign key (owner_id, employee_id) references public.employees (owner_id, id) on delete cascade,
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete cascade,
  foreign key (owner_id, property_id, building_id) references public.buildings (owner_id, property_id, id) on delete cascade
);
create index employee_assignments_employee_idx on public.employee_assignments (employee_id);
