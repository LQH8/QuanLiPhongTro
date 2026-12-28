/**
 * PGlite checks for 20261231000200: what a renter still sees after a contract ended, repair photos, notices to
 * co-tenants, repair progress, due reminders. Own owner + people.
 */
export async function runRenterHistoryChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser, asServiceRole, U } = t;
  log("Renter history + notices:");
  const u = (n) => `c${n}000000-0000-4000-8000-0000000000c${n}`;
  const [owner, primary, mate, gone, next] = [u(1), u(2), u(3), u(4), u(5)];
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.e@test.vn', '{"full_name":"Chủ E","account_type":"OWNER"}', now()),
     ($2, 'primary.e@test.vn', '{"full_name":"Đứng tên","account_type":"TENANT"}', now()),
     ($3, 'mate.e@test.vn', '{"full_name":"Ở ghép","account_type":"TENANT"}', now()),
     ($4, 'gone.e@test.vn', '{"full_name":"Đã dọn đi","account_type":"TENANT"}', now()),
     ($5, 'next.e@test.vn', '{"full_name":"Khách sau","account_type":"TENANT"}', now())`,
    [owner, primary, mate, gone, next],
  );
  const property = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu E', '1 Láng', 'Hà Nội') returning id`, [owner]);
  const building = await one(`insert into public.buildings (owner_id, property_id, name, code) values ($1, $2, 'Tòa E', 'E') returning id`, [owner, property]);
  const room = (code) =>
    one(`insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, $4, 2000000) returning id`, [owner, property, building, code]);
  const oldRoom = await room("E1");
  const newRoom = await room("E2");
  const tenant = (user, name) => one(`insert into public.tenants (owner_id, user_id, full_name, phone) values ($1, $2, $3, '0987000888') returning id`, [owner, user, name]);
  const [tPrimary, tMate, tGone, tNext] = [await tenant(primary, "Đứng tên"), await tenant(mate, "Ở ghép"), await tenant(gone, "Đã dọn đi"), await tenant(next, "Khách sau")];
  const contract = async (roomId, who, no, from, to, status) => {
    const id = await one(
      `insert into public.rental_contracts (owner_id, room_id, primary_tenant_id, contract_no, start_date, end_date, rent_amount, status)
       values ($1, $2, $3, $4, current_date + $5::int, current_date + $6::int, 2000000, $7) returning id`,
      [owner, roomId, who, no, from, to, status],
    );
    await db.query(
      `insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at, left_at)
       values ($1, $2, $3, true, current_date + $4::int, case when $5 = 'active' then null else current_date + $6::int end) on conflict do nothing`,
      [owner, id, who, from, status, to],
    );
    return id;
  };
  // the primary renter moved from E1 (ended) to E2; E1 now belongs to someone else
  await contract(oldRoom, tPrimary, "HDE1", -200, -100, "terminated");
  await contract(oldRoom, tNext, "HDE2", -60, 300, "active");
  const live = await contract(newRoom, tPrimary, "HDE3", -90, 300, "active");
  await db.query(
    `insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at, left_at)
     values ($1, $2, $3, false, current_date - 90, null), ($1, $2, $4, false, current_date - 90, current_date - 30)`,
    [owner, live, tMate, tGone],
  );
  const inbox = async (user, type) => {
    await asSuperuser();
    return one(`select count(*) from public.notifications where recipient_user_id = $1 and type = $2`, [user, type]);
  };

  await check("ended contract: names of the room only, the live room row stays closed", async () => {
    await asUser(primary);
    assertEq(await one(`select string_agg(room_code, ',' order by room_code) from public.my_contract_rooms()`), "E1,E2", "rooms on my contracts");
    assertEq(await one(`select string_agg(code, ',') from public.rooms`), "E2", "live rows");
    for (const other of [owner, U.ownerA]) {
      await asUser(other);
      assertEq(await one(`select count(*) from public.my_contract_rooms()`), 0, "not a renter");
    }
    await asAnon();
    await expectError(`select * from public.my_contract_rooms()`, [], "permission denied");
  });

  await check("meter readings: my own stay in the old room, nothing of the next renter", async () => {
    await asSuperuser();
    for (const ago of [150, 20])
      await db.query(
        `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value)
         values ($1, $2, 'water', date_trunc('month', current_date - $3::int)::date, $3::int, $3::int + 5)`,
        [owner, oldRoom, ago],
      );
    const seen = (user) => asUser(user).then(() => one(`select string_agg(previous_value::int::text, ',') from public.my_utility_readings() where room_id = $1`, [oldRoom]));
    assertEq(await seen(primary), "150", "former renter");
    assertEq(await seen(next), "20", "next renter");
  });

  await check("repair photos: the reporter keeps them, the next renter cannot open them", async () => {
    await asSuperuser();
    const mine = `${owner}/${oldRoom}/mine.jpg`;
    await db.query(`insert into storage.objects (bucket_id, name) values ('maintenance-photos', $1)`, [mine]);
    await db.query(
      `insert into public.maintenance_requests (owner_id, room_id, tenant_id, reported_by, title, description, category, photo_paths)
       values ($1, $2, $3, $4, 'Vòi rỉ', 'x', 'plumbing', array[$5])`,
      [owner, oldRoom, tPrimary, primary, mine],
    );
    const photos = (user) => asUser(user).then(() => one(`select count(*) from storage.objects where name = $1`, [mine]));
    assertEq(await photos(primary), 1, "reporter");
    assertEq(await photos(owner), 1, "owner");
    assertEq(await photos(next), 0, "next renter");
    assertEq(await photos(U.ownerB), 0, "another owner");
    await asUser(next);
    await db.query(`insert into storage.objects (bucket_id, name) values ('maintenance-photos', $1)`, [`${owner}/${oldRoom}/new.jpg`]); // still allowed to upload
    await expectError(`insert into storage.objects (bucket_id, name) values ('maintenance-photos', $1)`, [`${owner}/${newRoom}/x.jpg`], "row-level security");
  });

  let invoice;
  await check("invoice + payment notices reach the roommate once, not someone who left", async () => {
    await asSuperuser();
    invoice = await one(
      `insert into public.invoices (owner_id, contract_id, room_id, tenant_id, invoice_no, period, status, subtotal_amount, total_amount, payment_code)
       values ($1, $2, $3, $4, 'HDON-E', date_trunc('month', current_date)::date, 'draft', 2000000, 2000000, 'SHEEEE2222') returning id`,
      [owner, live, newRoom, tPrimary],
    );
    await db.query(
      `insert into public.invoice_items (owner_id, invoice_id, item_type, description, quantity, unit_price_amount, amount) values ($1, $2, 'rent', 'Tiền phòng', 1, 2000000, 2000000)`,
      [owner, invoice],
    );
    await asUser(owner);
    await db.query(`select public.issue_invoice($1, private_today) from (select (now() at time zone 'Asia/Ho_Chi_Minh')::date + 1 as private_today) d`, [invoice]);
    await db.query(`select public.apply_payment($1, 500000, 'cash', now(), null, null, $2)`, [invoice, "e-cash-1"]).catch(async (e) => {
      throw new Error(`apply_payment: ${e.message}`);
    });
    for (const [user, n] of [[primary, 1], [mate, 1], [gone, 0], [next, 0]]) {
      assertEq(await inbox(user, "invoice_issued"), n, "invoice_issued");
      assertEq(await inbox(user, "payment_received"), n, "payment_received");
    }
  });

  await check("remind_due_invoices: once per person and kind, service role only", async () => {
    await asUser(owner);
    await expectError(`select public.remind_due_invoices()`, [], "permission denied");
    await asServiceRole();
    await db.query(`select public.remind_due_invoices()`);
    assertEq(await one(`select public.remind_due_invoices()`), 0, "second run sends nothing");
    assertEq(await inbox(mate, "invoice_due_soon"), 1, "roommate");
    assertEq(await inbox(primary, "invoice_due_soon"), 1, "primary");
    assertEq(await inbox(gone, "invoice_due_soon"), 0, "left");
    assertEq(await one(`select body like '%1,500,000%' or body like '%1.500.000%' from public.notifications where recipient_user_id = $1 and type = 'invoice_due_soon'`, [mate]), true, "remaining amount");
    await db.query(`update public.invoices set issue_date = current_date - 10, due_date = current_date - 3 where id = $1`, [invoice]);
    await asServiceRole();
    await db.query(`select public.remind_due_invoices()`);
    assertEq(await inbox(mate, "invoice_overdue"), 1, "overdue");
  });

  await check("repair progress reaches the renter who reported it; saving without a change is silent", async () => {
    await asUser(owner);
    const set = (sql) => db.query(`update public.maintenance_requests set ${sql} where owner_id = $1`, [owner]);
    await set(`status = 'in_progress'`);
    await set(`status = 'in_progress'`);
    assertEq(await inbox(primary, "maintenance_update"), 1, "in progress");
    await asUser(owner);
    await set(`resolution_note = 'Đã đặt vòi mới'`);
    assertEq(await inbox(primary, "maintenance_update"), 2, "note");
    assertEq(await inbox(mate, "maintenance_update"), 0, "not the roommate's request");
  });
}
