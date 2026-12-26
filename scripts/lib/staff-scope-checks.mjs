/**
 * PGlite checks for 20261231000100: editing an employee, withdrawing an invitation, what STAFF may read, the plan for a
 * MANAGER, services of one room, repair notice. Own owner + people, independent of what earlier checks left behind.
 */
export async function runStaffScopeChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser, U } = t;
  log("Staff scope + room services:");
  const u = (n) => `b${n}000000-0000-4000-8000-0000000000b${n}`;
  const [owner, staff, manager, renter1, renter2] = [u(1), u(2), u(3), u(4), u(5)];
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.d@test.vn', '{"full_name":"Chủ D","account_type":"OWNER"}', now()),
     ($2, 'staff.d@test.vn', '{"full_name":"NV D"}', now()),
     ($3, 'manager.d@test.vn', '{"full_name":"QL D"}', now()),
     ($4, 'renter1.d@test.vn', '{"full_name":"Khách 1","account_type":"TENANT"}', now()),
     ($5, 'renter2.d@test.vn', '{"full_name":"Khách 2","account_type":"TENANT"}', now())`,
    [owner, staff, manager, renter1, renter2],
  );
  await db.query(
    `insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
     select $1, id, 'active', now(), now() + interval '30 days' from public.subscription_plans where code = 'pro'`,
    [owner],
  );
  const place = async (n, renter) => {
    const property = await one(`insert into public.properties (owner_id, name, address, province) values ($1, $2, '1 Láng', 'Hà Nội') returning id`, [owner, `Khu D${n}`]);
    const building = await one(`insert into public.buildings (owner_id, property_id, name, code) values ($1, $2, 'Tòa', $3) returning id`, [owner, property, `D${n}`]);
    const room = await one(`insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, $4, 2000000) returning id`, [owner, property, building, `D${n}01`]);
    const tenant = await one(`insert into public.tenants (owner_id, user_id, full_name, phone, permanent_address) values ($1, $2, $3, '0987000999', 'Quê') returning id`, [owner, renter, `Khách ${n}`]);
    const contract = await one(
      `insert into public.rental_contracts (owner_id, room_id, primary_tenant_id, contract_no, start_date, end_date, rent_amount, status)
       values ($1, $2, $3, $4, current_date - 30, current_date + 300, 2000000, 'active') returning id`,
      [owner, room, tenant, `HDD${n}`],
    );
    await db.query(`insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at) values ($1, $2, $3, true, current_date - 30) on conflict do nothing`, [owner, contract, tenant]);
    return { property, room, tenant, contract };
  };
  const d1 = await place(1, renter1);
  const d2 = await place(2, renter2);
  const invite = async (email, role, props) => {
    await asUser(owner);
    return one(`select public.invite_employee('Người mới', $1, null, $2, $3::uuid[])`, [email, role, props]);
  };
  const eStaff = await invite("staff.d@test.vn", "STAFF", [d1.property]);
  const eManager = await invite("manager.d@test.vn", "MANAGER", []);
  await asUser(staff);
  await db.query(`select public.accept_employee_invite($1)`, [eStaff]);
  await asUser(manager);
  await db.query(`select public.accept_employee_invite($1)`, [eManager]);
  const edit = (id, role, props) => db.query(`select public.update_employee($1, 'Tên mới', null, $2, $3::uuid[])`, [id, role, props]);

  await check("STAFF reads name + phone of assigned renters only, never the renter row", async () => {
    await asUser(staff);
    assertEq(await one(`select count(*) from public.tenants`), 0, "tenants rows");
    assertEq(await one(`select string_agg(full_name, ',') from public.tenant_contacts($1)`, [owner]), "Khách 1", "contacts");
    assertEq(await one(`select count(*) from public.tenant_contacts($1)`, [U.ownerA]), 0, "another owner");
    await asUser(manager);
    assertEq(await one(`select count(*) from public.tenant_contacts($1)`, [owner]), 2, "manager contacts");
    assertEq(await one(`select count(*) from public.tenants where permanent_address = 'Quê'`), 2, "manager keeps full rows");
    for (const other of [renter1, U.ownerB]) {
      await asUser(other);
      assertEq(await one(`select count(*) from public.tenant_contacts($1)`, [owner]), 0, "renter / other owner");
    }
    await asAnon();
    await expectError(`select * from public.tenant_contacts($1)`, [owner], "permission denied");
  });

  await check("MANAGER reads the plan but cannot write it; STAFF does not read it", async () => {
    await asUser(manager);
    assertEq(await one(`select count(*) from public.subscriptions where owner_id = $1`, [owner]), 1, "manager");
    await expectError(`update public.subscriptions set status = 'cancelled' where owner_id = $1`, [owner], "permission denied");
    await asUser(staff);
    assertEq(await one(`select count(*) from public.subscriptions`), 0, "staff");
  });

  await check("STAFF photos: only rooms of assigned properties", async () => {
    await asSuperuser();
    for (const room of [d1.room, d2.room])
      await db.query(`insert into storage.objects (bucket_id, name) values ('meter-photos', $1)`, [`${owner}/meter/${room}/2026-12-01/a.jpg`]);
    const photos = () => one(`select count(*) from storage.objects where bucket_id = 'meter-photos' and name like $1`, [`${owner}/%`]);
    await asUser(staff);
    assertEq(await photos(), 1, "staff reads one");
    const add = `insert into storage.objects (bucket_id, name) values ('meter-photos', $1)`;
    await db.query(add, [`${owner}/meter/${d1.room}/2026-12-01/b.jpg`]);
    await expectError(add, [`${owner}/meter/${d2.room}/2026-12-01/b.jpg`], "row-level security");
    await expectError(add, [`${U.ownerA}/meter/${d1.room}/2026-12-01/b.jpg`], "row-level security");
    await asUser(manager);
    assertEq(await photos(), 3, "manager reads all");
  });

  await check("only the owner edits an employee; new properties take effect at once", async () => {
    for (const who of [staff, manager, U.ownerB]) {
      await asUser(who);
      await expectError(`select public.update_employee($1, 'X', null, 'MANAGER', '{}')`, [eStaff], "FORBIDDEN");
    }
    await asUser(owner);
    await expectError(`select public.update_employee($1, 'X', null, 'STAFF', '{}')`, [eStaff], "INVALID_INPUT");
    await asSuperuser();
    const foreign = await one(`select id from public.properties where owner_id = $1 limit 1`, [U.ownerA]);
    await asUser(owner);
    await expectError(`select public.update_employee($1, 'X', null, 'STAFF', array[$2]::uuid[])`, [eStaff, foreign], "FORBIDDEN");
    await edit(eStaff, "STAFF", [d2.property]);
    await asUser(staff);
    assertEq(await one(`select string_agg(code, ',') from public.rooms`), "D201", "sees the new property only");
  });

  await check("changing the role replaces the old one", async () => {
    await asUser(owner);
    await edit(eStaff, "MANAGER", []);
    await asUser(staff);
    assertEq(await one(`select count(*) from public.rooms`), 2, "sees all as manager");
    await asUser(owner);
    await edit(eStaff, "STAFF", [d1.property]);
    await asSuperuser();
    assertEq(await one(`select string_agg(role, ',') from public.user_roles where user_id = $1`, [staff]), "STAFF", "roles");
  });

  await check("an unaccepted invitation can be withdrawn and sent again; an accepted employee cannot be deleted", async () => {
    const id = await invite("nham@test.vn", "STAFF", [d1.property]);
    await asUser(manager);
    await expectError(`select public.cancel_employee_invite($1)`, [id], "FORBIDDEN");
    await asUser(owner);
    await db.query(`select public.cancel_employee_invite($1)`, [id]);
    await invite("nham@test.vn", "STAFF", [d2.property]);
    await expectError(`select public.cancel_employee_invite($1)`, [eStaff], "INVALID_STATE");
  });

  await check("a landlord account cannot accept an employee invitation", async () => {
    await asSuperuser();
    const email = await one(`select email from auth.users where id = $1`, [U.ownerB]);
    const id = await invite(email, "STAFF", [d1.property]);
    await asUser(U.ownerB);
    await expectError(`select public.accept_employee_invite($1)`, [id], "INVITATION_OWNER_ACCOUNT");
  });

  await check("services of one room: replace, own price, refuse other owners / metered / duplicates", async () => {
    await asSuperuser();
    const svc = (code, type, active = true) =>
      one(`insert into public.services (owner_id, name, code, unit, pricing_type, unit_price_amount, is_active) values ($1, $2, $2, 'phòng', $3, 50000, $4) returning id`, [owner, code, type, active]);
    const [wifi, trash, power, off] = [await svc("wifi", "fixed"), await svc("trash", "fixed"), await svc("power", "metered"), await svc("old", "fixed", false)];
    await db.query(`insert into public.room_services (owner_id, room_id, service_id) values ($1, $2, $3), ($1, $2, $4)`, [owner, d1.room, trash, off]);
    const sql = `select public.save_room_services($1, $2::jsonb)`;
    const list = (...items) => JSON.stringify(items.map(([service_id, unit_price_amount = null]) => ({ service_id, unit_price_amount })));
    for (const who of [staff, renter1, U.ownerB]) {
      await asUser(who);
      await expectError(sql, [d1.room, list([wifi])], "FORBIDDEN");
    }
    await asUser(manager);
    await db.query(sql, [d1.room, list([wifi, 70000])]);
    const state = () => one(`select string_agg(s.code || ':' || coalesce(rs.unit_price_amount::text, '-'), ',' order by s.code) from public.room_services rs join public.services s on s.id = rs.service_id where rs.room_id = $1`, [d1.room]);
    assertEq(await state(), "old:-,wifi:70000", "trash removed, switched-off service untouched");
    await db.query(sql, [d1.room, list([wifi], [trash])]);
    assertEq(await state(), "old:-,trash:-,wifi:-", "back to the price list");
    await expectError(sql, [d1.room, list([power])], "INVALID_INPUT");
    await expectError(sql, [d1.room, list([wifi], [wifi])], "INVALID_INPUT");
    await expectError(sql, [d1.room, list([wifi, -1])], "check constraint");
  });

  await check("the employee is told about a repair given to them, once", async () => {
    await asUser(renter1);
    const repair = await one(`select public.create_maintenance_request($1, 'Hỏng khóa', 'Kẹt cửa', 'other')`, [d1.room]);
    await asUser(owner);
    await db.query(`update public.maintenance_requests set assigned_employee_id = $2, status = 'assigned' where id = $1`, [repair, eStaff]);
    await db.query(`update public.maintenance_requests set status = 'in_progress' where id = $1`, [repair]);
    await asUser(staff);
    assertEq(await one(`select count(*) from public.notifications where type = 'maintenance_assigned'`), 1, "one notice");
  });
  await asSuperuser();
}
