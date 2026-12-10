-- SmartHost AI — 0400: services, utilities, invoices, payments, webhook events
-- Money: bigint VND. Invoice paid_amount changes ONLY through apply_payment()/reverse_payment().

create table public.services (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references public.profiles (id) on delete restrict,
  name               text not null check (char_length(name) between 1 and 80),
  code               text not null check (code ~ '^[a-z0-9_]{1,30}$'),
  unit               text not null,
  pricing_type       text not null check (pricing_type in ('fixed', 'per_person', 'metered')),
  unit_price_amount  bigint not null check (unit_price_amount >= 0),
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, code)
);

create table public.room_services (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null,
  room_id            uuid not null,
  service_id         uuid not null,
  unit_price_amount  bigint check (unit_price_amount is null or unit_price_amount >= 0),
  quantity           numeric(10, 2) not null default 1 check (quantity > 0),
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (room_id, service_id),
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete cascade,
  foreign key (owner_id, service_id) references public.services (owner_id, id) on delete restrict
);

create table public.utility_rates (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references public.profiles (id) on delete restrict,
  property_id        uuid,
  utility_type       text not null check (utility_type in ('electricity', 'water')),
  pricing_model      text not null check (pricing_model in ('flat', 'tiered')),
  unit_price_amount  bigint check (unit_price_amount is null or unit_price_amount >= 0),
  tiers              jsonb check (tiers is null or jsonb_typeof(tiers) = 'array'),
  effective_from     date not null,
  effective_to       date,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete cascade,
  check ((pricing_model = 'flat' and unit_price_amount is not null) or (pricing_model = 'tiered' and tiers is not null)),
  check (effective_to is null or effective_to > effective_from)
);
create index utility_rates_lookup_idx on public.utility_rates (owner_id, utility_type, effective_from desc);

create table public.utility_readings (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null,
  room_id         uuid not null,
  utility_type    text not null check (utility_type in ('electricity', 'water')),
  period          date not null check (extract(day from period) = 1),
  previous_value  numeric(12, 2) not null check (previous_value >= 0),
  current_value   numeric(12, 2) not null check (current_value >= 0),
  meter_reset     boolean not null default false,
  photo_path      text,
  source          text not null default 'manual' check (source in ('manual', 'ocr')),
  ocr_confidence  real check (ocr_confidence is null or (ocr_confidence >= 0 and ocr_confidence <= 1)),
  recorded_by     uuid references public.profiles (id) on delete set null,
  confirmed_by    uuid references public.profiles (id) on delete set null,
  confirmed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (owner_id, id),
  unique (room_id, utility_type, period),
  check (meter_reset or current_value >= previous_value),
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete restrict
);
create index utility_readings_owner_period_idx on public.utility_readings (owner_id, period);

create table public.bank_accounts (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles (id) on delete restrict,
  bank_bin        text not null check (bank_bin ~ '^\d{6}$'),
  bank_code       text not null,
  bank_name       text not null,
  account_number  text not null check (account_number ~ '^\d{4,19}$'),
  account_name    text not null,
  is_default      boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (bank_bin, account_number)
);
create unique index bank_accounts_one_default on public.bank_accounts (owner_id) where is_default;
create index bank_accounts_account_number_idx on public.bank_accounts (account_number);

create table public.invoices (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null,
  contract_id      uuid not null,
  room_id          uuid not null,
  tenant_id        uuid not null,
  invoice_no       text not null,
  period           date not null check (extract(day from period) = 1),
  issue_date       date,
  due_date         date,
  status           text not null default 'draft'
                   check (status in ('draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void')),
  subtotal_amount  bigint not null default 0 check (subtotal_amount >= 0),
  discount_amount  bigint not null default 0 check (discount_amount >= 0),
  total_amount     bigint not null default 0,
  paid_amount      bigint not null default 0,
  payment_code     text not null unique check (payment_code ~ '^SH[0-9A-HJKMNP-TV-Z]{8}$'),
  notes            text,
  issued_at        timestamptz,
  voided_at        timestamptz,
  void_reason      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, invoice_no),
  check (total_amount = greatest(subtotal_amount - discount_amount, 0)),
  check (paid_amount >= 0 and paid_amount <= total_amount),
  check (status <> 'void' or (voided_at is not null and void_reason is not null)),
  check (status = 'draft' or status = 'void' or (issue_date is not null and due_date is not null)),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict,
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete restrict,
  foreign key (owner_id, tenant_id) references public.tenants (owner_id, id) on delete restrict
);
-- one live invoice per contract per month (void ones don't count) — makes generation idempotent
create unique index invoices_one_per_contract_period on public.invoices (contract_id, period) where status <> 'void';
create index invoices_owner_status_idx on public.invoices (owner_id, status, period desc);
create index invoices_tenant_idx on public.invoices (tenant_id);
create index invoices_due_idx on public.invoices (due_date) where status in ('issued', 'partially_paid');

create table public.invoice_items (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid not null,
  invoice_id          uuid not null,
  item_type           text not null check (item_type in ('rent', 'electricity', 'water', 'service', 'other', 'discount')),
  description         text not null check (char_length(description) between 1 and 255),
  quantity            numeric(12, 2) not null default 1,
  unit_price_amount   bigint not null,
  amount              bigint not null,
  service_id          uuid,
  utility_reading_id  uuid,
  sort_order          integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check ((item_type = 'discount' and amount <= 0) or (item_type <> 'discount' and amount >= 0)),
  foreign key (owner_id, invoice_id) references public.invoices (owner_id, id) on delete cascade,
  foreign key (owner_id, service_id) references public.services (owner_id, id) on delete restrict,
  foreign key (owner_id, utility_reading_id) references public.utility_readings (owner_id, id) on delete restrict
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id, sort_order);

create table public.payment_webhook_events (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid references public.profiles (id) on delete restrict,
  provider            text not null check (provider in ('sepay')),
  provider_event_id   text not null,
  account_number      text not null,
  amount              bigint not null check (amount >= 0),
  content             text not null default '',
  reference_code      text,
  transfer_type       text not null check (transfer_type in ('in', 'out')),
  transaction_at      timestamptz not null,
  payload             jsonb not null,
  match_status        text not null default 'unmatched'
                      check (match_status in ('unmatched', 'matched', 'partial', 'overpaid', 'ignored', 'manual')),
  matched_invoice_id  uuid references public.invoices (id) on delete set null,
  processed_at        timestamptz,
  error               text,
  received_at         timestamptz not null default now(),
  -- the idempotency guarantee for webhook retries / duplicates
  unique (provider, provider_event_id)
);
create index payment_webhook_events_owner_idx on public.payment_webhook_events (owner_id, received_at desc);
create index payment_webhook_events_match_idx on public.payment_webhook_events (match_status) where match_status in ('unmatched', 'manual', 'overpaid', 'partial');

create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null,
  invoice_id        uuid not null,
  amount            bigint not null check (amount > 0),
  method            text not null check (method in ('bank_transfer', 'cash', 'other')),
  status            text not null default 'confirmed' check (status in ('confirmed', 'reversed')),
  paid_at           timestamptz not null default now(),
  webhook_event_id  uuid references public.payment_webhook_events (id) on delete restrict,
  reference         text,
  idempotency_key   text,
  recorded_by       uuid references public.profiles (id) on delete set null,
  notes             text,
  reversed_at       timestamptz,
  reverse_reason    text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (owner_id, idempotency_key),
  check (status <> 'reversed' or (reversed_at is not null and reverse_reason is not null)),
  foreign key (owner_id, invoice_id) references public.invoices (owner_id, id) on delete restrict
);
create unique index payments_one_per_event_invoice
  on public.payments (webhook_event_id, invoice_id) where status = 'confirmed' and webhook_event_id is not null;
create index payments_owner_paid_idx on public.payments (owner_id, paid_at desc);
create index payments_invoice_idx on public.payments (invoice_id);
