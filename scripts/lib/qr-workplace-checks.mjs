/**
 * PGlite checks for 20261231000300 (room QR validity, workplaces of an employee) and for the approval of staff meter
 * readings, which relies on triggers that existed before. Own owners + people.
 */
export async function runQrWorkplaceChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser } = t;
  log("Room QR check, workplaces, reading approval:");
  const u = (n) => `d${n}000000-0000-4000-8000-0000000000d${n}`;
  const [ownerA, ownerB, staff, other] = [u(1), u(2), u(3), u(4)];
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.f@test.vn', '{"full_name":"Chủ F","account_type":"OWNER"}', now()),
     ($2, 'owner.g@test.vn', '{"full_name":"Chủ G","account_type":"OWNER"}', now()),
     ($3, 'staff.f@test.vn', '{"full_name":"Làm hai nơi","account_type":"TENANT"}', now()),
     ($4, 'other.f@test.vn', '{"full_name":"Người khác","account_type":"TENANT"}', now())`,
    [ownerA, ownerB, staff, other],
  );
  // the free plan has no employees
  for (const owner of [ownerA, ownerB]) {
    await db.query(
      `insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
       select $1, id, 'active', now(), now() + interval '30 days' from public.subscription_plans where code = 'pro'`,
      [owner],
    );
  }
  const property = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu F', '1 Láng', 'Hà Nội') returning id`, [ownerA]);
  const building = await one(`insert into public.buildings (owner_id, property_id, name, code) values ($1, $2, 'Tòa F', 'F') returning id`, [ownerA, property]);
  const room = await one(`insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, 'F1', 2000000) returning id`, [ownerA, property, building]);
  const employ = (owner, role, email, joined, status = "active") =>
    one(`insert into public.employees (owner_id, user_id, full_name, email, role, status, joined_at) values ($1, $2, 'Làm hai nơi', $3, $4, $5, $6) returning id`, [owner, staff, email, role, status, joined]);
  const jobA = await employ(ownerA, "STAFF", "staff.f@test.vn", "2026-02-01");
  const jobB = await employ(ownerB, "MANAGER", "staff.f@test.vn", "2026-01-01");
  await db.query(`insert into public.employee_assignments (owner_id, employee_id, property_id) values ($1, $2, $3)`, [ownerA, jobA, property]);

  await check("room_qr_is_valid: live code yes; unknown, revoked, expired and archived-room codes no", async () => {
    const hash = (c) => c.repeat(64);
    const add = (h, extra = "null, null") => db.query(`insert into public.room_qr_codes (owner_id, room_id, token_hash, purpose, expires_at, revoked_at) values ($1, $2, $3, 'room_info', ${extra})`, [ownerA, room, h]);
    await asSuperuser();
    await add(hash("a"));
    await add(hash("b"), "null, now()");
    await add(hash("c"), "now() - interval '1 day', null");
    const valid = (h) => one(`select public.room_qr_is_valid($1)`, [h]);
    await asAnon();
    assertEq(await valid(hash("a")), true, "live");
    assertEq(await valid(hash("b")), false, "revoked");
    assertEq(await valid(hash("c")), false, "expired");
    assertEq(await valid(hash("d")), false, "unknown");
    assertEq(await valid(null), false, "null");
    await expectError(`select token_hash from public.room_qr_codes`, [], "permission denied");
    await asUser(ownerA);
    await db.query(`select public.archive_room($1)`, [room]);
    await asAnon();
    assertEq(await valid(hash("a")), false, "archived room");
    await asUser(ownerA);
    await db.query(`select public.restore_room($1)`, [room]);
  });

  await check("my_workplaces: own active jobs only, earliest first, with the locked flag", async () => {
    const list = async () => (await db.query(`select owner_id, owner_name, role, locked from public.my_workplaces()`)).rows;
    await asUser(staff);
    assertEq(JSON.stringify((await list()).map((w) => [w.owner_name, w.role, w.locked])), JSON.stringify([["Chủ G", "MANAGER", false], ["Chủ F", "STAFF", false]]), "both");
    await asUser(other);
    assertEq((await list()).length, 0, "someone else");
    await asSuperuser();
    await db.query(`update public.profiles set locked_at = now(), locked_reason = 'Kiểm thử', locked_by = $2 where id = $1`, [ownerB, ownerA]);
    await asUser(staff);
    assertEq((await list()).find((w) => w.owner_id === ownerB)?.locked, true, "locked");
    await asSuperuser();
    await db.query(`update public.profiles set locked_at = null, locked_reason = null, locked_by = null where id = $1`, [ownerB]);
    await db.query(`update public.employees set status = 'disabled' where id = $1`, [jobB]);
    await asUser(staff);
    assertEq((await list()).length, 1, "disabled job gone");
    await asAnon();
    await expectError(`select * from public.my_workplaces()`, [], "permission denied");
  });

  await check("a staff reading waits for approval; staff cannot approve it; a later staff change needs approval again", async () => {
    const state = () => one(`select confirmed_at is not null from public.utility_readings where room_id = $1`, [room]);
    await asUser(staff);
    const id = await one(
      `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by, confirmed_by, confirmed_at)
       values ($1, $2, 'electricity', '2026-12-01', 100, 150, $3, $3, now()) returning id`,
      [ownerA, room, staff],
    );
    assertEq(await state(), false, "recorded by staff");
    await db.query(`update public.utility_readings set confirmed_by = $2, confirmed_at = now() where id = $1`, [id, staff]);
    assertEq(await state(), false, "self approval ignored");
    await asUser(ownerA);
    // approval names the version that was on screen: updated_at moves when staff change the value
    const seen = await one(`select updated_at::text from public.utility_readings where id = $1`, [id]);
    await asUser(staff);
    await db.query(`update public.utility_readings set current_value = 160 where id = $1`, [id]);
    await asUser(ownerA);
    const approve = async (at) =>
      (await db.query(`update public.utility_readings set confirmed_by = $2, confirmed_at = now() where id = $1 and confirmed_at is null and updated_at <= $3::timestamptz returning id`, [id, ownerA, at])).rows.length;
    assertEq(await approve(seen), 0, "changed after it was shown");
    assertEq(await approve(await one(`select updated_at::text from public.utility_readings where id = $1`, [id])), 1, "approved");
    assertEq(await state(), true, "approved");
    await asUser(staff);
    await db.query(`update public.utility_readings set current_value = 170 where id = $1`, [id]);
    assertEq(await state(), false, "changed again");
  });
}
