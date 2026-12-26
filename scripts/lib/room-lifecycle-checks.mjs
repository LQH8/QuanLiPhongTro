/**
 * PGlite checks for 20261225000100_room_archive_delete: delete a never-used room, "Ngừng sử dụng" (archive) a room with
 * history, restore it under the plan limit. Runs after runRoomBatchChecks with the shared fixtures
 * (owner A on the pro plan, building b1, r1 occupied by contract c1, STAFF, MANAGER, owner B, a renter).
 */
export async function runRoomLifecycleChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, U, ctx, managerId } = t;

  log("Room lifecycle (delete / archive / restore):");
  const floor2 = await one(`select id from public.floors where building_id = $1 and level = 2`, [ctx.b1]);
  const make = async (code) => {
    await asUser(U.ownerA);
    const rooms = [{ code, floor_id: floor2, base_rent_amount: 3000000, deposit_amount: 0, max_occupants: 2, assets: [{ name: "Giường", quantity: 1, compensation_amount: 2000000 }] }];
    return (await db.query(`select public.create_rooms_bulk($1, $2, $3::jsonb) as ids`, [U.ownerA, ctx.b1, JSON.stringify(rooms)])).rows[0].ids[0];
  };
  const archived = (id) => one(`select archived_at is not null from public.rooms where id = $1`, [id]);

  await check("a never-used room is deleted with its equipment; the audit trigger records it", async () => {
    const id = await make("L1");
    await asUser(U.ownerA);
    await db.query(`select public.delete_room($1)`, [id]);
    assertEq(await one(`select count(*) from public.rooms where id = $1`, [id]), 0, "room gone");
    assertEq(await one(`select count(*) from public.room_assets where room_id = $1`, [id]), 0, "assets cascade");
    await asSuperuser();
    assertEq(await one(`select count(*) from public.audit_logs where entity_type = 'rooms' and entity_id = $1 and action = 'rooms.delete'`, [id]) > 0, true, "audit row");
  });

  await check("a room with history cannot be deleted (ROOM_HAS_HISTORY); a rented room → ROOM_IN_USE", async () => {
    ctx.lifeRoom = await make("L2");
    await asUser(U.ownerA);
    await db.query(`select public.create_maintenance_request($1, 'Thay bóng đèn', 'Bóng đèn hành lang cháy', 'electric')`, [ctx.lifeRoom]);
    await expectError(`select public.delete_room($1)`, [ctx.lifeRoom], "ROOM_HAS_HISTORY");
    assertEq(await one(`select count(*) from public.rooms where id = $1`, [ctx.lifeRoom]), 1, "room kept");
    await expectError(`select public.delete_room($1)`, [ctx.r1], "ROOM_IN_USE");
    await expectError(`select public.archive_room($1)`, [ctx.r1], "ROOM_IN_USE");
  });

  await check("archive: hidden from the plan count, no new contract / reading, archived_at only via the functions", async () => {
    await asUser(U.ownerA);
    await db.query(`select public.archive_room($1)`, [ctx.lifeRoom]);
    assertEq(await archived(ctx.lifeRoom), true, "archived");
    await db.query(`select public.archive_room($1)`, [ctx.lifeRoom]); // idempotent
    await expectError(
      `select public.create_rental_contract($1, $2, '{}', current_date, current_date + 100, 3000000, 0, 5)`,
      [ctx.lifeRoom, ctx.t1],
      "ROOM_ARCHIVED",
    );
    await expectError(
      `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value)
       values ($1, $2, 'electricity', date_trunc('month', current_date)::date, 0, 10)`,
      [U.ownerA, ctx.lifeRoom],
      "ROOM_ARCHIVED",
    );
    await expectError(`update public.rooms set archived_at = null where id = $1`, [ctx.lifeRoom], "ROOM_ARCHIVE_MANAGED");
    await expectError(`update public.rooms set archived_at = now() where id = $1`, [ctx.r2], "ROOM_ARCHIVE_MANAGED");
    await expectError(
      `insert into public.rooms (owner_id, property_id, building_id, code, archived_at) values ($1, $2, $3, 'L9', now())`,
      [U.ownerA, ctx.p1, ctx.b1],
      "ROOM_ARCHIVE_MANAGED",
    );
    // other fields of an archived room stay editable (rent, description)
    await db.query(`update public.rooms set description = 'Đang sửa lại' where id = $1`, [ctx.lifeRoom]);
  });

  await check("restore respects the plan limit; archived rooms do not count against it", async () => {
    await asSuperuser();
    const planId = await one(`select (private.owner_plan($1)).id`, [U.ownerA]);
    const original = await one(`select max_rooms from public.subscription_plans where id = $1`, [planId]);
    const active = Number(await one(`select count(*) from public.rooms where owner_id = $1 and archived_at is null`, [U.ownerA]));
    try {
      await db.query(`update public.subscription_plans set max_rooms = $2 where id = $1`, [planId, active]);
      await asUser(U.ownerA);
      await expectError(`select public.restore_room($1)`, [ctx.lifeRoom], "PLAN_LIMIT_REACHED");
      await expectError(
        `insert into public.rooms (owner_id, property_id, building_id, code) values ($1, $2, $3, 'L8')`,
        [U.ownerA, ctx.p1, ctx.b1],
        "PLAN_LIMIT_REACHED",
      );
      await asSuperuser();
      await db.query(`update public.subscription_plans set max_rooms = $2 where id = $1`, [planId, active + 1]);
      await asUser(U.ownerA);
      await db.query(`select public.restore_room($1)`, [ctx.lifeRoom]);
      assertEq(await archived(ctx.lifeRoom), false, "restored");
    } finally {
      await asSuperuser();
      await db.query(`update public.subscription_plans set max_rooms = $2 where id = $1`, [planId, original]);
    }
  });

  await check("owner B, STAFF and the renter are FORBIDDEN; MANAGER may archive and restore", async () => {
    for (const who of [U.ownerB, U.staff, U.tenant]) {
      await asUser(who);
      for (const fn of ["delete_room", "archive_room", "restore_room"]) await expectError(`select public.${fn}($1)`, [ctx.lifeRoom], "FORBIDDEN");
    }
    await asUser(managerId);
    await db.query(`select public.archive_room($1)`, [ctx.lifeRoom]);
    assertEq(await archived(ctx.lifeRoom), true, "manager archived");
    await db.query(`select public.restore_room($1)`, [ctx.lifeRoom]);
    assertEq(await archived(ctx.lifeRoom), false, "manager restored");
  });

  await check("anon cannot call the room lifecycle functions", async () => {
    await t.asAnon();
    for (const fn of ["delete_room", "archive_room", "restore_room"]) await expectError(`select public.${fn}($1)`, [ctx.lifeRoom], "permission denied");
  });
  await asSuperuser();
}
