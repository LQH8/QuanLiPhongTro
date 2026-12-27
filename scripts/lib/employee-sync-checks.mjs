/** PGlite checks for 20270106000200–300: employee details follow the person's account, managers get the landlord's news. */
export async function runEmployeeSyncChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser } = t;
  log("Employee details and news in step:");
  const [owner, owner2, mgr, staff, away, renter] = [1, 2, 3, 4, 5, 6].map((n) => `7c${n}00000-0000-4000-8000-0000000007c${n}`);
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.es@test.vn', '{"full_name":"Chủ E","account_type":"OWNER"}', now()),
     ($2, 'owner2.es@test.vn', '{"full_name":"Chủ F","account_type":"OWNER"}', now()),
     ($3, 'mgr.es@test.vn', '{"full_name":"Quản Lý Thật","phone":"0912000301"}', now()),
     ($4, 'staff.es@test.vn', '{"full_name":"Nhân Viên Thật"}', now()),
     ($5, 'away.es@test.vn', '{"full_name":"Khu Khác"}', now()),
     ($6, 'renter.es@test.vn', '{"full_name":"Thuê E","account_type":"TENANT"}', now())`,
    [owner, owner2, mgr, staff, away, renter],
  );
  // the free plan has no employees
  await db.query(
    `insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
     select o, p.id, 'active', now(), now() + interval '30 days' from public.subscription_plans p, unnest(array[$1, $2]::uuid[]) o where p.code = 'pro'`,
    [owner, owner2],
  );
  const setup = async (uid, code) => {
    await asUser(uid);
    const prop = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu ' || $2::text, '1 E', 'Hà Nội') returning id`, [uid, code]);
    const b = await one(`select public.create_building_with_floors($1, 'Tòa E', 'E', 1)`, [prop]);
    const floor = await one(`select id from public.floors where building_id = $1`, [b]);
    const room = await one(
      `insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount, max_occupants) values ($1, $2, $3, $4, $5, 2000000, 0, 3) returning id`,
      [uid, prop, b, floor, `${code}101`],
    );
    return { prop, room };
  };
  const mine = await setup(owner, "E");
  const far = await setup(owner, "G");
  const theirs = await setup(owner2, "F");
  const invite = async (uid, name, email, phone, role, prop) => {
    await asUser(uid);
    return one(`select public.invite_employee($1, $2, $3, $4, array[$5]::uuid[])`, [name, email, phone, role, prop]);
  };
  const accept = async (uid, id) => {
    await asUser(uid);
    await one(`select public.accept_employee_invite($1)`, [id]);
    await asSuperuser();
  };
  const row = (id) => one(`select concat_ws('|', full_name, phone, email) from public.employees where id = $1`, [id]);

  const m = await invite(owner, "Anh Quản", "mgr.es@test.vn", "0912000999", "MANAGER", mine.prop);
  const s = await invite(owner, "Em Nhân", "staff.es@test.vn", "0912000302", "STAFF", mine.prop);
  const aw = await invite(owner, "Em Khác", "away.es@test.vn", null, "STAFF", far.prop);
  const m2 = await invite(owner2, "Chú Quản", "mgr.es@test.vn", null, "MANAGER", theirs.prop);
  await check("accepting: the person's own details replace what the landlord typed, a blank phone is filled, the landlord is told", async () => {
    await accept(mgr, m);
    await accept(staff, s);
    await accept(away, aw);
    assertEq(await row(m), "Quản Lý Thật|0912000301|mgr.es@test.vn", "manager");
    assertEq(await row(s), "Nhân Viên Thật|0912000302|staff.es@test.vn", "staff");
    assertEq(await one(`select phone from public.profiles where id = $1`, [staff]), "0912000302", "profile phone");
    assertEq(await one(`select title from public.notifications where recipient_user_id = $1 and type = 'employee_joined' and data ->> 'employeeId' = $2`, [owner, m]), "Quản Lý Thật đã nhận lời mời", "notice");
    assertEq(await one(`select count(*) from public.notifications where type = 'employee_joined' and recipient_user_id in ($1, $2, $3)`, [mgr, staff, away]), 0, "owner only");
  });
  await check("a change in the person's account shows at every landlord they work for", async () => {
    await accept(mgr, m2);
    await asUser(mgr);
    await db.query(`update public.profiles set full_name = 'Tên Mới', phone = '0912000303' where id = $1`, [mgr]);
    await asSuperuser();
    await db.query(`update auth.users set email = 'Moi.es@test.vn' where id = $1`, [mgr]);
    for (const id of [m, m2]) assertEq(await row(id), "Tên Mới|0912000303|moi.es@test.vn", "copied");
  });
  await check("the landlord changes role and properties, not a working person's name", async () => {
    await asUser(owner);
    await one(`select public.update_employee($1, 'Đặt Bừa', '0900000000', 'STAFF', array[$2]::uuid[])`, [s, mine.prop]);
    await db.query(`update public.employees set full_name = 'Đặt Bừa' where id = $1`, [s]);
    await one(`select public.update_employee($1, 'Đặt Bừa', null, 'STAFF', array[$2]::uuid[])`, [s, mine.prop]);
    await asSuperuser();
    assertEq(await row(s), "Nhân Viên Thật|0912000302|staff.es@test.vn", "kept");
  });
  await check("a blank account value never erases a known one; a taken email is not copied", async () => {
    await db.query(`update public.profiles set full_name = '', phone = null where id = $1`, [staff]);
    assertEq(await row(s), "Nhân Viên Thật|0912000302|staff.es@test.vn", "blank");
    await asUser(owner);
    await one(`select public.update_employee($1, 'Nhân Viên Thật', null, 'STAFF', array[$2]::uuid[])`, [s, mine.prop]);
    await asSuperuser();
    assertEq(await row(s), "Nhân Viên Thật|0912000302|staff.es@test.vn", "saved without a phone");
    await invite(owner, "Chờ", "cho.es@test.vn", null, "STAFF", mine.prop);
    await asSuperuser();
    await db.query(`update public.profiles set email = 'cho.es@test.vn', full_name = 'Nhân Viên Thật' where id = $1`, [staff]);
    assertEq(await row(s), "Nhân Viên Thật|0912000302|staff.es@test.vn", "taken");
    await db.query(`update public.profiles set email = 'staff.es@test.vn' where id = $1`, [staff]);
  });
  await check("a locked employment receives nothing new until it is unlocked", async () => {
    await asUser(owner2);
    await one(`select public.set_employee_locked($1, true, 'Nghỉ việc')`, [m2]);
    await one(`select public.update_employee($1, 'Đặt Bừa', null, 'MANAGER', '{}')`, [m2]);
    await asUser(mgr);
    await db.query(`update public.profiles set phone = '0912000304' where id = $1`, [mgr]);
    await asSuperuser();
    assertEq(await row(m2), "Tên Mới|0912000303|moi.es@test.vn", "locked");
    assertEq(await one(`select phone from public.employees where id = $1`, [m]), "0912000304", "active");
    await asUser(owner2);
    await one(`select public.set_employee_locked($1, false)`, [m2]);
    await asSuperuser();
    assertEq(await one(`select phone from public.employees where id = $1`, [m2]), "0912000304", "unlocked");
  });

  await asUser(owner);
  const ten = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Thuê E', '0911000031') returning id`, [owner]);
  await asSuperuser();
  await db.query(`update public.tenants set user_id = $1 where id = $2`, [renter, ten]);
  await asUser(owner);
  await one(
    `select public.create_rental_contract($1, $2, array[]::uuid[], ((now() at time zone 'Asia/Ho_Chi_Minh')::date - 10), ((now() at time zone 'Asia/Ho_Chi_Minh')::date + 300), 2000000, 0, 5)`,
    [mine.room, ten],
  );
  const report = (title) => one(`select public.create_maintenance_request($1, $2, 'Mô tả', 'plumbing', 'normal', '{}')`, [mine.room, title]);
  const told = (id) =>
    one(
      `select string_agg(p.full_name, ',' order by p.full_name collate "C") from public.notifications n join public.profiles p on p.id = n.recipient_user_id
        where n.type = 'maintenance_reported' and n.data ->> 'requestId' = $1`,
      [id],
    );
  await check("a new repair request reaches the landlord, the manager and the staff of that property only", async () => {
    await asUser(renter);
    const id = await report("Rò nước");
    await asSuperuser();
    assertEq(await told(id), "Chủ E,Nhân Viên Thật,Tên Mới", "recipients");
    const n = (await db.query(`select body, data ->> 'side' as side from public.notifications where type = 'maintenance_reported' and recipient_user_id = $1 and data ->> 'requestId' = $2`, [mgr, id])).rows[0];
    assertEq(`${n.body}|${n.side}`, "Chủ E: Phòng E101: Rò nước|manage", "two workplaces: says whose house");
  });
  await check("whoever did it is not told about it", async () => {
    await asUser(mgr);
    const id = await report("Quản lý báo");
    await asSuperuser();
    assertEq(await told(id), "Chủ E,Nhân Viên Thật", "without the manager");
  });
  await check("money news goes to managers, never to staff; subscription news to the landlord alone", async () => {
    await one(`select private.notify($1, $1, 'transfer_needs_match', 'x', 'x', '{"es":1}')`, [owner]);
    await one(`select private.notify($1, $1, 'subscription_assigned', 'x', 'x', '{"es":1}')`, [owner]);
    await one(`select private.notify($1, $2, 'payment_received', 'x', 'x', '{"es":1}')`, [owner, renter]);
    assertEq(
      await one(`select string_agg(n.type || ':' || p.full_name, ',' order by n.type, p.full_name collate "C") from public.notifications n join public.profiles p on p.id = n.recipient_user_id where n.data ->> 'es' = '1'`),
      "payment_received:Thuê E,subscription_assigned:Chủ E,transfer_needs_match:Chủ E,transfer_needs_match:Tên Mới",
      "recipients",
    );
  });
  // ── 20270106000300 ──
  const repair = (id) => db.query(`select status, assigned_employee_id as who from public.maintenance_requests where id = $1`, [id]).then((r) => `${r.rows[0].status}|${r.rows[0].who}`);
  const GIVE = `update public.maintenance_requests set assigned_employee_id = $2, status = 'assigned' where id = $1`;
  const notices = (type, key, value) =>
    one(
      `select string_agg(p.full_name, ',' order by p.full_name collate "C") from public.notifications n join public.profiles p on p.id = n.recipient_user_id where n.type = $1 and n.data ->> $2 = $3`,
      [type, key, value],
    );
  let job, job2;
  await check("a repair is given only to someone who works at that property", async () => {
    await asUser(owner);
    [job, job2] = [await report("Giao việc"), await report("Việc hai")];
    await expectError(GIVE, [job, aw], "EMPLOYEE_NOT_ASSIGNABLE");
    await db.query(GIVE, [job, s]);
    await db.query(GIVE, [job2, m]);
    assertEq(await repair(job), `assigned|${s}`, "given");
  });
  await check("staff see who has a repair at their property; others see nothing", async () => {
    await asUser(staff);
    assertEq(await one(`select string_agg(full_name, ',' order by full_name collate "C") from public.repair_assignees($1)`, [owner]), "Nhân Viên Thật,Tên Mới", "staff");
    for (const uid of [away, renter, owner2]) {
      await asUser(uid);
      assertEq(await one(`select count(*) from public.repair_assignees($1)`, [owner]), 0, "outsider");
    }
  });
  await check("staff finishing a repair tells the landlord and managers; the landlord's own change does not", async () => {
    await asUser(staff);
    await db.query(`update public.maintenance_requests set status = 'resolved' where id = $1`, [job]);
    await asUser(owner);
    await db.query(`update public.maintenance_requests set status = 'cancelled' where id = $1`, [job2]);
    await asSuperuser();
    assertEq(await notices("maintenance_done", "requestId", job), "Chủ E,Tên Mới", "done");
    assertEq(await notices("maintenance_done", "requestId", job2), null, "own");
    assertEq(await one(`select body from public.notifications where type = 'maintenance_done' and recipient_user_id = $1`, [owner]), "Giao việc. Người cập nhật: Nhân Viên Thật", "body");
  });
  await check("locking a person or moving them away gives open repairs back, finished ones keep the name", async () => {
    await asUser(owner);
    const [a, b] = [await report("Còn dở"), await report("Mới giao")];
    await db.query(GIVE, [a, s]);
    await db.query(`update public.maintenance_requests set status = 'in_progress' where id = $1`, [a]);
    await db.query(GIVE, [b, s]);
    await one(`select public.update_employee($1, 'x', null, 'STAFF', array[$2, $3]::uuid[])`, [s, mine.prop, far.prop]);
    assertEq(await repair(b), `assigned|${s}`, "still theirs");
    await one(`select public.update_employee($1, 'x', null, 'STAFF', array[$2]::uuid[])`, [s, far.prop]);
    assertEq([await repair(a), await repair(b), await repair(job)].join(), `in_progress|null,open|null,resolved|${s}`, "moved");
    await one(`select public.update_employee($1, 'x', null, 'STAFF', array[$2]::uuid[])`, [s, mine.prop]);
    await db.query(GIVE, [b, s]);
    await one(`select public.set_employee_locked($1, true, 'Nghỉ việc')`, [s]);
    assertEq(await repair(b), "open|null", "locked");
    await one(`select public.set_employee_locked($1, false)`, [s]);
    await asSuperuser();
    assertEq(await one(`select string_agg(title, ',' order by title) from public.notifications where type = 'maintenance_unassigned' and recipient_user_id = $1`, [owner]), "1 việc sửa chữa cần giao lại,2 việc sửa chữa cần giao lại", "notices");
  });
  await check("staff readings: one notice for many meters, none for the manager's own, approval does not notify", async () => {
    const READ = `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value) values ($1, $2, $3, date_trunc('month', now())::date, 0, $4)`;
    await asUser(staff);
    await db.query(READ, [owner, mine.room, "electricity", 10]);
    await db.query(READ, [owner, mine.room, "water", 5]);
    await db.query(`update public.utility_readings set current_value = 11 where room_id = $1 and utility_type = 'electricity'`, [mine.room]);
    await asUser(mgr);
    await db.query(`update public.utility_readings set confirmed_by = $2, confirmed_at = now() where room_id = $1`, [mine.room, mgr]);
    await db.query(READ, [owner, far.room, "water", 5]);
    await asSuperuser();
    assertEq(await notices("readings_waiting", "propertyId", mine.prop), "Chủ E,Tên Mới", "once each");
    assertEq(await notices("readings_waiting", "propertyId", far.prop), null, "manager");
  });
  await check("repair changes are in the landlord's log with the person who made them", async () => {
    await asUser(owner);
    assertEq(await one(`select count(*) from public.audit_logs where action = 'maintenance_requests.update' and entity_id = $1 and actor_id = $2`, [job, staff]), 1, "row");
    await asUser(mgr);
    assertEq(await one(`select count(*) from public.audit_logs where owner_id = $1`, [owner]), 0, "managers do not read it");
  });
  await check("a person cannot rename someone else's account", async () => {
    await asUser(owner);
    const r = await db.query(`update public.profiles set full_name = 'X' where id = $1 returning id`, [mgr]);
    assertEq(r.rows.length, 0, "rows");
    await expectError(`select private.profile_to_employees()`, [], "permission denied");
  });
}
