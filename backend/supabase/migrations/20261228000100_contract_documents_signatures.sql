-- Homi — 20261228000100: văn bản hợp đồng có phiên bản + bằng chứng ký (Luật Nhà ở 2023 Đ.163–164, LGDĐT 2023 Đ.8–10, 23).
-- Spec: docs/superpowers/specs/2026-12-25-contract-legal-compliance-design.md (D1–D4, D10)
--
--   * profiles.address                    địa chỉ chủ nhà in trên hợp đồng (Đ.163 k1); cột được phép tự sửa.
--   * rental_contracts.{deposit_refund_days, notice_days, payment_method}   điều khoản in trên văn bản.
--   * contract_documents                  ảnh chụp JSON bất biến của văn bản; DB tự băm sha256(content::text); phiên bản tăng dần.
--   * contract_signatures                 ai ký, bằng cách nào (in_app / portal / paper), mã băm văn bản lúc ký.
--   * create_rental_contract              KHÔNG còn tự đặt signed_at = now(): signed_at chỉ có khi chủ + người thuê chính
--                                         đã ký văn bản hợp đồng. Hợp đồng cũ giữ nguyên dữ liệu.
--   * contract_tenants                    số người đang ở ≤ rooms.max_occupants (ROOM_FULL) cho mọi đường thêm người.
--   * bucket contract-files (private)     ảnh/PDF bản giấy đã ký: {owner_id}/{contract_id}/{uuid}.{jpg|png|pdf}.
--
-- Rollback (chỉ khi chưa có dữ liệu thật):
--   drop function public.record_paper_signature(uuid, text, uuid, text); drop function public.sign_contract_document(uuid);
--   drop function public.issue_contract_document(uuid, text, jsonb); drop function private.after_document_signed(uuid);
--   drop table public.contract_signatures; drop table public.contract_documents;
--   drop trigger guard_room_capacity on public.contract_tenants; drop function private.guard_room_capacity();
--   alter table public.rental_contracts drop column deposit_refund_days, drop column notice_days, drop column payment_method;
--   alter table public.profiles drop column address; recreate create_rental_contract from 20261207000800.

-- ── columns ────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists address text check (address is null or char_length(address) <= 300);
grant update (full_name, phone, avatar_url, address) on public.profiles to authenticated;

alter table public.rental_contracts
  add column if not exists deposit_refund_days smallint not null default 30 check (deposit_refund_days between 0 and 90),
  add column if not exists notice_days smallint not null default 30 check (notice_days between 0 and 180),
  add column if not exists payment_method text not null default 'bank_transfer'
    check (payment_method in ('bank_transfer', 'cash', 'both'));

-- ── contract_documents ─────────────────────────────────────────────────────────────────────────────────────────────────
create table public.contract_documents (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null,
  contract_id   uuid not null,
  version       integer not null check (version >= 1),
  kind          text not null check (kind in ('contract', 'renewal_annex', 'termination_notice')),
  content       jsonb not null check (jsonb_typeof(content) = 'object'),
  content_hash  text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (owner_id, id),
  unique (contract_id, version),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict
);
create index contract_documents_contract_idx on public.contract_documents (contract_id, kind, version desc);

create table public.contract_signatures (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null,
  contract_id     uuid not null,
  document_id     uuid not null,
  party           text not null check (party in ('owner', 'tenant')),
  tenant_id       uuid,
  method          text not null check (method in ('in_app', 'portal', 'paper')),
  -- who pressed the button: the signer (in_app / portal) or the owner/manager who recorded a paper signature
  signer_user_id  uuid references public.profiles (id) on delete set null,
  signer_name     text not null check (char_length(signer_name) between 1 and 120),
  document_hash   text not null check (document_hash ~ '^[0-9a-f]{64}$'),
  evidence_path   text check (evidence_path is null or char_length(evidence_path) <= 300),
  signed_at       timestamptz not null default now(),
  foreign key (owner_id, document_id) references public.contract_documents (owner_id, id) on delete restrict,
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict,
  foreign key (owner_id, tenant_id) references public.tenants (owner_id, id) on delete restrict,
  check ((party = 'tenant') = (tenant_id is not null)),
  check (method <> 'portal' or party = 'tenant'),
  check (evidence_path is null or method = 'paper')
);
create unique index contract_signatures_once
  on public.contract_signatures (document_id, party, coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index contract_signatures_contract_idx on public.contract_signatures (contract_id);

-- documents and signatures are evidence: nobody edits or deletes them, not even through a definer function
create trigger immutable before update or delete on public.contract_documents
  for each row execute function private.block_audit_mutation();
create trigger immutable before update or delete on public.contract_signatures
  for each row execute function private.block_audit_mutation();
create trigger audit after insert on public.contract_documents
  for each row execute function private.audit_row();
create trigger audit after insert on public.contract_signatures
  for each row execute function private.audit_row();

-- Contracts the caller lives under now, or stayed on until the contract ended. my_contract_ids() also returns contracts
-- of a roommate who moved out earlier; those people must not see what is agreed after they left.
create or replace function private.my_current_contract_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select ct.contract_id
  from public.contract_tenants ct
  join public.tenants t on t.id = ct.tenant_id
  join public.rental_contracts c on c.id = ct.contract_id
  where t.user_id = (select auth.uid())
    and (ct.left_at is null or (c.status <> 'active' and ct.left_at >= c.end_date));
$$;

-- documents of those contracts + the ones issued while a former roommate still lived there
create or replace function private.my_contract_document_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select d.id
  from public.contract_documents d
  join public.contract_tenants ct on ct.contract_id = d.contract_id
  join public.tenants t on t.id = ct.tenant_id
  where t.user_id = (select auth.uid())
    and (d.contract_id in (select private.my_current_contract_ids())
         or (d.created_at at time zone 'Asia/Ho_Chi_Minh')::date <= ct.left_at);
$$;
revoke all on function private.my_current_contract_ids(), private.my_contract_document_ids() from public, anon;
grant execute on function private.my_current_contract_ids(), private.my_contract_document_ids() to authenticated, service_role;

alter table public.contract_documents enable row level security;
alter table public.contract_signatures enable row level security;
create policy contract_documents_select on public.contract_documents for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or id in (select private.my_contract_document_ids())
  );
create policy contract_signatures_select on public.contract_signatures for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or document_id in (select private.my_contract_document_ids())
  );
revoke insert, update, delete, truncate on public.contract_documents, public.contract_signatures from public, anon, authenticated;
grant select on public.contract_documents, public.contract_signatures to authenticated;
grant all on public.contract_documents, public.contract_signatures to service_role;

-- ── room capacity (D10) ────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function private.guard_room_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer;
  v_count integer;
begin
  if new.left_at is not null then
    return new;
  end if;
  select r.max_occupants into v_max
    from public.rental_contracts c join public.rooms r on r.id = c.room_id
   where c.id = new.contract_id and c.status in ('draft', 'active');
  if v_max is null then
    return new;
  end if;
  select count(*) + 1 into v_count from public.contract_tenants
   where contract_id = new.contract_id and left_at is null and tenant_id <> new.tenant_id;
  if v_count > v_max then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger guard_room_capacity before insert or update of left_at on public.contract_tenants
  for each row execute function private.guard_room_capacity();

-- ── create_rental_contract: terms on the document, no fake signed_at ──────────────────────────────────────────────────
drop function if exists public.create_rental_contract(uuid, uuid, uuid[], date, date, bigint, bigint, integer, integer, text);
create or replace function public.create_rental_contract(
  p_room_id uuid,
  p_primary_tenant_id uuid,
  p_co_tenant_ids uuid[],
  p_start_date date,
  p_end_date date,
  p_rent_amount bigint,
  p_deposit_amount bigint,
  p_billing_day integer,
  p_payment_due_days integer default 5,
  p_terms text default null,
  p_deposit_refund_days integer default 30,
  p_notice_days integer default 30,
  p_payment_method text default 'bank_transfer'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_contract uuid;
  v_tenant uuid;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or not private.has_owner_access(v_room.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_room.status = 'maintenance' then
    raise exception 'ROOM_NOT_AVAILABLE' using errcode = 'P0001';
  end if;
  if p_rent_amount < 0 or p_deposit_amount < 0 or p_end_date <= p_start_date
     or coalesce(p_deposit_refund_days, 30) not between 0 and 90 or coalesce(p_notice_days, 30) not between 0 and 180
     or coalesce(p_payment_method, 'bank_transfer') not in ('bank_transfer', 'cash', 'both') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  begin
    insert into public.rental_contracts (
      owner_id, room_id, primary_tenant_id, contract_no, start_date, end_date, rent_amount, deposit_amount,
      billing_day, payment_due_days, status, terms, signed_at, deposit_refund_days, notice_days, payment_method
    ) values (
      v_room.owner_id, p_room_id, p_primary_tenant_id, private.next_contract_no(v_room.owner_id, p_start_date),
      p_start_date, p_end_date, p_rent_amount, p_deposit_amount, p_billing_day, coalesce(p_payment_due_days, 5),
      'active', p_terms, null, coalesce(p_deposit_refund_days, 30), coalesce(p_notice_days, 30),
      coalesce(p_payment_method, 'bank_transfer')
    ) returning id into v_contract;
  exception
    when exclusion_violation then
      raise exception 'ROOM_NOT_AVAILABLE' using errcode = 'P0001';
    when foreign_key_violation then
      perform private.forbid(); -- tenant belongs to another owner
  end;

  insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at)
  values (v_room.owner_id, v_contract, p_primary_tenant_id, true, p_start_date);

  foreach v_tenant in array coalesce(p_co_tenant_ids, '{}') loop
    if v_tenant <> p_primary_tenant_id then
      insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at)
      values (v_room.owner_id, v_contract, v_tenant, false, p_start_date)
      on conflict do nothing;
    end if;
  end loop;

  perform set_config('smarthost.contract_op', 'on', true);
  update public.rooms
     set status = case when p_start_date <= private.today_vn() then 'occupied' else 'reserved' end
   where id = p_room_id;
  perform set_config('smarthost.contract_op', 'off', true);

  return v_contract;
end;
$$;
revoke all on function public.create_rental_contract(uuid, uuid, uuid[], date, date, bigint, bigint, integer, integer, text, integer, integer, text) from public, anon;
grant execute on function public.create_rental_contract(uuid, uuid, uuid[], date, date, bigint, bigint, integer, integer, text, integer, integer, text) to authenticated, service_role;

-- ── issue a document ───────────────────────────────────────────────────────────────────────────────────────────────────
-- The server builds the JSON (buildContractDocument); the database checks it names this contract, numbers it and hashes
-- it. A signed contract document is final: further changes go through an annex.
create or replace function public.issue_contract_document(p_contract_id uuid, p_kind text, p_content jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rental_contracts;
  v_id uuid;
  v_version integer;
  v_user uuid;
begin
  select * into v_c from public.rental_contracts where id = p_contract_id for update;
  if not found or not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if p_kind is null or p_kind not in ('contract', 'renewal_annex', 'termination_notice')
     or p_content is null or jsonb_typeof(p_content) <> 'object'
     or p_content ->> 'kind' is distinct from p_kind or p_content ->> 'contractNo' is distinct from v_c.contract_no
     or octet_length(p_content::text) > 200000 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_kind = 'contract' and v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  -- real signatures on the latest version, not signed_at: contracts from before this table carry a signed_at too
  if p_kind = 'contract' and exists (
    select 1 from public.contract_documents d
     where d.contract_id = v_c.id and d.kind = 'contract'
       and d.version = (select max(x.version) from public.contract_documents x where x.contract_id = v_c.id and x.kind = 'contract')
       and exists (select 1 from public.contract_signatures g where g.document_id = d.id and g.party = 'owner')
       and exists (select 1 from public.contract_signatures g where g.document_id = d.id and g.party = 'tenant' and g.tenant_id = v_c.primary_tenant_id)
  ) then
    raise exception 'DOCUMENT_ALREADY_SIGNED' using errcode = 'P0001';
  end if;

  select coalesce(max(version), 0) + 1 into v_version from public.contract_documents where contract_id = v_c.id;
  insert into public.contract_documents (owner_id, contract_id, version, kind, content, content_hash, created_by)
  values (v_c.owner_id, v_c.id, v_version, p_kind, p_content,
          encode(extensions.digest(p_content::text, 'sha256'), 'hex'), (select auth.uid()))
  returning id into v_id;

  select t.user_id into v_user from public.tenants t where t.id = v_c.primary_tenant_id;
  perform private.notify(v_c.owner_id, v_user, 'contract_document_issued',
    case p_kind when 'contract' then 'Hợp đồng chờ bạn xác nhận'
                when 'renewal_annex' then 'Phụ lục gia hạn chờ bạn xác nhận'
                else 'Thông báo về hợp đồng thuê' end,
    'Hợp đồng ' || v_c.contract_no || ': mở mục Hợp đồng để đọc và xác nhận.',
    jsonb_build_object('contractId', v_c.id, 'documentId', v_id));
  return v_id;
end;
$$;
revoke all on function public.issue_contract_document(uuid, text, jsonb) from public, anon;
grant execute on function public.issue_contract_document(uuid, text, jsonb) to authenticated, service_role;

-- ── after a signature: a fully signed contract document sets rental_contracts.signed_at ────────────────────────────────
create or replace function private.after_document_signed(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.contract_documents;
  v_c public.rental_contracts;
  v_owner timestamptz;
  v_tenant timestamptz;
begin
  select * into v_doc from public.contract_documents where id = p_document_id;
  select * into v_c from public.rental_contracts where id = v_doc.contract_id;
  select max(signed_at) into v_owner from public.contract_signatures where document_id = v_doc.id and party = 'owner';
  select max(signed_at) into v_tenant from public.contract_signatures
   where document_id = v_doc.id and party = 'tenant' and tenant_id = v_c.primary_tenant_id;
  if v_owner is null or v_tenant is null then
    return;
  end if;
  if v_doc.kind = 'contract' then
    update public.rental_contracts set signed_at = greatest(v_owner, v_tenant) where id = v_c.id;
  end if;
end;
$$;
revoke all on function private.after_document_signed(uuid) from public, anon, authenticated;

-- the latest version of its kind is the only one that can still be signed
create or replace function private.signable_document(p_document_id uuid)
returns public.contract_documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.contract_documents;
begin
  select * into v_doc from public.contract_documents where id = p_document_id;
  if not found then
    perform private.forbid();
  end if;
  if exists (
    select 1 from public.contract_documents d
     where d.contract_id = v_doc.contract_id and d.kind = v_doc.kind and d.version > v_doc.version
  ) then
    raise exception 'DOCUMENT_SUPERSEDED' using errcode = 'P0001';
  end if;
  return v_doc;
end;
$$;
revoke all on function private.signable_document(uuid) from public, anon, authenticated;

-- ── sign with the caller's own account ────────────────────────────────────────────────────────────────────────────────
-- OWNER/MANAGER of the contract → the landlord's signature (in_app); a renter listed on the contract → their own
-- signature (portal). Anyone else sees "not found".
create or replace function public.sign_contract_document(p_document_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.contract_documents;
  v_c public.rental_contracts;
  v_uid uuid := (select auth.uid());
  v_tenant public.tenants;
  v_id uuid;
  v_name text;
begin
  select * into v_doc from public.contract_documents where id = p_document_id;
  if not found or v_uid is null then
    perform private.forbid();
  end if;
  select * into v_c from public.rental_contracts where id = v_doc.contract_id for update;
  if private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    v_doc := private.signable_document(p_document_id);
    if v_doc.kind <> 'termination_notice' and v_c.status <> 'active' then
      raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
    end if;
    -- the landlord signs: the owner's name, whoever of the owner's staff confirms
    select coalesce(nullif(trim(p.full_name), ''), 'Bên cho thuê') into v_name from public.profiles p where p.id = v_c.owner_id;
    begin
      insert into public.contract_signatures (owner_id, contract_id, document_id, party, tenant_id, method, signer_user_id, signer_name, document_hash)
      values (v_c.owner_id, v_c.id, v_doc.id, 'owner', null, 'in_app', v_uid, v_name, v_doc.content_hash)
      returning id into v_id;
    exception when unique_violation then
      raise exception 'ALREADY_SIGNED' using errcode = 'P0001';
    end;
  else
    select t.* into v_tenant from public.tenants t
      join public.contract_tenants ct on ct.tenant_id = t.id and ct.contract_id = v_c.id
     where t.user_id = v_uid
       and (ct.left_at is null or (v_c.status <> 'active' and ct.left_at >= v_c.end_date))
     limit 1;
    if not found then
      perform private.forbid();
    end if;
    v_doc := private.signable_document(p_document_id);
    if v_doc.kind <> 'termination_notice' and v_c.status <> 'active' then
      raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
    end if;
    begin
      insert into public.contract_signatures (owner_id, contract_id, document_id, party, tenant_id, method, signer_user_id, signer_name, document_hash)
      values (v_c.owner_id, v_c.id, v_doc.id, 'tenant', v_tenant.id, 'portal', v_uid, v_tenant.full_name, v_doc.content_hash)
      returning id into v_id;
    exception when unique_violation then
      raise exception 'ALREADY_SIGNED' using errcode = 'P0001';
    end;
    perform private.notify(v_c.owner_id, v_c.owner_id, 'contract_document_signed', 'Người thuê đã xác nhận văn bản',
      v_tenant.full_name || ' đã xác nhận ' || case v_doc.kind when 'renewal_annex' then 'phụ lục gia hạn' when 'termination_notice' then 'thông báo' else 'hợp đồng' end
        || ' ' || v_c.contract_no || '.',
      jsonb_build_object('contractId', v_c.id, 'documentId', v_doc.id));
  end if;
  perform private.after_document_signed(v_doc.id);
  return v_id;
end;
$$;
revoke all on function public.sign_contract_document(uuid) from public, anon;
grant execute on function public.sign_contract_document(uuid) to authenticated, service_role;

-- ── record a signature made on paper ──────────────────────────────────────────────────────────────────────────────────
-- OWNER/MANAGER attests that a party signed the printed copy of THIS version; an optional scan is kept as evidence.
create or replace function public.record_paper_signature(p_document_id uuid, p_party text, p_tenant_id uuid, p_evidence_path text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.contract_documents;
  v_c public.rental_contracts;
  v_id uuid;
  v_name text;
begin
  select * into v_doc from public.contract_documents where id = p_document_id;
  if not found then
    perform private.forbid();
  end if;
  select * into v_c from public.rental_contracts where id = v_doc.contract_id for update;
  if not private.has_owner_access(v_c.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  v_doc := private.signable_document(p_document_id);
  if v_doc.kind <> 'termination_notice' and v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if p_party is null or p_party not in ('owner', 'tenant') or (p_party = 'tenant') <> (p_tenant_id is not null)
     or (p_evidence_path is not null and p_evidence_path !~ (
       '^' || v_c.owner_id::text || '/' || v_c.id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$'
     )) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if p_party = 'tenant' then
    select t.full_name into v_name from public.tenants t
      join public.contract_tenants ct on ct.tenant_id = t.id and ct.contract_id = v_c.id
     where t.id = p_tenant_id
       and (ct.left_at is null or (v_c.status <> 'active' and ct.left_at >= v_c.end_date));
    if v_name is null then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
  else
    select coalesce(nullif(trim(p.full_name), ''), 'Bên cho thuê') into v_name from public.profiles p where p.id = v_c.owner_id;
  end if;
  begin
    insert into public.contract_signatures (owner_id, contract_id, document_id, party, tenant_id, method, signer_user_id, signer_name, document_hash, evidence_path)
    values (v_c.owner_id, v_c.id, v_doc.id, p_party, p_tenant_id, 'paper', (select auth.uid()), v_name, v_doc.content_hash, p_evidence_path)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'ALREADY_SIGNED' using errcode = 'P0001';
  end;
  perform private.after_document_signed(v_doc.id);
  return v_id;
end;
$$;
revoke all on function public.record_paper_signature(uuid, text, uuid, text) from public, anon;
grant execute on function public.record_paper_signature(uuid, text, uuid, text) to authenticated, service_role;

-- ── storage: contract-files ────────────────────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contract-files', 'contract-files', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create policy contract_files_owner_read on storage.objects for select to authenticated
  using (
    bucket_id = 'contract-files'
    and (
      private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
      or exists (
        select 1 from public.contract_signatures g
         where g.evidence_path = name and g.document_id in (select private.my_contract_document_ids())
      )
    )
  );
create policy contract_files_owner_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'contract-files'
    and private.has_owner_access(private.object_owner(name), array['OWNER', 'MANAGER'])
    and exists (
      select 1 from public.rental_contracts c
       where c.id = private.try_uuid(split_part(name, '/', 2)) and c.owner_id = private.object_owner(name)
    )
  );
