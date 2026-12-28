-- ════════════════════════════════════════════════════════════════════════════
-- C3 of the contract-legal batch (docs/superpowers/specs/2026-12-25-contract-legal-compliance-design.md, D8, D9, D11)
--
--  • consent_records: proof of the renter's consent for the CCCD data (hash + last 4 digits), purpose
--    'identity_contract' = "đối chiếu danh tính và lập hợp đồng thuê" (Luật BVDLCN 91/2025 Đ.9). Recorded
--    automatically when tenants.id_consent_at is set (owner side = the renter signed the paper form), or by the renter
--    in the portal (grant_my_id_consent). withdraw_my_id_consent erases the hash + last 4 digits and tells the owner.
--  • tenants.residence_registered_on / residence_expires_on: đăng ký tạm trú (Luật Cư trú 2020 Đ.27–28) for the
--    dashboard reminders.
--  • properties.fire_safety_checklist: the owner's PCCC checklist per property (Luật PCCC&CNCH 2024).
-- The electricity price cap (D7) is a reference constant in @smarthost/shared (legal.ts), not a table.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.tenants
  add column residence_registered_on date,
  add column residence_expires_on date,
  add constraint tenants_residence_dates check (
    residence_expires_on is null or residence_registered_on is null or residence_expires_on > residence_registered_on
  );
grant insert (residence_registered_on, residence_expires_on), update (residence_registered_on, residence_expires_on)
  on public.tenants to authenticated;

alter table public.properties
  add column fire_safety_checklist jsonb not null default '{}'::jsonb
    check (jsonb_typeof(fire_safety_checklist) = 'object' and pg_column_size(fire_safety_checklist) <= 4096);

-- ── consent records ─────────────────────────────────────────────────────────
create table public.consent_records (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.profiles (id) on delete restrict,
  tenant_id        uuid not null,
  purpose          text not null check (purpose in ('identity_contract')),
  content_version  text not null default 'v1' check (char_length(content_version) <= 20),
  channel          text not null check (channel in ('portal', 'paper')),
  granted_at       timestamptz not null default now(),
  collected_by     uuid references public.profiles (id) on delete set null,
  withdrawn_at     timestamptz,
  withdrawn_by     uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, tenant_id) references public.tenants (owner_id, id) on delete restrict
);
create index consent_records_tenant_idx on public.consent_records (tenant_id, granted_at desc);
create unique index consent_records_one_active on public.consent_records (tenant_id, purpose, channel) where withdrawn_at is null;

create trigger audit after insert or update or delete on public.consent_records
  for each row execute function private.audit_row();

alter table public.consent_records enable row level security;
create policy consent_records_select on public.consent_records for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or tenant_id in (select private.my_tenant_ids())
  );
revoke all on public.consent_records from anon, authenticated;
grant select on public.consent_records to authenticated;
grant all on public.consent_records to service_role;

-- id_consent_at set (owner form, or the portal function below) → a consent record of that channel
create or replace function private.record_id_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel text := coalesce(nullif(current_setting('smarthost.consent_channel', true), ''), 'paper');
begin
  if new.id_consent_at is not null and (tg_op = 'INSERT' or old.id_consent_at is null) then
    insert into public.consent_records (owner_id, tenant_id, purpose, channel, granted_at, collected_by)
    values (new.owner_id, new.id, 'identity_contract', v_channel, new.id_consent_at, (select auth.uid()))
    on conflict (tenant_id, purpose, channel) where withdrawn_at is null do nothing;
  end if;
  return null;
end;
$$;
create trigger record_id_consent after insert or update of id_consent_at on public.tenants
  for each row execute function private.record_id_consent();

-- ── the renter, in the portal ───────────────────────────────────────────────
create or replace function public.grant_my_id_consent()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_t record;
  v_n integer := 0;
begin
  if v_uid is null or not exists (select 1 from public.tenants where user_id = v_uid) then
    perform private.forbid();
  end if;
  perform set_config('smarthost.consent_channel', 'portal', true);
  for v_t in select id, owner_id, id_consent_at from public.tenants where user_id = v_uid for update loop
    if v_t.id_consent_at is null then
      update public.tenants set id_consent_at = now() where id = v_t.id; -- trigger records the portal consent
    else
      insert into public.consent_records (owner_id, tenant_id, purpose, channel, collected_by)
      values (v_t.owner_id, v_t.id, 'identity_contract', 'portal', v_uid)
      on conflict (tenant_id, purpose, channel) where withdrawn_at is null do nothing;
    end if;
    v_n := v_n + 1;
  end loop;
  perform set_config('smarthost.consent_channel', '', true);
  return v_n;
end;
$$;

create or replace function public.withdraw_my_id_consent()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_t record;
  v_n integer := 0;
begin
  if v_uid is null or not exists (select 1 from public.tenants where user_id = v_uid) then
    perform private.forbid();
  end if;
  for v_t in select id, owner_id, full_name from public.tenants where user_id = v_uid for update loop
    update public.consent_records set withdrawn_at = now(), withdrawn_by = v_uid
     where tenant_id = v_t.id and withdrawn_at is null;
    -- the data the consent covered goes with it
    update public.tenants set id_number_hash = null, id_number_last4 = null, id_consent_at = null where id = v_t.id;
    perform private.notify(v_t.owner_id, v_t.owner_id, 'consent_withdrawn', 'Người thuê rút đồng ý dữ liệu CCCD',
      v_t.full_name || ' đã rút đồng ý lưu thông tin CCCD. Homi đã xóa mã đối chiếu và 4 số cuối; hãy xóa ảnh/bản sao CCCD bạn đang giữ.',
      jsonb_build_object('tenantId', v_t.id));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.grant_my_id_consent(), public.withdraw_my_id_consent() from public, anon;
grant execute on function public.grant_my_id_consent(), public.withdraw_my_id_consent() to authenticated, service_role;
revoke all on function private.record_id_consent() from public, anon, authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): drop trigger record_id_consent on public.tenants; drop function
--   private.record_id_consent(), public.grant_my_id_consent(), public.withdraw_my_id_consent();
--   drop table public.consent_records; alter table public.properties drop column fire_safety_checklist;
--   alter table public.tenants drop constraint tenants_residence_dates, drop column residence_registered_on,
--   drop column residence_expires_on.
-- ────────────────────────────────────────────────────────────────────────────
