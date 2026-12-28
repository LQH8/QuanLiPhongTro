/**
 * PGlite checks for 20261226000100_move_out_cotenants_payment_lock — one block per section of the migration.
 * Shared fixtures: owner A (pro plan, property p1 / building b1), owner B, STAFF (p1), renter.
 */
export async function runBatch2Checks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, U, ctx } = t;
  const s = {};

  log("Batch 2 (move-out, co-tenants, payment lock):");

  await asUser(U.ownerA);
  s.room = await one(
    `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, 'MO1', 3000000) returning id`,
    [U.ownerA, ctx.p1, ctx.b1],
  );
  s.tA = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Lê Rời', '0987000401') returning id`, [U.ownerA]);
  s.tB = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Trần Ở Ghép', '0987000402') returning id`, [U.ownerA]);
  s.tC = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Vũ Đến', '0987000403') returning id`, [U.ownerA]);
  s.x = await one(
    `select public.create_rental_contract($1, $2, '{}', current_date - 60, current_date + 300, 3000000, 3000000, 5)`,
    [s.room, s.tA],
  );
  // last month's reading: the move-out value may not go below it
  await db.query(
    `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by)
     values ($1, $2, 'electricity', (date_trunc('month', current_date) - interval '1 month')::date, 1000, 1200, $1)`,
    [U.ownerA, s.room],
  );

  await check("§1 move-out readings: stored per contract, never below last month, no client writes", async () => {
    await asUser(U.ownerA);
    await expectError(
      `select public.terminate_rental_contract($1, current_date, 'Chuyển đi', '[{"utility_type":"electricity","value":1100}]'::jsonb)`,
      [s.x],
      "READING_BELOW_PREVIOUS",
    );
    await expectError(
      `select public.terminate_rental_contract($1, current_date, 'Chuyển đi',
         '[{"utility_type":"water","value":5},{"utility_type":"water","value":6}]'::jsonb)`,
      [s.x],
      "INVALID_INPUT",
    );
    await expectError(
      `insert into public.meter_handovers (owner_id, contract_id, room_id, utility_type, reading_value, read_on)
       values ($1, $2, $3, 'electricity', 1, current_date)`,
      [U.ownerA, s.x, s.room],
      "permission denied",
    );
    await db.query(
      `select public.terminate_rental_contract($1, current_date, 'Chuyển đi',
         '[{"utility_type":"electricity","value":1250.5},{"utility_type":"water","value":80}]'::jsonb)`,
      [s.x],
    );
    assertEq(await one(`select status from public.rental_contracts where id = $1`, [s.x]), "terminated", "terminated");
    assertEq(
      await one(`select string_agg(utility_type || '=' || reading_value::text, ',' order by utility_type) from public.meter_handovers where contract_id = $1`, [s.x]),
      "electricity=1250.50,water=80.00",
      "handovers stored",
    );
    await asUser(U.staff);
    assertEq(await one(`select count(*) from public.meter_handovers where contract_id = $1`, [s.x]), 2, "STAFF of the property reads them");
    await asUser(U.ownerB);
    assertEq(await one(`select count(*) from public.meter_handovers where contract_id = $1`, [s.x]), 0, "another owner sees nothing");
    // the 3-argument call (no readings) keeps working
    await asUser(U.ownerA);
    s.y = await one(
      `select public.create_rental_contract($1, $2, '{}', current_date + 1, current_date + 300, 3200000, 3200000, 5)`,
      [s.room, s.tC],
    );
  });

  await check("§2 co-tenants move in and out of an active contract; the holder cannot be removed", async () => {
    await asUser(U.ownerA);
    await db.query(`select public.add_contract_tenant($1, $2, current_date + 1)`, [s.y, s.tB]);
    await expectError(`select public.add_contract_tenant($1, $2, current_date + 1)`, [s.y, s.tB], "TENANT_ALREADY_ON_CONTRACT");
    await expectError(`select public.add_contract_tenant($1, $2, current_date - 400)`, [s.y, s.tA], "INVALID_INPUT");
    await expectError(`select public.end_contract_tenant($1, $2, current_date)`, [s.y, s.tC], "PRIMARY_TENANT_LOCKED");
    await expectError(`select public.add_contract_tenant($1, $2, current_date + 1)`, [ctx.c1, s.tB], "TENANT_HAS_ACTIVE_CONTRACT");
    await asUser(U.staff);
    await expectError(`select public.add_contract_tenant($1, $2, current_date + 1)`, [s.y, s.tA], "FORBIDDEN");
    await asUser(U.ownerB);
    await expectError(`select public.end_contract_tenant($1, $2, current_date)`, [s.y, s.tB], "FORBIDDEN");

    await asSuperuser();
    await db.query(`update public.contract_tenants set joined_at = current_date - 3 where contract_id = $1 and tenant_id = $2`, [s.y, s.tB]);
    await asUser(U.ownerA);
    await db.query(`select public.end_contract_tenant($1, $2, current_date)`, [s.y, s.tB]);
    assertEq(await one(`select left_at = current_date from public.contract_tenants where contract_id = $1 and tenant_id = $2`, [s.y, s.tB]), true, "left_at set");
    await expectError(`select public.end_contract_tenant($1, $2, current_date)`, [s.y, s.tB], "TENANT_NOT_ON_CONTRACT");
    await db.query(`select public.add_contract_tenant($1, $2, current_date + 2)`, [s.y, s.tB]);
    assertEq(await one(`select left_at is null from public.contract_tenants where contract_id = $1 and tenant_id = $2`, [s.y, s.tB]), true, "moved back in");
    await asSuperuser();
    assertEq(await one(`select count(*) from public.audit_logs where entity_id = $1 and action like 'contract_tenants.%'`, [s.y]), 3, "each change audited");
  });

  await check("§3 one bank transfer is credited at most once in total, even across invoices", async () => {
    await asUser(U.ownerA);
    const period = await one(`select date_trunc('month', current_date)::date::text`);
    const next = await one(`select (date_trunc('month', current_date) + interval '1 month')::date::text`);
    const line = (amount) => JSON.stringify([{ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: amount, amount }]);
    const invA = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [s.x, period, line(300000)])).invoice_id;
    const invB = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [s.y, next, line(400000)])).invoice_id;
    await db.query(`select public.issue_invoice($1, current_date + 5)`, [invA]);
    await db.query(`select public.issue_invoice($1, current_date + 5)`, [invB]);

    await asSuperuser();
    const ev = await one(
      `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload, match_status, error)
       values ($1, 'sepay', 'race-1', '0011001234567', 500000, 'CK', 'in', now(), '{}', 'unmatched', 'NO_PAYMENT_CODE') returning id`,
      [U.ownerA],
    );
    // the owner matches the transfer by hand: 400k goes to B, 100k is left over
    await asUser(U.ownerA);
    await db.query(`select public.match_webhook_event($1, $2)`, [ev, invB]);
    // a late SePay retry now tries the whole 500k on A: only the 100k left may move
    await asServiceRole();
    await db.query(`select public.apply_payment($1, 500000, 'bank_transfer', now(), $2)`, [invA, ev]);
    await db.query(`select public.apply_payment($1, 500000, 'bank_transfer', now(), $2)`, [invA, ev]); // retry again
    await asSuperuser();
    assertEq(await one(`select sum(amount)::bigint from public.payments where webhook_event_id = $1 and status = 'confirmed'`, [ev]), 500000, "never more than the transfer");
    assertEq(await one(`select paid_amount from public.invoices where id = $1`, [invA]), 100000, "A got the remainder only");
    // fully used: a third invoice gets nothing
    await asServiceRole();
    const again = await one(`select (public.apply_payment($1, 500000, 'bank_transfer', now(), $2)).invoice_id`, [invA, ev]);
    assertEq(again, invA, "idempotent answer");
    await asSuperuser();
    assertEq(await one(`select count(*) from public.payments where webhook_event_id = $1`, [ev]), 2, "two credits in total");
  });

  await asSuperuser();
}
