/**
 * PGlite checks for 20261225000200_audit_fixes_batch1 — one block per section of the migration.
 * Shared fixtures: owner A (pro plan, bank account 0011001234567 saved via save_bank_account), owner B, STAFF, MANAGER,
 * renter; rooms r1 (occupied, contract c1, invoice inv1), r2 (contract c2).
 */
export async function runAuditFixChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, U, managerId } = t;

  log("Audit fixes batch 1:");

  await check("§1 bank_accounts: no direct insert/update (RLS bypass of BANK_ACCOUNT_TAKEN); save_bank_account still works", async () => {
    await asUser(U.ownerB);
    await expectError(
      `insert into public.bank_accounts (owner_id, bank_bin, bank_code, bank_name, account_number, account_name)
       values ($1, '970999', 'VCB', 'Vietcombank', '0011001234567', 'KE GIA')`,
      [U.ownerB],
      "permission denied",
    );
    await asUser(U.ownerA);
    await expectError(`update public.bank_accounts set account_number = '0099' where owner_id = $1`, [U.ownerA], "permission denied");
    const id = await one(`select public.save_bank_account($1, '970436', 'VCB', 'Vietcombank', '0011001234567', 'CHU A', true)`, [U.ownerA]);
    assertEq(typeof id, "string", "re-save through the function");
    await asSuperuser();
    assertEq(await one(`select count(*) from public.bank_accounts where account_number = '0011001234567'`), 1, "number registered once");
  });

  await check("§2 a reserved room becomes occupied once its contract starts; owners cannot call the job", async () => {
    await asUser(U.ownerA);
    const room = await one(
      `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, 'R2S', 2500000) returning id`,
      [U.ownerA, t.ctx.p1, t.ctx.b1],
    );
    const tenant = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Phạm Dự', '0987000299') returning id`, [U.ownerA]);
    const contract = await one(
      `select public.create_rental_contract($1, $2, '{}', current_date + 5, current_date + 200, 2500000, 0, 5)`,
      [room, tenant],
    );
    assertEq(await one(`select status from public.rooms where id = $1`, [room]), "reserved", "reserved before start");
    await expectError(`select public.activate_started_contracts()`, [], "permission denied");
    await asServiceRole();
    await one(`select public.activate_started_contracts()`); // may flip other fixture rooms that are already due
    await asSuperuser();
    assertEq(await one(`select status from public.rooms where id = $1`, [room]), "reserved", "not yet due → untouched");
    await asServiceRole();
    // the start date arrives (shift the contract back instead of the clock)
    await asSuperuser();
    await db.query(`update public.rental_contracts set start_date = current_date - 1 where id = $1`, [contract]);
    await asServiceRole();
    assertEq(await one(`select public.activate_started_contracts()`) >= 1, true, "job flipped the room");
    assertEq(await one(`select status from public.rooms where id = $1`, [room]), "occupied", "occupied after start");
    assertEq(await one(`select public.activate_started_contracts()`), 0, "idempotent");
  });

  await check("§3 a MANAGER cannot accept a renter invitation sent to their own e-mail; the renter stays unlinked", async () => {
    await asSuperuser();
    assertEq(await one(`select count(*) from public.employees where owner_id = $1 and user_id = $2`, [U.ownerA, managerId]), 1, "manager is staff of A");
    await asUser(managerId);
    const tenant = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Đỗ Mời', '0987000298') returning id`, [U.ownerA]);
    const inv = await one(`select public.invite_tenant_account($1, 'manager@test.vn')`, [tenant]);
    await expectError(`select public.accept_tenant_invitation($1)`, [inv], "INVITATION_STAFF_ACCOUNT");
    await asSuperuser();
    assertEq(await one(`select user_id from public.tenants where id = $1`, [tenant]), null, "renter not linked");
    assertEq(await one(`select count(*) from public.user_roles where user_id = $1 and role = 'TENANT'`, [managerId]), 0, "no TENANT role");
  });

  await check("§4 a billed reading cannot change (READING_BILLED); after void a STAFF edit needs re-confirmation; audited", async () => {
    const { ctx } = t;
    await asUser(U.ownerA);
    const p2 = await one(`select (date_trunc('month', current_date) + interval '7 months')::date::text`); // a period no other check bills
    const reading = await one(
      `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, confirmed_by)
       values ($1, $2, 'electricity', $3::date, 100, 150, $1) returning id`,
      [U.ownerA, ctx.r2, p2],
    );
    assertEq(await one(`select confirmed_by is not null from public.utility_readings where id = $1`, [reading]), true, "owner-confirmed");
    const lines = JSON.stringify([
      { item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: 2800000, amount: 2800000 },
      { item_type: "electricity", description: "Tiền điện", quantity: 50, unit_price_amount: 3800, amount: 190000, utility_reading_id: reading },
    ]);
    const created = await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c2, p2, lines]);
    assertEq(created.created, true, "fresh invoice");
    const inv = created.invoice_id;

    await asUser(U.staff);
    await expectError(`update public.utility_readings set current_value = 999 where id = $1`, [reading], "READING_BILLED");
    await asUser(U.ownerA);
    await expectError(`update public.utility_readings set current_value = 999 where id = $1`, [reading], "READING_BILLED");

    await db.query(`select public.void_invoice($1, 'Ghi sai chỉ số')`, [inv]);
    await asUser(U.staff);
    await db.query(`update public.utility_readings set current_value = 160 where id = $1`, [reading]);
    await asSuperuser();
    assertEq(await one(`select current_value::int || '|' || (confirmed_by is null) from public.utility_readings where id = $1`, [reading]), "160|true", "staff edit unconfirmed");
    assertEq(await one(`select count(*) from public.audit_logs where entity_type = 'utility_readings' and entity_id = $1 and action = 'utility_readings.update'`, [reading]) >= 1, true, "audited");
  });

  await asSuperuser();
}
