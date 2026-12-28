-- Homi — 20261225000100: xóa phòng an toàn + "Ngừng sử dụng" (lưu trữ) phòng
-- docs/DATABASE_DESIGN.md §Vòng đời phòng
--
--   rooms.archived_at   null = đang dùng. Có giá trị = "Ngừng sử dụng": ẩn khỏi danh sách/3D/lấp đầy, không tính vào
--                       giới hạn gói, không nhận hợp đồng/chỉ số mới; hóa đơn, hợp đồng, chỉ số cũ giữ nguyên.
--                       Chỉ đổi qua archive_room()/restore_room() (trigger guard_room_archive).
--   delete_room         Xóa hẳn phòng CHƯA TỪNG DÙNG (không hợp đồng, hóa đơn, chỉ số, sửa chữa — các FK on delete
--                       restrict). Dịch vụ, thiết bị, mã QR của phòng xóa theo (cascade). Có lịch sử → ROOM_HAS_HISTORY.
--   archive_room        Phòng có lịch sử → ngừng sử dụng. Đang thuê/đã cọc/còn hợp đồng nháp|hiệu lực → ROOM_IN_USE.
--                       Thu hồi mã QR còn hiệu lực của phòng.
--   restore_room        Mở lại; kiểm tra giới hạn gói → PLAN_LIMIT_REACHED.
--   Tất cả: OWNER/MANAGER của chủ nhà sở hữu phòng (private.has_owner_access); ghi nhật ký qua trigger audit của rooms.
-- Rollback: drop function public.delete_room(uuid), public.archive_room(uuid), public.restore_room(uuid);
--           drop trigger guard_room_archive on public.rooms; drop trigger guard_room_active on public.rental_contracts;
--           drop trigger guard_room_active on public.utility_readings; drop function private.guard_room_archive(),
--           private.guard_room_active(); re-run the previous enforce_plan_limits / create_rooms_bulk;
--           alter table public.rooms drop column archived_at;

alter table public.rooms add column archived_at timestamptz;
create index rooms_owner_archived_idx on public.rooms (owner_id) where archived_at is not null;

-- ── archived_at is owned by archive_room() / restore_room() ───────────────
create or replace function private.guard_room_archive()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' and new.archived_at is not null)
     or (tg_op = 'UPDATE' and new.archived_at is distinct from old.archived_at
         and coalesce(current_setting('smarthost.room_op', true), '') <> 'on') then
    raise exception 'ROOM_ARCHIVE_MANAGED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger guard_room_archive before insert or update of archived_at on public.rooms
  for each row execute function private.guard_room_archive();

-- ── a "Ngừng sử dụng" room takes no new contract and no new meter reading ─
create or replace function private.guard_room_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.rooms r where r.id = new.room_id and r.archived_at is not null) then
    raise exception 'ROOM_ARCHIVED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger guard_room_active before insert on public.rental_contracts
  for each row execute function private.guard_room_active();
create trigger guard_room_active before insert on public.utility_readings
  for each row execute function private.guard_room_active();

-- ── plan limits: archived rooms do not count ──────────────────────────────
create or replace function private.enforce_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.subscription_plans;
  v_limit integer;
  v_count integer;
begin
  perform private.lock_owner(new.owner_id);
  v_plan := private.owner_plan(new.owner_id);
  if tg_table_name = 'rooms' then
    v_limit := v_plan.max_rooms;
    select count(*) into v_count from public.rooms where owner_id = new.owner_id and archived_at is null;
  elsif tg_table_name = 'properties' then
    v_limit := v_plan.max_properties;
    select count(*) into v_count from public.properties where owner_id = new.owner_id and status = 'active';
  elsif tg_table_name = 'employees' then
    v_limit := v_plan.max_employees;
    select count(*) into v_count from public.employees where owner_id = new.owner_id and status <> 'disabled';
  end if;
  if v_limit is not null and v_count >= v_limit then
    raise exception 'PLAN_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.create_rooms_bulk(
  p_owner_id uuid,
  p_building_id uuid,
  p_rooms jsonb,
  p_services jsonb default '[]'::jsonb
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_building public.buildings;
  v_plan public.subscription_plans;
  v_services jsonb := coalesce(p_services, '[]'::jsonb);
  v_n integer;
  v_current integer;
  v_codes text[];
  v_room jsonb;
  v_svc jsonb;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_assets integer := 0;
begin
  if p_owner_id is null or not private.has_owner_access(p_owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  select * into v_building from public.buildings b where b.id = p_building_id and b.owner_id = p_owner_id;
  if not found then
    perform private.forbid();
  end if;

  if p_rooms is null or jsonb_typeof(p_rooms) <> 'array' or jsonb_typeof(v_services) <> 'array' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  v_n := jsonb_array_length(p_rooms);
  if v_n < 1 or v_n > 200 or jsonb_array_length(v_services) > 20 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  -- plan limit for the whole batch up front (the per-row trigger still runs as the final guard)
  perform private.lock_owner(p_owner_id);
  v_plan := private.owner_plan(p_owner_id);
  select count(*) into v_current from public.rooms r where r.owner_id = p_owner_id and r.archived_at is null;
  if v_plan.max_rooms is not null and v_current + v_n > v_plan.max_rooms then
    raise exception 'PLAN_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  -- room codes: 1–20 chars, unique in the batch and in the building — compared trimmed + case-insensitive
  select array_agg(upper(btrim(e ->> 'code'))) into v_codes from jsonb_array_elements(p_rooms) e;
  if exists (select 1 from unnest(v_codes) c where c is null or char_length(c) not between 1 and 20) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if (select count(distinct c) from unnest(v_codes) c) <> v_n
     or exists (select 1 from public.rooms r where r.building_id = v_building.id and upper(btrim(r.code)) = any (v_codes)) then
    raise exception 'ROOM_CODE_TAKEN' using errcode = 'P0001';
  end if;

  -- services: the owner's own, active, not metered (điện/nước → utility_rates), each once, price ≥ 0
  if (select count(distinct e ->> 'service_id') from jsonb_array_elements(v_services) e) <> jsonb_array_length(v_services) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  for v_svc in select * from jsonb_array_elements(v_services) loop
    if not exists (
      select 1 from public.services s
      where s.owner_id = p_owner_id and s.id = (v_svc ->> 'service_id')::uuid and s.is_active and s.pricing_type <> 'metered'
    ) or coalesce((v_svc ->> 'unit_price_amount')::bigint, 0) < 0 then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
  end loop;

  for v_room in select * from jsonb_array_elements(p_rooms) loop
    if v_room -> 'assets' is not null and v_room -> 'assets' <> 'null'::jsonb
       and (jsonb_typeof(v_room -> 'assets') <> 'array' or jsonb_array_length(v_room -> 'assets') > 50) then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;

    -- floor ∈ building and numeric ranges are enforced by the rooms FK/check constraints (→ rollback)
    insert into public.rooms (owner_id, property_id, building_id, floor_id, code, area_m2, base_rent_amount,
                              deposit_amount, max_occupants, amenities, description)
    values (
      p_owner_id, v_building.property_id, v_building.id,
      nullif(v_room ->> 'floor_id', '')::uuid,
      btrim(v_room ->> 'code'),
      nullif(v_room ->> 'area_m2', '')::numeric,
      coalesce((v_room ->> 'base_rent_amount')::bigint, 0),
      coalesce((v_room ->> 'deposit_amount')::bigint, 0),
      coalesce((v_room ->> 'max_occupants')::integer, 2),
      coalesce(array(select jsonb_array_elements_text(coalesce(v_room -> 'amenities', '[]'::jsonb))), '{}'),
      nullif(btrim(v_room ->> 'description'), '')
    )
    returning id into v_id;
    v_ids := v_ids || v_id;

    insert into public.room_services (owner_id, room_id, service_id, unit_price_amount)
    select p_owner_id, v_id, (e ->> 'service_id')::uuid, (e ->> 'unit_price_amount')::bigint
    from jsonb_array_elements(v_services) e;

    insert into public.room_assets (owner_id, room_id, name, category, quantity, condition, compensation_amount, note, sort_order)
    select p_owner_id, v_id, btrim(a ->> 'name'), coalesce(a ->> 'category', 'other'), coalesce((a ->> 'quantity')::integer, 1),
           coalesce(a ->> 'condition', 'good'), coalesce((a ->> 'compensation_amount')::bigint, 0),
           nullif(btrim(a ->> 'note'), ''), (o - 1)::integer
    from jsonb_array_elements(case when jsonb_typeof(v_room -> 'assets') = 'array' then v_room -> 'assets' else '[]'::jsonb end)
         with ordinality as t(a, o);
    v_assets := v_assets + coalesce(jsonb_array_length(case when jsonb_typeof(v_room -> 'assets') = 'array' then v_room -> 'assets' end), 0);
  end loop;

  insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, after)
  values (p_owner_id, (select auth.uid()), 'rooms.bulk_create', 'buildings', v_building.id::text,
          jsonb_build_object('rooms', v_n, 'services', jsonb_array_length(v_services), 'assets', v_assets));
  return v_ids;
end;
$$;

-- ── delete a room that was never used ─────────────────────────────────────
create or replace function public.delete_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or not private.has_owner_access(v_room.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_room.status in ('occupied', 'reserved') then
    raise exception 'ROOM_IN_USE' using errcode = 'P0001';
  end if;
  begin
    delete from public.rooms where id = p_room_id;
  exception
    when restrict_violation or foreign_key_violation then
      -- contracts / invoices / readings / maintenance keep the room (on delete restrict)
      raise exception 'ROOM_HAS_HISTORY' using errcode = 'P0001';
  end;
end;
$$;

-- ── "Ngừng sử dụng" ───────────────────────────────────────────────────────
create or replace function public.archive_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found or not private.has_owner_access(v_room.owner_id, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  if v_room.archived_at is not null then
    return;
  end if;
  if v_room.status in ('occupied', 'reserved')
     or exists (select 1 from public.rental_contracts c where c.room_id = p_room_id and c.status in ('draft', 'active')) then
    raise exception 'ROOM_IN_USE' using errcode = 'P0001';
  end if;
  perform set_config('smarthost.room_op', 'on', true);
  update public.rooms set archived_at = now() where id = p_room_id;
  perform set_config('smarthost.room_op', 'off', true);
  update public.room_qr_codes set revoked_at = now() where room_id = p_room_id and revoked_at is null;
end;
$$;

create or replace function public.restore_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_room public.rooms;
  v_plan public.subscription_plans;
  v_count integer;
begin
  select owner_id into v_owner from public.rooms where id = p_room_id;
  if v_owner is null or not private.has_owner_access(v_owner, array['OWNER', 'MANAGER']) then
    perform private.forbid();
  end if;
  -- same lock order as the plan-limit trigger: owner first, then the row
  perform private.lock_owner(v_owner);
  select * into v_room from public.rooms where id = p_room_id for update;
  if v_room.archived_at is null then
    return;
  end if;
  v_plan := private.owner_plan(v_owner);
  select count(*) into v_count from public.rooms where owner_id = v_owner and archived_at is null;
  if v_plan.max_rooms is not null and v_count >= v_plan.max_rooms then
    raise exception 'PLAN_LIMIT_REACHED' using errcode = 'P0001';
  end if;
  perform set_config('smarthost.room_op', 'on', true);
  update public.rooms set archived_at = null where id = p_room_id;
  perform set_config('smarthost.room_op', 'off', true);
end;
$$;

revoke all on function private.guard_room_archive() from public, anon;
revoke all on function private.guard_room_active() from public, anon;
revoke all on function public.delete_room(uuid) from public, anon;
revoke all on function public.archive_room(uuid) from public, anon;
revoke all on function public.restore_room(uuid) from public, anon;
grant execute on function public.delete_room(uuid) to authenticated, service_role;
grant execute on function public.archive_room(uuid) to authenticated, service_role;
grant execute on function public.restore_room(uuid) to authenticated, service_role;
