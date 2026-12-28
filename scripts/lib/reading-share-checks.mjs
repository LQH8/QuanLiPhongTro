/** PGlite checks for 20270108000100: a renter reads their own share of the month they moved in or out. */
export async function runReadingShareChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, asAnon } = t;
  log("Renter's share of a meter reading:");
  const [owner, before, after, plain] = [1, 2, 3, 4].map((n) => `7e${n}00000-0000-4000-8000-0000000007e${n}`);
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.rs@test.vn', '{"full_name":"Chủ R","account_type":"OWNER"}', now()),
     ($2, 'before.rs@test.vn', '{"full_name":"Người Trước","account_type":"TENANT"}', now()),
     ($3, 'after.rs@test.vn', '{"full_name":"Người Sau","account_type":"TENANT"}', now()),
     ($4, 'plain.rs@test.vn', '{"full_name":"Không Chốt Số","account_type":"TENANT"}', now())`,
    [owner, before, after, plain],
  );
  await asUser(owner);
  const prop = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu R', '1 R', 'Hà Nội') returning id`, [owner]);
  const building = await one(`select public.create_building_with_floors($1, 'Tòa R', 'R', 1)`, [prop]);
  const floor = await one(`select id from public.floors where building_id = $1`, [building]);
  const newRoom = (code) =>
    one(
      `insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount, max_occupants) values ($1, $2, $3, $4, $5, 2000000, 0, 3) returning id`,
      [owner, prop, building, floor, code],
    );
  const room = await newRoom("R1");
  const loose = await newRoom("R2");
  await asSuperuser();
  let n = 0;
  const contract = async (user, inRoom, start, end, status) => {
    n += 1;
    const tenant =
      (await one(`select id from public.tenants where user_id = $1`, [user])) ??
      (await one(`insert into public.tenants (owner_id, user_id, full_name, phone) values ($1, $2, 'Thuê R', $3) returning id`, [owner, user, `098700080${n}`]));
    const id = await one(
      `insert into public.rental_contracts (owner_id, room_id, primary_tenant_id, contract_no, start_date, end_date, rent_amount, status)
       values ($1, $2, $3, $4, $5::date, $6::date, 2000000, $7) returning id`,
      [owner, inRoom, tenant, `HD-R-${n}`, start, end, status],
    );
    await db.query(`insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at) values ($1, $2, $3, true, $4::date)`, [owner, id, tenant, start]);
    return id;
  };
  const reading = (inRoom, type, period, from, to) =>
    db.query(
      `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by, photo_path) values ($1, $2, $3, $4::date, $5, $6, $1, 'x.jpg')`,
      [owner, inRoom, type, period, from, to],
    );
  const taken = (id, inRoom, type, kind, value, on) =>
    db.query(`insert into public.meter_handovers (owner_id, contract_id, room_id, utility_type, kind, reading_value, read_on) values ($1, $2, $3, $4, $5, $6, $7::date)`, [owner, id, inRoom, type, kind, value, on]);

  const c1 = await contract(before, room, "2026-01-10", "2026-06-12", "terminated");
  const c2 = await contract(after, room, "2026-06-20", "2027-06-19", "active");
  await reading(room, "electricity", "2026-05-01", 100, 180);
  await reading(room, "electricity", "2026-06-01", 180, 300);
  await reading(room, "electricity", "2026-07-01", 300, 360);
  await reading(room, "water", "2026-06-01", 10, 25);
  await taken(c1, room, "electricity", "move_out", 230, "2026-06-12");
  await taken(c1, room, "water", "move_out", 16, "2026-06-12");
  await taken(c2, room, "electricity", "move_in", 235, "2026-06-20");

  const seen = async (user, type = "electricity") => {
    await asUser(user);
    return one(
      `select string_agg(to_char(period, 'MM') || ':' || previous_value::int || '-' || current_value::int || case when photo_path is null then '' else 'p' end, ' ' order by period)
         from public.my_utility_readings() where utility_type = $1`,
      [type],
    );
  };
  await check("the shared month is cut at the values taken on the move days, other months stay whole", async () => {
    assertEq(await seen(before), "05:100-180p 06:180-230", "leaving renter");
    assertEq(await seen(after), "06:235-300 07:300-360p", "arriving renter: own move-in value");
    assertEq(await seen(before, "water"), "06:10-16", "leaving renter, water");
    assertEq(await seen(after, "water"), "06:16-25", "arriving renter without a move-in value: the previous move-out value");
  });

  await check("a month already read before the move-in value shows no usage, never a negative one", async () => {
    await asSuperuser();
    await db.query(`update public.meter_handovers set reading_value = 310 where contract_id = $1 and kind = 'move_in'`, [c2]);
    assertEq((await seen(after)).split(" ")[0], "06:310-310", "nothing used yet");
    await asSuperuser();
    await db.query(`update public.meter_handovers set reading_value = 235 where contract_id = $1 and kind = 'move_in'`, [c2]);
  });

  await check("without a move-out value the leaving renter does not see a month someone else took over", async () => {
    const old = await contract(before, loose, "2026-02-01", "2026-06-10", "terminated");
    await contract(plain, loose, "2026-06-15", "2027-06-14", "active");
    await reading(loose, "electricity", "2026-05-01", 0, 40);
    await reading(loose, "electricity", "2026-06-01", 40, 90);
    await asUser(before);
    assertEq(await one(`select string_agg(to_char(period, 'MM'), ' ' order by period) from public.my_utility_readings() where room_id = $1`, [loose]), "05", "leaving renter");
    assertEq(await seen(plain), "06:40-90p", "the renter the invoice charges for the month sees what is charged");
    await asSuperuser();
    assertEq(typeof old, "string", "contract");
  });

  await check("a renewal in the middle of a month shows that month once and whole", async () => {
    await asSuperuser();
    const third = await newRoom("R3");
    await contract(plain, third, "2026-01-01", "2026-06-15", "terminated");
    await contract(plain, third, "2026-06-16", "2027-06-15", "active");
    await reading(third, "electricity", "2026-06-01", 500, 560);
    await asUser(plain);
    assertEq(await one(`select string_agg(previous_value::int || '-' || current_value::int, ' ') from public.my_utility_readings() where room_id = $1`, [third]), "500-560", "one row");
  });

  await check("the table itself: landlord side only; strangers and visitors get nothing", async () => {
    for (const user of [before, after, plain]) {
      await asUser(user);
      assertEq(await one(`select count(*) from public.utility_readings`), 0, "renter, direct");
    }
    await asUser(owner);
    assertEq(await one(`select count(*) from public.utility_readings where room_id = $1`, [room]), 4, "owner");
    assertEq(await one(`select count(*) from public.my_utility_readings()`), 0, "owner is not a renter");
    await asAnon();
    await expectError(`select * from public.my_utility_readings()`, [], "permission denied");
  });
  await asSuperuser();
}
