-- ════════════════════════════════════════════════════════════════════════════
-- Homi — LOCAL DEVELOPMENT SEED ONLY
-- Runs on `supabase db reset` (local stack / preview branches). NEVER run against production.
-- Reference data that every environment needs (subscription plans) lives in migration 1100, not here.
--
-- Dev logins (password for all: Homi@123):
--   chunha.dev@smarthost.local     OWNER
--   nguoithue.dev@smarthost.local  TENANT (linked to room A101)
-- The auth.users / auth.identities column set follows current GoTrue — xác minh với phiên bản Supabase CLI.
-- ════════════════════════════════════════════════════════════════════════════

do $$
declare
  v_owner  constant uuid := '11111111-1111-4111-8111-111111111111';
  v_renter constant uuid := '22222222-2222-4222-8222-222222222222';
  v_prop uuid;
  v_building uuid;
  v_floor uuid;
  v_room uuid;
  v_tenant uuid;
  v_contract uuid;
  v_invoice jsonb;
  v_period date := date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date;
begin
  if exists (select 1 from auth.users where id = v_owner) then
    raise notice 'seed: dev data already present, skipping';
    return;
  end if;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values
    (v_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'chunha.dev@smarthost.local', extensions.crypt('Homi@123', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Chủ nhà (dev)","account_type":"OWNER"}', now(), now()),
    (v_renter, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'nguoithue.dev@smarthost.local', extensions.crypt('Homi@123', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Người thuê (dev)","account_type":"TENANT"}', now(), now());

  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  select gen_random_uuid(), u.id, u.id::text, 'email',
         jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
    from auth.users u where u.id in (v_owner, v_renter);

  -- act as the dev owner so functions apply the same permission checks as in the app
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  insert into public.properties (owner_id, name, address, ward, district, province)
  values (v_owner, 'Khu trọ Dev', '18 ngõ 165 Xuân Thủy', 'Phường Dịch Vọng Hậu', 'Quận Cầu Giấy', 'Hà Nội')
  returning id into v_prop;

  v_building := public.create_building_with_floors(v_prop, 'Tòa A', 'A', 3);
  select id into v_floor from public.floors where building_id = v_building and level = 1;

  insert into public.rooms (owner_id, property_id, building_id, floor_id, code, area_m2, base_rent_amount, deposit_amount, max_occupants, amenities)
  values
    (v_owner, v_prop, v_building, v_floor, 'A101', 22, 3200000, 3200000, 2, array['Điều hòa', 'Nóng lạnh', 'Wi-Fi']),
    (v_owner, v_prop, v_building, v_floor, 'A102', 18, 2800000, 2800000, 2, array['Nóng lạnh', 'Wi-Fi']),
    (v_owner, v_prop, v_building, v_floor, 'A103', 28, 3800000, 3800000, 3, array['Điều hòa', 'Ban công', 'Bếp riêng']);
  select id into v_room from public.rooms where building_id = v_building and code = 'A101';

  insert into public.services (owner_id, name, code, unit, pricing_type, unit_price_amount) values
    (v_owner, 'Wi-Fi', 'wifi', 'tháng', 'fixed', 100000),
    (v_owner, 'Vệ sinh, rác', 'trash', 'người', 'per_person', 30000);
  insert into public.utility_rates (owner_id, utility_type, pricing_model, unit_price_amount, effective_from) values
    (v_owner, 'electricity', 'flat', 3800, '2025-01-01'),
    (v_owner, 'water', 'flat', 25000, '2025-01-01');
  insert into public.bank_accounts (owner_id, bank_bin, bank_code, bank_name, account_number, account_name, is_default)
  values (v_owner, '970436', 'VCB', 'Vietcombank', '0011009999999', 'CHU NHA DEV', true);

  insert into public.tenants (owner_id, user_id, full_name, phone, occupation)
  values (v_owner, v_renter, 'Người thuê (dev)', '0987000201', 'Sinh viên')
  returning id into v_tenant;
  insert into public.user_roles (user_id, role) values (v_renter, 'TENANT') on conflict do nothing;

  v_contract := public.create_rental_contract(
    v_room, v_tenant, '{}', (v_period - interval '2 months')::date, (v_period + interval '10 months')::date,
    3200000, 3200000, 5
  );

  insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by, confirmed_by, confirmed_at)
  values
    (v_owner, v_room, 'electricity', v_period, 1200, 1320, v_owner, v_owner, now()),
    (v_owner, v_room, 'water', v_period, 300, 306, v_owner, v_owner, now());

  v_invoice := public.create_invoice_with_items(v_contract, v_period, jsonb_build_array(
    jsonb_build_object('item_type', 'rent', 'description', 'Tiền phòng', 'quantity', 1, 'unit_price_amount', 3200000, 'amount', 3200000),
    jsonb_build_object('item_type', 'electricity', 'description', 'Tiền điện (1200 → 1320)', 'quantity', 120, 'unit_price_amount', 3800, 'amount', 456000),
    jsonb_build_object('item_type', 'water', 'description', 'Tiền nước (300 → 306)', 'quantity', 6, 'unit_price_amount', 25000, 'amount', 150000),
    jsonb_build_object('item_type', 'service', 'description', 'Wi-Fi', 'quantity', 1, 'unit_price_amount', 100000, 'amount', 100000)
  ));
  -- due date never in the past (issue_invoice rejects it): day 10 of the month, or 5 days from today after that
  perform public.issue_invoice((v_invoice ->> 'invoice_id')::uuid, greatest((v_period + interval '9 days')::date, current_date + 5));

  perform set_config('request.jwt.claims', '', true);
end;
$$;
