-- Homi — 20261224000100: thiết bị bàn giao của phòng (room_assets) + tạo nhiều phòng nguyên tử (create_rooms_bulk)
-- docs/DATABASE_DESIGN.md §Thiết bị bàn giao · spec docs/superpowers/specs/2026-12-24-room-bulk-create-assets-design.md
--
--   room_assets         Danh sách thiết bị khi bàn giao phòng: số lượng, tình trạng, giá trị đền bù MỖI cái (VND).
--                       Nguồn đối chiếu cho quyết toán trả phòng (trừ cọc) — không tự sinh khoản thu nào.
--                       Quyền: OWNER/MANAGER thêm/sửa/xóa · STAFF (khu được giao) xem + chỉ đổi tình trạng/ghi chú
--                       (trigger guard_room_asset_staff) · người thuê chỉ xem phòng đang thuê của mình.
--   create_rooms_bulk   OWNER/MANAGER. Một lần gọi = một transaction: rooms → room_services → room_assets.
--                       Bất kỳ lỗi nào (mã trùng, vượt gói, giá trị sai, dịch vụ không hợp lệ) → không phòng nào được tạo.
--                       p_owner_id lấy từ session phía server; hàm tự kiểm tra caller có quyền với owner đó.
-- Rollback: drop function public.create_rooms_bulk(uuid, uuid, jsonb, jsonb); drop table public.room_assets;
--           drop function private.guard_room_asset_staff();

-- ── room_assets ──────────────────────────────────────────────────────────────
create table public.room_assets (
  id                   uuid primary key default gen_random_uuid(),
  owner_id             uuid not null,
  room_id              uuid not null,
  name                 text not null check (char_length(btrim(name)) between 1 and 80),
  category             text not null default 'other'
                         check (category in ('cooling', 'water_heater', 'furniture', 'appliance', 'kitchen', 'electrical', 'other')),
  quantity             integer not null default 1 check (quantity between 1 and 999),
  condition            text not null default 'good' check (condition in ('good', 'needs_maintenance', 'broken')),
  compensation_amount  bigint not null default 0 check (compensation_amount between 0 and 1000000000),
  note                 text check (note is null or char_length(note) <= 300),
  sort_order           integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (owner_id, id),
  foreign key (owner_id, room_id) references public.rooms (owner_id, id) on delete cascade
);
comment on table public.room_assets is 'Thiết bị bàn giao của phòng (đối chiếu khi trả phòng). compensation_amount = đền bù mỗi cái.';

create index room_assets_room_idx on public.room_assets (room_id, sort_order);
create index room_assets_owner_idx on public.room_assets (owner_id);

create trigger set_updated_at before update on public.room_assets
  for each row execute function private.set_updated_at();
create trigger audit after insert or update or delete on public.room_assets
  for each row execute function private.audit_row();

-- STAFF may record the inspection result (condition, note) — nothing else. Room/owner never move.
create or replace function private.guard_room_asset_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id or new.room_id is distinct from old.room_id then
    raise exception 'ASSET_FIELD_FORBIDDEN' using errcode = 'P0001';
  end if;
  if (select auth.uid()) is not null
     and not private.has_owner_access(old.owner_id, array['OWNER', 'MANAGER'])
     and (new.name is distinct from old.name
          or new.category is distinct from old.category
          or new.quantity is distinct from old.quantity
          or new.compensation_amount is distinct from old.compensation_amount
          or new.sort_order is distinct from old.sort_order) then
    raise exception 'ASSET_FIELD_FORBIDDEN' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger guard_room_asset_staff before update on public.room_assets
  for each row execute function private.guard_room_asset_staff();

alter table public.room_assets enable row level security;

-- same once-per-statement pattern as 20261208000200_rls_performance (composite FK ⇒ owner_id = room's owner_id)
create policy room_assets_select on public.room_assets for select to authenticated
  using (
    owner_id = any ((select private.accessible_owner_ids(array['OWNER', 'MANAGER']))::uuid[])
    or room_id = any ((select private.staff_room_ids())::uuid[])
    or room_id in (select private.my_room_ids())
  );
create policy room_assets_insert on public.room_assets for insert to authenticated
  with check (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));
create policy room_assets_update on public.room_assets for update to authenticated
  using (private.can_access_room(owner_id, room_id))
  with check (private.can_access_room(owner_id, room_id));
create policy room_assets_delete on public.room_assets for delete to authenticated
  using (private.has_owner_access(owner_id, array['OWNER', 'MANAGER']));

revoke all on public.room_assets from anon;
grant select, insert, update, delete on public.room_assets to authenticated;
grant all on public.room_assets to service_role;

-- ── create_rooms_bulk ────────────────────────────────────────────────────────
-- p_rooms:    [{ code, floor_id?, area_m2?, base_rent_amount, deposit_amount, max_occupants, amenities?, description?,
--                assets?: [{ name, category, quantity, condition, compensation_amount, note? }] }]   (1–200 rooms, ≤ 50 assets each)
-- p_services: [{ service_id, unit_price_amount? }]  — attached to every new room (≤ 20, active, not điện/nước)
-- Returns the new room ids in input order.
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
  select count(*) into v_current from public.rooms r where r.owner_id = p_owner_id;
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

revoke all on function private.guard_room_asset_staff() from public, anon;
revoke all on function public.create_rooms_bulk(uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.create_rooms_bulk(uuid, uuid, jsonb, jsonb) to authenticated, service_role;
