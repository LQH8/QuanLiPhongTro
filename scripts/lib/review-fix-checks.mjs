/**
 * PGlite checks for 20261230000100: plan assignment by an admin, a renter reads only the months of their own stay,
 * the note on a repair. Uses its own owner / room / renters so it does not depend on what earlier checks left behind.
 */
export async function runReviewFixChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser, U } = t;
  log("Review fixes (plan assignment, reading privacy, repair note):");
  const admin = "a1000000-0000-4000-8000-0000000000ad"; // created by runPortalAdminChecks
  const owner = "a2000000-0000-4000-8000-0000000000a2";
  const oldRenter = "a3000000-0000-4000-8000-0000000000a3";
  const newRenter = "a4000000-0000-4000-8000-0000000000a4";
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.c@test.vn', '{"full_name":"Chủ C","account_type":"OWNER"}', now()),
     ($2, 'old.renter@test.vn', '{"full_name":"Khách Cũ","account_type":"TENANT"}', now()),
     ($3, 'new.renter@test.vn', '{"full_name":"Khách Mới","account_type":"TENANT"}', now())`,
    [owner, oldRenter, newRenter],
  );
  const planId = (code) => one(`select id from public.subscription_plans where code = $1`, [code]);
  const pro = await planId("pro");
  const business = await planId("business");
  const assign = (who, plan, months, reason = "Đã chuyển khoản") =>
    db.query(`select public.admin_set_owner_plan($1, $2, $3, $4)`, [who, plan, months, reason]);

  await check("only a platform admin assigns a plan", async () => {
    for (const u of [owner, U.ownerB, U.tenant, U.staff]) {
      await asUser(u);
      await expectError(`select public.admin_set_owner_plan($1, $2, 1, 'tự nâng gói')`, [owner, pro], "FORBIDDEN");
    }
    await asAnon();
    await expectError(`select public.admin_set_owner_plan($1, $2, 1, 'tự nâng gói')`, [owner, pro], "permission denied");
    await asUser(owner);
    await expectError(`insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
      values ($1, $2, 'active', now(), now() + interval '1 year')`, [owner, pro], "permission denied");
  });

  await check("assigning a plan lifts the free limits: the owner can invite an employee", async () => {
    const invite = `insert into public.employees (owner_id, email, full_name, role, status) values ($1, 'nv.c@test.vn', 'NV C', 'STAFF', 'invited')`;
    await asSuperuser();
    await expectError(invite, [owner], "PLAN_LIMIT_REACHED");
    await asUser(admin);
    await assign(owner, pro, 6);
    await asSuperuser();
    await db.query(invite, [owner]);
    assertEq(await one(`select count(*) from public.notifications where recipient_user_id = $1 and type = 'subscription_assigned'`, [owner]), 1, "owner notified");
    assertEq(await one(`select metadata ->> 'reason' from public.audit_logs where owner_id = $1 and action = 'subscription.assigned'`, [owner]), "Đã chuyển khoản", "audited");
  });

  await check("changing plan keeps history and exactly one live subscription; the admin list shows it", async () => {
    await asUser(admin);
    await assign(owner, business, 1);
    const row = (await db.query(`select plan_code, plan_id, plan_ends_at > now() + interval '27 days' as ok from public.admin_list_owners() where owner_id = $1`, [owner])).rows[0];
    assertEq(row.plan_code, "business", "plan code");
    assertEq(row.plan_id, business, "plan id");
    assertEq(row.ok, true, "period end");
    await asSuperuser();
    assertEq(await one(`select string_agg(status, ',' order by status) from public.subscriptions where owner_id = $1`, [owner]), "active,cancelled", "history");
  });

  await check("bad input is refused: months, reason, plan, non-owner account", async () => {
    await asUser(admin);
    const sql = `select public.admin_set_owner_plan($1, $2, $3, $4)`;
    await expectError(sql, [owner, pro, 0, "Đã chuyển khoản"], "INVALID_INPUT");
    await expectError(sql, [owner, pro, 37, "Đã chuyển khoản"], "INVALID_INPUT");
    await expectError(sql, [owner, pro, 1, "abc"], "INVALID_INPUT");
    await expectError(sql, [owner, owner, 1, "Đã chuyển khoản"], "PLAN_NOT_FOUND");
    await expectError(sql, [newRenter, pro, 1, "Đã chuyển khoản"], "OWNER_NOT_FOUND");
  });

  let room, repair;
  await check("a new renter reads only the months of their own stay, never the previous renter's", async () => {
    await asSuperuser();
    const property = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu C', '1 Láng', 'Hà Nội') returning id`, [owner]);
    const building = await one(`insert into public.buildings (owner_id, property_id, name, code) values ($1, $2, 'Tòa C', 'C') returning id`, [owner, property]);
    room = await one(`insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, 'C1', 2000000) returning id`, [owner, property, building]);
    const contract = async (user, no, status, start, end, left) => {
      const tenant = await one(`insert into public.tenants (owner_id, user_id, full_name, phone) values ($1, $2, $3, '0987000999') returning id`, [owner, user, no]);
      const id = await one(
        `insert into public.rental_contracts (owner_id, room_id, primary_tenant_id, contract_no, start_date, end_date, rent_amount, status)
         values ($1, $2, $3, $4, $5::date, $6::date, 2000000, $7) returning id`, [owner, room, tenant, no, start, end, status]);
      await db.query(`insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at, left_at) values ($1, $2, $3, true, $4::date, $5::date)`, [owner, id, tenant, start, left]);
    };
    await contract(oldRenter, "HD-C-OLD", "terminated", "2026-01-05", "2026-06-10", "2026-06-10");
    await contract(newRenter, "HD-C-NEW", "active", "2026-08-15", "2027-08-14", null);
    for (let m = 1; m <= 10; m++) {
      await db.query(
        `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by)
         values ($1, $2, 'electricity', $3::date, $4, $5, $1)`, [owner, room, `2026-${String(m).padStart(2, "0")}-01`, m * 100, m * 100 + 100]);
    }
    const months = (from = "utility_readings") => one(`select string_agg(to_char(period, 'MM'), ',' order by period) from public.${from} where room_id = $1`, [room]);
    await asUser(newRenter);
    assertEq(await months("my_utility_readings()"), "08,09,10", "new renter");
    await asUser(owner);
    assertEq(await months(), "01,02,03,04,05,06,07,08,09,10", "owner still sees all");
    await asUser(oldRenter);
    assertEq(await months("my_utility_readings()"), "01,02,03,04,05,06", "a renter who left keeps their own months only (20261231000200)");
    await asUser(U.ownerB);
    assertEq(await months(), null, "another owner");
  });

  await check("the repair note is saved by the owner side and readable by the renter, who cannot write it", async () => {
    await asUser(newRenter);
    repair = await one(`select public.create_maintenance_request($1, 'Hỏng đèn', 'Đèn phòng tắm', 'electric')`, [room]);
    await asUser(owner);
    await db.query(`update public.maintenance_requests set resolution_note = 'Thay bóng mới' where id = $1`, [repair]);
    await asUser(newRenter);
    assertEq(await one(`select resolution_note from public.maintenance_requests where id = $1`, [repair]), "Thay bóng mới", "renter reads");
    await db.query(`update public.maintenance_requests set resolution_note = 'x' where id = $1`, [repair]);
    assertEq(await one(`select resolution_note from public.maintenance_requests where id = $1`, [repair]), "Thay bóng mới", "renter cannot write");
  });
  await asSuperuser();
}
