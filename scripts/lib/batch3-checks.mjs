/** PGlite checks for 20270105000100–200 (starting meter values, room transfer, employee invitations, landlord contact). */
export async function runBatch3Checks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser } = t;
  log("Room transfer and starting meters:");
  const [owner, other, renter, newbie, landlord2] = [1, 2, 3, 4, 5].map((n) => `7b${n}00000-0000-4000-8000-0000000007b${n}`);
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.b3@test.vn', '{"full_name":"Chủ B","account_type":"OWNER","phone":"0912000111"}', now()),
     ($2, 'other.b3@test.vn', '{"full_name":"Chủ C","account_type":"OWNER"}', now()),
     ($3, 'renter.b3@test.vn', '{"full_name":"Thuê B","account_type":"TENANT"}', now()),
     ($4, 'newbie.b3@test.vn', '{"full_name":"Lỡ Tay","account_type":"OWNER"}', now()),
     ($5, 'landlord2.b3@test.vn', '{"full_name":"Chủ D","account_type":"OWNER"}', now())`,
    [owner, other, renter, newbie, landlord2],
  );
  const setup = async (uid, code) => {
    await asUser(uid);
    const prop = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu ' || $2::text, '1 B', 'Hà Nội') returning id`, [uid, code]);
    const b = await one(`select public.create_building_with_floors($1, 'Tòa B', 'B', 1)`, [prop]);
    const floor = await one(`select id from public.floors where building_id = $1`, [b]);
    const room = (c) =>
      one(
        `insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount, max_occupants) values ($1, $2, $3, $4, $5, 2000000, 2000000, 3) returning id`,
        [uid, prop, b, floor, c],
      );
    return { prop, room };
  };
  const mine = await setup(owner, "B");
  const [a1, a2] = [await mine.room("B101"), await mine.room("B102")];
  const theirs = await setup(other, "C");
  const c1 = await theirs.room("C101");
  await setup(landlord2, "D");
  await asUser(owner);
  const ten = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Thuê B', '0911000021') returning id`, [owner]);
  const mate = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Ở Ghép', '0911000022') returning id`, [owner]);
  await asSuperuser();
  await db.query(`update public.tenants set user_id = $1 where id = $2`, [renter, ten]);
  await asUser(owner);
  const day = (n) => one(`select (((now() at time zone 'Asia/Ho_Chi_Minh')::date) + $1::int)::text`, [n]);
  const today = await day(0);
  const contract = await one(`select public.create_rental_contract($1, $2, array[$3]::uuid[], $4::date, $5::date, 2000000, 2000000, 5)`, [a1, ten, mate, await day(-60), await day(300)]);

  const meters = (e, w) => JSON.stringify([{ utility_type: "electricity", value: e }, ...(w === undefined ? [] : [{ utility_type: "water", value: w }])]);
  const save = (m) => one(`select public.save_handover_report($1, 'move_in', '[]'::jsonb, null, $2::jsonb)`, [contract, m]);
  const sign = (id) =>
    db.query(`select public.complete_handover_report($1, 'Thuê B', $2, $3)`, [
      id, `${owner}/${id}/11111111-1111-4111-8111-111111111111.png`, `${owner}/${id}/22222222-2222-4222-8222-222222222222.png`,
    ]);
  await check("starting values: malformed ones are refused, a call without them still works", async () => {
    for (const bad of ['{"a":1}', '[{"utility_type":"gas","value":1}]', '[{"utility_type":"water","value":-1}]', '[{"utility_type":"water","value":1},{"utility_type":"water","value":2}]', '[{"utility_type":"water","value":"x"}]']) {
      await expectError(`select public.save_handover_report($1, 'move_in', '[]'::jsonb, null, $2::jsonb)`, [contract, bad], "INVALID_INPUT");
    }
    await one(`select public.save_handover_report(p_contract_id => $1, p_kind => 'move_in', p_note => 'x', p_items => '[]'::jsonb)`, [contract]);
  });
  await check("starting values are written only when both sides have signed, and a later save cannot change them", async () => {
    const id = await save(meters(100, 20));
    assertEq(await one(`select count(*) from public.meter_handovers where contract_id = $1`, [contract]), 0, "draft");
    await sign(id);
    assertEq(
      await one(`select string_agg(kind || ':' || utility_type || '=' || reading_value::text, ',' order by utility_type) from public.meter_handovers where contract_id = $1`, [contract]),
      "move_in:electricity=100.00,move_in:water=20.00",
      "signed",
    );
    await expectError(`select public.save_handover_report($1, 'move_in', '[]'::jsonb, null, $2::jsonb)`, [contract, meters(1)], "HANDOVER_LOCKED");
  });
  await check("a move-out value below the starting value is refused", () =>
    expectError(`select public.terminate_rental_contract($1, $2::date, 'Trả phòng', $3::jsonb)`, [contract, today, meters(99)], "READING_BELOW_PREVIOUS"));

  const MOVE = `select public.transfer_rental_contract($1, $2, $3::date, $4::date, $5, $6, $7::jsonb, $8::jsonb)`;
  const end = await day(300);
  const args = (over = {}) => {
    const v = { c: contract, room: a2, on: today, end, rent: 2500000, dep: 2000000, fin: meters(150, 25), start: meters(300), ...over };
    return [v.c, v.room, v.on, v.end, v.rent, v.dep, v.fin, v.start];
  };
  await check("transfer: another landlord's room, a smaller deposit, bad dates and the same room are refused", async () => {
    await expectError(MOVE, args({ room: c1 }), "FORBIDDEN");
    await expectError(MOVE, args({ dep: 1999999 }), "DEPOSIT_BELOW_CARRIED");
    await expectError(MOVE, args({ on: await day(1) }), "TRANSFER_DATE_INVALID");
    await expectError(MOVE, args({ on: await day(-59) }), "TRANSFER_DATE_INVALID");
    await expectError(MOVE, args({ end: today }), "TRANSFER_DATE_INVALID");
    await expectError(MOVE, args({ room: a1 }), "INVALID_INPUT");
    await asUser(renter);
    await expectError(MOVE, args(), "FORBIDDEN");
    await asUser(other);
    await expectError(MOVE, args(), "FORBIDDEN");
    await asUser(owner);
    assertEq(await one(`select status from public.rental_contracts where id = $1`, [contract]), "active", "nothing changed");
  });
  let next;
  await check("transfer: old contract ends the day before, same people, deposit and terms on the new one", async () => {
    next = await one(MOVE, args());
    assertEq(await one(`select status || '|' || end_date::text from public.rental_contracts where id = $1`, [contract]), `terminated|${await day(-1)}`, "old");
    assertEq(
      await one(`select status || '|' || start_date::text || '|' || rent_amount || '|' || deposit_amount || '|' || billing_day || '|' || (transferred_from = $2)::text from public.rental_contracts where id = $1`, [next, contract]),
      `active|${today}|2500000|2000000|5|true`,
      "new",
    );
    assertEq(await one(`select string_agg(tenant_id::text || is_primary::text, ',' order by is_primary) from public.contract_tenants where contract_id = $1 and left_at is null`, [next]), `${mate}false,${ten}true`, "people");
    assertEq(await one(`select string_agg(code || '=' || status, ',' order by code) from public.rooms where id in ($1, $2)`, [a1, a2]), "B101=vacant,B102=occupied", "rooms");
    assertEq(await one(`select reading_value::int from public.meter_handovers where contract_id = $1 and kind = 'move_in'`, [next]), 300, "start value");
    assertEq(await one(`select reading_value::int from public.meter_handovers where contract_id = $1 and kind = 'move_out' and utility_type = 'electricity'`, [contract]), 150, "final value");
  });
  await check("transfer: the old deposit cannot be paid back as well; a second press does nothing", async () => {
    await expectError(`select public.settle_deposit($1, 'cash')`, [contract], "DEPOSIT_TRANSFERRED");
    await expectError(MOVE, args(), "CONTRACT_NOT_ACTIVE");
  });
  await check("the next renter of the old room cannot start below what the last one ended on", async () => {
    const t2 = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Khách Mới', '0911000023') returning id`, [owner]);
    const c2 = await one(`select public.create_rental_contract($1, $2, null, $3::date, $4::date, 2000000, 0, 5)`, [a1, t2, today, end]);
    const q = `select public.save_handover_report($1, 'move_in', '[]'::jsonb, null, $2::jsonb)`;
    await expectError(q, [c2, meters(149)], "MOVE_IN_READING_LOW");
    await one(q, [c2, meters(150)]);
  });
  await check("the renter is told, sees the landlord's phone; strangers get nothing", async () => {
    await asUser(renter);
    assertEq(await one(`select count(*) from public.notifications where type = 'contract_transferred'`), 1, "notice");
    assertEq(await one(`select owner_name || '|' || phone from public.my_landlord_contacts() where contract_id = $1`, [next]), "Chủ B|0912000111", "contact");
    await asUser(other);
    assertEq(await one(`select count(*) from public.my_landlord_contacts()`), 0, "other landlord");
    await asUser(owner);
  });

  log("Employee invitations:");
  const INVITE = `select public.invite_employee('Nhân Viên B', $1, null, 'STAFF', array[$2]::uuid[])`;
  await asSuperuser();
  await db.query(
    `insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
     select $1, id, 'active', now(), now() + interval '30 days' from public.subscription_plans where code = 'pro'`,
    [owner],
  );
  await asUser(owner);
  let inv;
  await check("the link shows who invites and for what, only while the invitation is open", async () => {
    inv = await one(INVITE, ["sai.b3@test.vn", mine.prop]);
    await asAnon();
    const row = (await db.query(`select * from public.invitation_preview($1)`, [inv])).rows[0];
    assertEq([row.owner_name, row.role, row.email, row.property_names.join()].join("|"), "Chủ B|STAFF|sai.b3@test.vn|Khu B", "preview");
    assertEq(await one(`select count(*) from public.invitation_preview($1)`, [owner]), 0, "unknown id");
    await asUser(owner);
  });
  await check("a mistyped email is corrected by the landlord only", async () => {
    const FIX = `select public.update_invited_email($1, $2)`;
    await expectError(FIX, [inv, "khong-phai-email"], "INVALID_INPUT");
    await asUser(other);
    await expectError(FIX, [inv, "newbie.b3@test.vn"], "FORBIDDEN");
    await asUser(owner);
    await one(FIX, [inv, " Newbie.B3@test.vn "]);
    assertEq(await one(`select email from public.employees where id = $1`, [inv]), "newbie.b3@test.vn", "email");
  });
  await check("an empty landlord account becomes the employee; one with data is refused", async () => {
    await asUser(newbie);
    await one(`select public.accept_employee_invite($1)`, [inv]);
    assertEq(await one(`select string_agg(role, ',') from public.user_roles where user_id = $1`, [newbie]), "STAFF", "roles");
    await asUser(owner);
    await expectError(`select public.update_invited_email($1, 'x@test.vn')`, [inv], "INVALID_STATE");
    const inv2 = await one(INVITE, ["landlord2.b3@test.vn", mine.prop]);
    await asUser(landlord2);
    await expectError(`select public.accept_employee_invite($1)`, [inv2], "INVITATION_OWNER_ACCOUNT");
    assertEq(await one(`select role from public.user_roles where user_id = $1`, [landlord2]), "OWNER", "still a landlord");
    await asAnon();
    assertEq(await one(`select count(*) from public.invitation_preview($1)`, [inv]), 0, "accepted link shows nothing");
    await asUser(owner);
  });
  await check("price table: SePay matching is listed once, on the free plan the others include", async () => {
    await asSuperuser();
    assertEq(await one(`select string_agg(code, ',') from public.subscription_plans where 'Đối soát tự động qua SePay' = any (features)`), "free", "plans");
  });
  await check("notifications write money one way", async () => {
    await asSuperuser();
    assertEq(await one(`select private.format_vnd(1500000)`), "1.500.000 ₫", "format");
    assertEq(await one(`select count(*) from pg_proc where prosrc like '%FM999G999G999G999'')%'`), 0, "old format left");
  });
}
