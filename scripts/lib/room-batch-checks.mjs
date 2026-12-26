/**
 * PGlite checks for 20261224000100_room_assets_bulk_rooms: atomic bulk room creation + handover equipment (room_assets).
 * Runs after the other feature checks with the shared fixtures (owner A on the pro plan with buildings b1/b2,
 * STAFF assigned to property p1, MANAGER, owner B, a renter linked through contracts).
 */
export async function runRoomBatchChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, U, ctx, managerId } = t;

  log("Bulk rooms + handover equipment:");
  await asUser(U.ownerA);
  const wifi = await one(
    `insert into public.services (owner_id, name, code, unit, pricing_type, unit_price_amount)
     values ($1, 'Wi-Fi (kiểm thử)', 'chk_wifi', 'phòng', 'fixed', 100000) returning id`,
    [U.ownerA],
  );
  const metered = await one(
    `insert into public.services (owner_id, name, code, unit, pricing_type, unit_price_amount)
     values ($1, 'Điện (kiểm thử)', 'chk_power', 'kWh', 'metered', 3500) returning id`,
    [U.ownerA],
  );
  const floor2 = await one(`select id from public.floors where building_id = $1 and level = 2`, [ctx.b1]);
  const asset = (name, compensation_amount, condition = "good") => ({ name, category: "furniture", quantity: 1, condition, compensation_amount });
  const room = (code, assets = []) => ({ code, floor_id: floor2, base_rent_amount: 3200000, deposit_amount: 3200000, max_occupants: 2, assets });
  const bulk = (rooms, services = []) =>
    db.query(`select public.create_rooms_bulk($1, $2, $3::jsonb, $4::jsonb) as ids`, [U.ownerA, ctx.b1, JSON.stringify(rooms), JSON.stringify(services)]);
  const roomCount = () => one(`select count(*) from public.rooms where owner_id = $1`, [U.ownerA]);

  await check("owner creates 3 rooms with a service and 2 assets each in one call (+ audit row)", async () => {
    await asUser(U.ownerA);
    const before = Number(await roomCount());
    const res = await bulk(
      [room("A201", [asset("Giường", 2000000), asset("Máy lạnh", 6000000)]), room("A202", [asset("Giường", 2000000), asset("Tủ", 1800000)]), room("A203", [asset("Giường", 2000000), asset("Nệm", 1500000, "needs_maintenance")])],
      [{ service_id: wifi, unit_price_amount: 80000 }],
    );
    const ids = res.rows[0].ids;
    assertEq(ids.length, 3, "returned ids");
    ctx.bulkRoom = ids[0];
    assertEq(await roomCount(), before + 3, "rooms");
    assertEq(await one(`select count(*) from public.room_services where room_id = any($1::uuid[]) and unit_price_amount = 80000`, [ids]), 3, "room services with price override");
    assertEq(await one(`select count(*) from public.room_assets where room_id = any($1::uuid[])`, [ids]), 6, "assets");
    assertEq(await one(`select string_agg(name, ',' order by sort_order) from public.room_assets where room_id = $1`, [ids[0]]), "Giường,Máy lạnh", "asset order");
    assertEq(await one(`select property_id from public.rooms where id = $1`, [ids[0]]), ctx.p1, "property from building");
    assertEq(await one(`select count(*) from public.audit_logs where action = 'rooms.bulk_create' and entity_id = $1`, [ctx.b1]), 1, "audit row");
  });

  await check("a code already in the building (case/space-insensitive) or repeated in the batch → ROOM_CODE_TAKEN, nothing created", async () => {
    await asUser(U.ownerA);
    const before = await roomCount();
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A204"), room(" a101 ")])], "ROOM_CODE_TAKEN");
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A205"), room("a205")])], "ROOM_CODE_TAKEN");
    assertEq(await roomCount(), before, "rooms unchanged");
  });

  await check("one bad room rolls back the whole batch (negative rent, foreign floor, bad asset)", async () => {
    await asUser(U.ownerA);
    const before = await roomCount();
    const foreignFloor = await one(`select id from public.floors where building_id = $1 limit 1`, [ctx.b2]);
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A206"), { ...room("A207"), base_rent_amount: -1 }])], "");
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A206"), { ...room("A207"), floor_id: foreignFloor }])], "");
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A206", [{ ...asset("Ghế", 0), quantity: 0 }])])], "");
    assertEq(await roomCount(), before, "rooms unchanged");
    assertEq(await one(`select count(*) from public.rooms where building_id = $1 and code in ('A206', 'A207')`, [ctx.b1]), 0, "no partial rooms");
  });

  await check("batch over the plan limit → PLAN_LIMIT_REACHED before any insert", async () => {
    await asUser(U.ownerA);
    const before = await roomCount();
    const many = Array.from({ length: 120 }, (_, i) => room(`Q${i + 1}`));
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify(many)], "PLAN_LIMIT_REACHED");
    assertEq(await roomCount(), before, "rooms unchanged");
  });

  await check("metered, duplicated or another owner's service → INVALID_INPUT", async () => {
    await asUser(U.ownerA);
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb, $4::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A208")]), JSON.stringify([{ service_id: metered }])], "INVALID_INPUT");
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb, $4::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A208")]), JSON.stringify([{ service_id: wifi }, { service_id: wifi }])], "INVALID_INPUT");
    await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb, $4::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("A208")]), JSON.stringify([{ service_id: "00000000-0000-4000-8000-000000000999" }])], "INVALID_INPUT");
  });

  await check("owner B, STAFF and the renter cannot create rooms for owner A; owner A cannot target owner B's building", async () => {
    for (const who of [U.ownerB, U.staff, U.tenant]) {
      await asUser(who);
      await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, ctx.b1, JSON.stringify([room("Z1")])], "FORBIDDEN");
    }
    await asUser(U.ownerB);
    const bBuilding = await one(`select id from public.buildings where owner_id = $1 limit 1`, [U.ownerB]);
    if (bBuilding) {
      await asUser(U.ownerA);
      await expectError(`select public.create_rooms_bulk($1, $2, $3::jsonb)`, [U.ownerA, bBuilding, JSON.stringify([room("Z1")])], "FORBIDDEN");
    }
  });

  await check("MANAGER may bulk-create", async () => {
    await asUser(managerId);
    const ids = (await db.query(`select public.create_rooms_bulk($1, $2, $3::jsonb) as ids`, [U.ownerA, ctx.b1, JSON.stringify([room("A209")])])).rows[0].ids;
    assertEq(ids.length, 1, "manager created");
  });

  await check("room_assets RLS: owner B sees none; STAFF sees property 1 only and may only change condition/note", async () => {
    await asUser(U.ownerA);
    ctx.assetP2 = await one(
      `insert into public.room_assets (owner_id, room_id, name, quantity, compensation_amount) values ($1, $2, 'Quạt', 1, 800000) returning id`,
      [U.ownerA, ctx.r3],
    );
    ctx.assetP1 = await one(`select id from public.room_assets where room_id = $1 order by sort_order limit 1`, [ctx.bulkRoom]);
    await asUser(U.ownerB);
    assertEq(await one(`select count(*) from public.room_assets`), 0, "owner B");
    await expectError(`insert into public.room_assets (owner_id, room_id, name) values ($1, $2, 'X')`, [U.ownerA, ctx.r1], "row-level security");

    await asUser(U.staff);
    assertEq(await one(`select count(*) from public.room_assets where id = $1`, [ctx.assetP2]), 0, "staff: other property hidden");
    assertEq(await one(`select count(*) from public.room_assets where id = $1`, [ctx.assetP1]), 1, "staff: assigned property visible");
    await db.query(`update public.room_assets set condition = 'broken', note = 'Gãy chân' where id = $1`, [ctx.assetP1]);
    await expectError(`update public.room_assets set compensation_amount = 1 where id = $1`, [ctx.assetP1], "ASSET_FIELD_FORBIDDEN");
    await expectError(`insert into public.room_assets (owner_id, room_id, name) values ($1, $2, 'X')`, [U.ownerA, ctx.bulkRoom], "row-level security");
    await db.query(`delete from public.room_assets where id = $1`, [ctx.assetP1]); // RLS: silently 0 rows
    await asUser(U.ownerA);
    assertEq(await one(`select condition || '|' || note from public.room_assets where id = $1`, [ctx.assetP1]), "broken|Gãy chân", "staff inspection saved");
    await db.query(`update public.room_assets set compensation_amount = 2100000 where id = $1`, [ctx.assetP1]);
    await expectError(`update public.room_assets set room_id = $2 where id = $1`, [ctx.assetP1, ctx.r2], "ASSET_FIELD_FORBIDDEN");
  });

  await check("renter sees only the equipment of rooms they currently rent", async () => {
    await asUser(U.ownerA);
    await db.query(`insert into public.room_assets (owner_id, room_id, name) values ($1, $2, 'Giường')`, [U.ownerA, ctx.r1]);
    await asUser(U.tenant);
    const mine = Number(await one(`select count(*) from public.room_assets where room_id in (select private.my_room_ids())`));
    assertEq(await one(`select count(*) from public.room_assets`), mine, "only own rooms");
    const upd = await db.query(`update public.room_assets set condition = 'broken' where room_id = $1 returning id`, [ctx.r1]);
    assertEq(upd.rows.length, 0, "renter cannot update");
    await asSuperuser();
    const visibleToTenant = Number(
      await one(`select count(*) from public.room_assets where room_id in (
        select c.room_id from public.rental_contracts c join public.contract_tenants ct on ct.contract_id = c.id and ct.left_at is null
        join public.tenants tn on tn.id = ct.tenant_id where tn.user_id = $1 and c.status = 'active')`, [U.tenant]),
    );
    assertEq(mine, visibleToTenant, "matches active contracts");
  });

  await check("anon has no access to room_assets or create_rooms_bulk", async () => {
    await t.asAnon();
    await expectError(`select count(*) from public.room_assets`, [], "permission denied");
    await expectError(`select public.create_rooms_bulk($1, $2, '[]'::jsonb)`, [U.ownerA, ctx.b1], "permission denied");
  });
  await asSuperuser();
}
