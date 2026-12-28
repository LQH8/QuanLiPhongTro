-- Homi — 20261216000500: renter requests on a contract ("Yêu cầu gia hạn" / "Báo chuyển đi")
-- docs/DATABASE_DESIGN.md §2 (contract_requests), §4 (create_contract_request, respond_contract_request)
-- Additive only. Rollback block at the end.
--
-- Security model
--   * A renter files a request ONLY through public.create_contract_request(): the function derives owner_id, tenant_id and
--     the contract from the caller's own login (tenants.user_id = auth.uid() + contract_tenants, not moved out). Nothing
--     about ownership is taken from the request. Another renter's / owner's contract → CONTRACT_NOT_FOUND (no existence oracle).
--   * No INSERT/UPDATE/DELETE grant for `authenticated`: rows change only inside the two SECURITY DEFINER functions.
--   * SELECT: OWNER/MANAGER of the owner (contract.manage) and the renters named on the row. STAFF and other owners see nothing.
--   * The owner gets an in-app notification (owner side handles the request later; respond_contract_request is ready for it).

create table public.contract_requests (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references public.profiles (id) on delete restrict,
  contract_id    uuid not null,
  tenant_id      uuid not null,
  requested_by   uuid references public.profiles (id) on delete set null,
  type           text not null check (type in ('renewal', 'move_out')),
  -- renewal: the new end date the renter asks for; move_out: the day the renter plans to hand the room back
  desired_date   date not null,
  note           text check (note is null or char_length(note) <= 1000),
  status         text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  response_note  text check (response_note is null or char_length(response_note) <= 1000),
  responded_by   uuid references public.profiles (id) on delete set null,
  responded_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, contract_id) references public.rental_contracts (owner_id, id) on delete restrict,
  foreign key (owner_id, tenant_id) references public.tenants (owner_id, id) on delete restrict,
  check ((status = 'pending') = (responded_at is null))
);
-- one open request of each kind per contract
create unique index contract_requests_one_pending on public.contract_requests (contract_id, type) where status = 'pending';
create index contract_requests_owner_idx on public.contract_requests (owner_id, status, created_at desc);
create index contract_requests_tenant_idx on public.contract_requests (tenant_id, created_at desc);

create trigger set_updated_at before update on public.contract_requests
  for each row execute function private.set_updated_at();
create trigger audit after insert or update or delete on public.contract_requests
  for each row execute function private.audit_row();

alter table public.contract_requests enable row level security;
create policy contract_requests_select on public.contract_requests for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or tenant_id in (select private.my_tenant_ids())
  );
-- no insert/update/delete policies: writes only through the functions below

revoke all on public.contract_requests from anon, authenticated;
grant select on public.contract_requests to authenticated;
grant all on public.contract_requests to service_role;

-- ── renter files a request ─────────────────────────────────────────────────
create or replace function public.create_contract_request(
  p_contract_id uuid, p_type text, p_desired_date date, p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_c public.rental_contracts;
  v_tenant uuid;
  v_room text;
  v_name text;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if v_uid is null then perform private.forbid(); end if;
  -- the caller must currently live under this contract (not moved out)
  select c.* into v_c
    from public.rental_contracts c
   where c.id = p_contract_id
     and exists (
       select 1 from public.contract_tenants ct join public.tenants t on t.id = ct.tenant_id
        where ct.contract_id = c.id and ct.left_at is null and t.user_id = v_uid
     )
   for update;
  if not found then
    raise exception 'CONTRACT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_c.status <> 'active' then
    raise exception 'CONTRACT_NOT_ACTIVE' using errcode = 'P0001';
  end if;
  if p_type is null or p_type not in ('renewal', 'move_out') or p_desired_date is null
     or (v_note is not null and char_length(v_note) > 1000) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  -- renewal: the new end date lies after the current one; move-out: not in the past (VN business day)
  if (p_type = 'renewal' and p_desired_date <= v_c.end_date)
     or (p_type = 'move_out' and p_desired_date < private.today_vn()) then
    raise exception 'INVALID_DATE' using errcode = 'P0001';
  end if;

  select t.id, t.full_name into v_tenant, v_name
    from public.contract_tenants ct join public.tenants t on t.id = ct.tenant_id
   where ct.contract_id = v_c.id and ct.left_at is null and t.user_id = v_uid
   order by ct.is_primary desc, t.id
   limit 1;

  begin
    insert into public.contract_requests (owner_id, contract_id, tenant_id, requested_by, type, desired_date, note)
    values (v_c.owner_id, v_c.id, v_tenant, v_uid, p_type, p_desired_date, v_note)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'CONTRACT_REQUEST_PENDING' using errcode = 'P0001';
  end;

  select r.code into v_room from public.rooms r where r.id = v_c.room_id;
  perform private.notify(
    v_c.owner_id, v_c.owner_id, 'contract_request',
    case p_type when 'renewal' then 'Yêu cầu gia hạn hợp đồng' else 'Người thuê báo chuyển đi' end,
    'Phòng ' || coalesce(v_room, '') || ' · ' || coalesce(v_name, '') || ': ' ||
      case p_type when 'renewal' then 'muốn gia hạn đến ' else 'dự kiến trả phòng ngày ' end ||
      to_char(p_desired_date, 'DD/MM/YYYY'),
    jsonb_build_object('requestId', v_id, 'contractId', v_c.id, 'type', p_type)
  );
  return v_id;
end;
$$;

-- ── owner / manager answers (UI on the owner side comes later) ────────────────
create or replace function public.respond_contract_request(
  p_request_id uuid, p_decision text, p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.contract_requests;
  v_tenant_user uuid;
begin
  select * into v_r from public.contract_requests where id = p_request_id for update;
  if not found or not private.has_owner_access(v_r.owner_id, array['OWNER', 'MANAGER']) then
    raise exception 'CONTRACT_REQUEST_NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_decision is null or p_decision not in ('accepted', 'declined') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if v_r.status <> 'pending' then
    raise exception 'INVALID_STATE' using errcode = 'P0001';
  end if;
  update public.contract_requests
     set status = p_decision, response_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''),
         responded_by = (select auth.uid()), responded_at = now()
   where id = v_r.id;

  select t.user_id into v_tenant_user from public.tenants t where t.id = v_r.tenant_id;
  perform private.notify(
    v_r.owner_id, v_tenant_user, 'contract_request_answered',
    case v_r.type when 'renewal' then 'Phản hồi yêu cầu gia hạn' else 'Phản hồi báo chuyển đi' end,
    case p_decision when 'accepted' then 'Chủ nhà đã đồng ý.' else 'Chủ nhà chưa đồng ý.' end ||
      coalesce(' ' || nullif(trim(coalesce(p_note, '')), ''), ''),
    jsonb_build_object('requestId', v_r.id, 'decision', p_decision)
  );
  return v_r.id;
end;
$$;

revoke execute on function public.create_contract_request(uuid, text, date, text),
  public.respond_contract_request(uuid, text, text) from public, anon;
grant execute on function public.create_contract_request(uuid, text, date, text),
  public.respond_contract_request(uuid, text, text) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- ROLLBACK (manual, reviewed): drop function public.respond_contract_request(uuid, text, text);
--   drop function public.create_contract_request(uuid, text, date, text); drop table public.contract_requests;
-- ────────────────────────────────────────────────────────────────────────────
