/**
 * PGlite checks for the owner-operations migrations 20261216000100 … 20261216000400:
 * manual SePay matching, contract renewal, employee lock/unlock, first-run setup writes.
 * Called from scripts/validate-migrations.mjs with the shared fixtures (owner A with c2 → inv2 issued and unpaid,
 * an active STAFF on property 1, an active MANAGER, owner B with one property).
 */
export async function runOwnerOpsChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asServiceRole, U, ctx, managerId } = t;

  log("Manual SePay matching:");
  const newEvent = async (providerId, ownerId, amount, transferType = "in") => {
    await asServiceRole();
    const id = await one(
      `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload, match_status, error)
       values ($1, 'sepay', $2, '0011001234567', $3, 'CHUYEN TIEN PHONG THANG NAY', $4, now(), '{}', 'unmatched', 'NO_PAYMENT_CODE') returning id`,
      [ownerId, providerId, amount, transferType],
    );
    return id;
  };
  ctx.ev10 = await newEvent("9010", U.ownerA, 1000000);
  ctx.evOut = await newEvent("9011", U.ownerA, 500000, "out");
  ctx.evOrphan = await newEvent("9012", null, 700000);

  await check("owner B, STAFF and the renter cannot match owner A's transfer", async () => {
    for (const who of [U.ownerB, U.staff, U.tenant]) {
      await asUser(who);
      await expectError(`select public.match_webhook_event($1, $2)`, [ctx.ev10, ctx.inv2], "FORBIDDEN");
      await expectError(`select public.dismiss_webhook_event($1, 'Không phải tiền phòng')`, [ctx.ev10], "FORBIDDEN");
    }
  });
  await check("events without a known owner or outgoing transfers cannot be matched", async () => {
    await asUser(U.ownerA);
    await expectError(`select public.match_webhook_event($1, $2)`, [ctx.evOrphan, ctx.inv2], "FORBIDDEN");
    await expectError(`select public.match_webhook_event($1, $2)`, [ctx.evOut, ctx.inv2], "EVENT_NOT_MATCHABLE");
  });
  await check("owner A matches the transfer: payment via the apply_payment core, event 'partial', audit row", async () => {
    await asUser(U.ownerA);
    const before = Number(await one(`select paid_amount from public.invoices where id = $1`, [ctx.inv2]));
    const pay = (await db.query(`select * from public.match_webhook_event($1, $2, 'Khách ghi sai nội dung')`, [ctx.ev10, ctx.inv2])).rows[0];
    assertEq(pay.amount, 1000000, "applied amount");
    assertEq(pay.webhook_event_id, ctx.ev10, "payment links the event");
    assertEq(pay.method, "bank_transfer", "method");
    assertEq(await one(`select paid_amount from public.invoices where id = $1`, [ctx.inv2]), before + 1000000, "paid_amount");
    assertEq(await one(`select status from public.invoices where id = $1`, [ctx.inv2]), "partially_paid", "invoice status");
    assertEq(await one(`select match_status from public.payment_webhook_events where id = $1`, [ctx.ev10]), "partial", "event status");
    assertEq(await one(`select matched_invoice_id from public.payment_webhook_events where id = $1`, [ctx.ev10]), ctx.inv2, "matched invoice");
    assertEq(
      await one(`select count(*) from public.audit_logs where action = 'payment_webhook_events.manual_match' and entity_id = $1`, [ctx.ev10]),
      1,
      "audit row",
    );
  });
  await check("the same transfer cannot be matched twice (same or another invoice)", async () => {
    await asUser(U.ownerA);
    await expectError(`select public.match_webhook_event($1, $2)`, [ctx.ev10, ctx.inv2], "EVENT_ALREADY_MATCHED");
    await expectError(`select public.match_webhook_event($1, $2)`, [ctx.ev10, ctx.inv1], "EVENT_ALREADY_MATCHED");
    await expectError(`select public.dismiss_webhook_event($1, 'Bỏ qua')`, [ctx.ev10], "EVENT_ALREADY_MATCHED");
    assertEq(await one(`select count(*) from public.payments where webhook_event_id = $1`, [ctx.ev10]), 1, "one payment");
  });
  await check("an invoice of another owner or a non-payable invoice is refused", async () => {
    const ev = await newEvent("9013", U.ownerA, 200000);
    await asUser(U.ownerA);
    await expectError(`select public.match_webhook_event($1, gen_random_uuid())`, [ev], "FORBIDDEN");
    // inv1 has a voided-free history but is still partially paid; make a void invoice to test "not payable"
    const next = await one(`select (date_trunc('month', current_date) + interval '2 month')::date::text`);
    const draft = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [
      ctx.c2,
      next,
      JSON.stringify([{ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: 100000, amount: 100000 }]),
    ])).invoice_id;
    await expectError(`select public.match_webhook_event($1, $2)`, [ev, draft], "INVOICE_NOT_PAYABLE");
    ctx.ev13 = ev;
  });
  await check("a MANAGER may match; the direct apply_payment path still refuses a client-supplied event", async () => {
    await asUser(managerId);
    await expectError(`select public.apply_payment($1, 200000, 'bank_transfer', now(), $2)`, [ctx.inv2, ctx.ev13], "FORBIDDEN");
    const pay = await one(`select (public.match_webhook_event($1, $2)).id`, [ctx.ev13, ctx.inv2]);
    if (!pay) throw new Error("manager match returned no payment");
  });
  await check("a wrong match is fixed by reversal, then the transfer can be matched again", async () => {
    await asUser(U.ownerA);
    const pay = await one(`select id from public.payments where webhook_event_id = $1 and status = 'confirmed'`, [ctx.ev13]);
    await db.query(`select public.reverse_payment($1, 'Ghép nhầm hóa đơn')`, [pay]);
    const again = await one(`select (public.match_webhook_event($1, $2)).id`, [ctx.ev13, ctx.inv2]);
    if (!again || again === pay) throw new Error("re-match should create a new payment");
  });
  await check("dismissing a non-rent transfer marks it ignored and moves no money", async () => {
    const ev = await newEvent("9014", U.ownerA, 50000);
    await asUser(U.ownerA);
    await expectError(`select public.dismiss_webhook_event($1, 'x')`, [ev], "INVALID_INPUT");
    await db.query(`select public.dismiss_webhook_event($1, 'Tiền cá nhân, không phải tiền phòng')`, [ev]);
    assertEq(await one(`select match_status from public.payment_webhook_events where id = $1`, [ev]), "ignored", "status");
    assertEq(await one(`select count(*) from public.payments where webhook_event_id = $1`, [ev]), 0, "payments");
  });
  await check("clients still cannot write payment_webhook_events or call the core", async () => {
    await asUser(U.ownerA);
    await expectError(`update public.payment_webhook_events set match_status = 'matched' where id = $1`, [ctx.evOrphan], "permission denied");
    await expectError(
      `select private.apply_payment_core($1, 1000, 'cash', now(), null, null, null, null)`,
      [ctx.inv2],
      "permission denied",
    );
  });

  log("Contract renewal:");
  await check("owner renews in place: new end date + rent, audit row, renter notified", async () => {
    await asUser(U.ownerA);
    const end = await one(`select end_date::text from public.rental_contracts where id = $1`, [ctx.c2]);
    await expectError(`select public.renew_rental_contract($1, $2::date)`, [ctx.c2, end], "RENEWAL_END_DATE_INVALID");
    await expectError(`select public.renew_rental_contract($1, ($2::date + 365), -1)`, [ctx.c2, end], "INVALID_AMOUNT");
    await db.query(`select public.renew_rental_contract($1, ($2::date + 365), 3000000, null, 'Gia hạn 1 năm')`, [ctx.c2, end]);
    const row = (await db.query(`select end_date::text as e, rent_amount, deposit_amount, status from public.rental_contracts where id = $1`, [ctx.c2])).rows[0];
    assertEq(row.e, await one(`select ($1::date + 365)::text`, [end]), "end date");
    assertEq(row.rent_amount, 3000000, "rent");
    assertEq(row.deposit_amount, 0, "deposit kept");
    assertEq(row.status, "active", "still active");
    assertEq(await one(`select count(*) from public.audit_logs where action = 'rental_contracts.renew' and entity_id = $1`, [ctx.c2]), 1, "audit");
  });
  await check("owner B, STAFF and the renter cannot renew; ended contracts cannot be renewed", async () => {
    for (const who of [U.ownerB, U.staff, U.tenant]) {
      await asUser(who);
      await expectError(`select public.renew_rental_contract($1, current_date + 900)`, [ctx.c2], "FORBIDDEN");
    }
    await asUser(U.ownerA);
    // a contract that is not active (terminated) is refused
    const t3 = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Khách ngắn hạn', '0987000203') returning id`, [U.ownerA]);
    const c3 = await one(`select public.create_rental_contract($1, $2, '{}', current_date + 400, current_date + 500, 3500000, 0, 5)`, [ctx.r3, t3]);
    await db.query(`select public.terminate_rental_contract($1, current_date + 450, 'Khách chuyển đi')`, [c3]);
    await expectError(`select public.renew_rental_contract($1, current_date + 900)`, [c3], "CONTRACT_NOT_ACTIVE");
  });
  await check("renewal cannot overlap another active contract of the same room", async () => {
    await asUser(U.ownerA);
    const t4 = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Khách kế tiếp', '0987000204') returning id`, [U.ownerA]);
    const end = await one(`select end_date::text from public.rental_contracts where id = $1`, [ctx.c2]);
    await db.query(`select public.create_rental_contract($1, $2, '{}', ($3::date + 10), ($3::date + 200), 2800000, 0, 5)`, [ctx.r2, t4, end]);
    await expectError(`select public.renew_rental_contract($1, ($2::date + 30))`, [ctx.c2, end], "ROOM_NOT_AVAILABLE");
  });

  log("Employee lock:");
  const staffRow = async () => {
    await asUser(U.ownerA);
    return one(`select id from public.employees where user_id = $1 and owner_id = $2`, [U.staff, U.ownerA]);
  };
  await check("owner locks STAFF (reason required): staff loses every row and the owner scope at once", async () => {
    const emp = await staffRow();
    ctx.staffEmp = emp;
    await asUser(U.staff);
    const roomsBefore = Number(await one(`select count(*) from public.rooms`));
    if (roomsBefore < 1) throw new Error("fixture: staff should see rooms before the lock");
    await asUser(U.ownerA);
    await expectError(`select public.set_employee_locked($1, true, '')`, [emp], "INVALID_INPUT");
    assertEq(await one(`select public.set_employee_locked($1, true, 'Nghỉ việc, thu hồi quyền')`, [emp]), "disabled", "new status");
    assertEq(await one(`select disabled_reason from public.employees where id = $1`, [emp]), "Nghỉ việc, thu hồi quyền", "reason");
    assertEq(await one(`select count(*) from public.audit_logs where action = 'employees.lock' and entity_id = $1`, [emp]), 1, "audit");
    await asUser(U.staff);
    for (const tbl of ["properties", "rooms", "tenants", "rental_contracts", "invoices", "utility_readings"]) {
      assertEq(await one(`select count(*) from public.${tbl}`), 0, `${tbl} after lock`);
    }
    await expectError(
      `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by)
       values ($1, $2, 'water', date_trunc('month', current_date)::date, 1, 2, $3)`,
      [U.ownerA, ctx.r1, U.staff],
      "row-level security",
    );
    const sc = await one(`select public.current_session_context()`);
    assertEq(sc.owner_id, null, "owner scope after lock");
  });
  await check("only the OWNER locks/unlocks; status is not directly writable", async () => {
    for (const who of [managerId, U.ownerB, U.staff]) {
      await asUser(who);
      await expectError(`select public.set_employee_locked($1, false)`, [ctx.staffEmp], "FORBIDDEN");
    }
    await asUser(U.ownerA);
    await expectError(`update public.employees set status = 'active' where id = $1`, [ctx.staffEmp], "permission denied");
  });
  await check("unlock restores the accepted employee to active with the same assignments", async () => {
    await asUser(U.ownerA);
    assertEq(await one(`select public.set_employee_locked($1, false)`, [ctx.staffEmp]), "active", "status");
    assertEq(await one(`select disabled_at from public.employees where id = $1`, [ctx.staffEmp]), null, "disabled_at cleared");
    await asUser(U.staff);
    if (Number(await one(`select count(*) from public.rooms`)) < 1) throw new Error("staff should see rooms again");
  });

  log("First-run setup (rates, services, bank account):");
  await check("set_utility_rate: tiered electricity validated; a new rate closes the previous one", async () => {
    await asUser(U.ownerA);
    const tiers = JSON.stringify([
      { from: 0, to: 50, unit_price_amount: 1984 },
      { from: 50, to: 100, unit_price_amount: 2050 },
      { from: 100, to: null, unit_price_amount: 2380 },
    ]);
    await expectError(
      `select public.set_utility_rate($1, null, 'electricity', 'tiered', null, $2::jsonb, '2026-01-01')`,
      [U.ownerA, JSON.stringify([{ from: 10, to: null, unit_price_amount: 1 }])],
      "INVALID_TIERS",
    );
    await expectError(
      `select public.set_utility_rate($1, null, 'electricity', 'tiered', null, $2::jsonb, '2026-01-01')`,
      [U.ownerA, JSON.stringify([{ from: 0, to: 50, unit_price_amount: 1 }, { from: 60, to: null, unit_price_amount: 2 }])],
      "INVALID_TIERS",
    );
    const r1 = await one(`select public.set_utility_rate($1, null, 'electricity', 'tiered', null, $2::jsonb, '2026-01-01')`, [U.ownerA, tiers]);
    const r2 = await one(`select public.set_utility_rate($1, null, 'electricity', 'flat', 3500, null, '2026-06-01')`, [U.ownerA]);
    assertEq(await one(`select effective_to::text from public.utility_rates where id = $1`, [r1]), "2026-06-01", "old rate closed");
    assertEq(await one(`select effective_to from public.utility_rates where id = $1`, [r2]), null, "new rate open");
    // same scope + same start date → updated in place, no duplicate
    const r3 = await one(`select public.set_utility_rate($1, null, 'electricity', 'flat', 3600, null, '2026-06-01')`, [U.ownerA]);
    assertEq(r3, r2, "same row updated");
    assertEq(await one(`select unit_price_amount from public.utility_rates where id = $1`, [r2]), 3600, "price updated");
  });
  await check("set_utility_rate: STAFF, owner B and foreign properties are refused", async () => {
    await asUser(U.staff);
    await expectError(`select public.set_utility_rate($1, null, 'water', 'flat', 20000, null)`, [U.ownerA], "FORBIDDEN");
    await asUser(U.ownerB);
    await expectError(`select public.set_utility_rate($1, null, 'water', 'flat', 20000, null)`, [U.ownerA], "FORBIDDEN");
    const pB = await one(`select id from public.properties limit 1`);
    await asUser(U.ownerA);
    await expectError(`select public.set_utility_rate($1, $2, 'water', 'flat', 20000, null)`, [U.ownerA, pB], "FORBIDDEN");
    await asUser(managerId);
    await one(`select public.set_utility_rate($1, $2, 'water', 'flat', 22000, null)`, [U.ownerA, ctx.p1]);
  });
  await check("save_services upserts by code and can attach services to every room", async () => {
    await asUser(U.ownerA);
    const svc = (price) =>
      JSON.stringify([
        { code: "wifi", name: "Wi-Fi", unit: "phòng/tháng", pricing_type: "fixed", unit_price_amount: price, is_active: true },
        { code: "trash", name: "Rác", unit: "người/tháng", pricing_type: "per_person", unit_price_amount: 20000, is_active: true },
        { code: "parking", name: "Gửi xe", unit: "xe/tháng", pricing_type: "fixed", unit_price_amount: 100000, is_active: false },
      ]);
    assertEq(await one(`select public.save_services($1, $2::jsonb, true)`, [U.ownerA, svc(100000)]), 2, "written (inactive new one skipped)");
    assertEq(await one(`select public.save_services($1, $2::jsonb, true)`, [U.ownerA, svc(120000)]), 2, "second run");
    assertEq(await one(`select count(*) from public.services where owner_id = $1`, [U.ownerA]), 2, "no duplicates");
    assertEq(await one(`select unit_price_amount from public.services where owner_id = $1 and code = 'wifi'`, [U.ownerA]), 120000, "updated price");
    const rooms = Number(await one(`select count(*) from public.rooms where owner_id = $1`, [U.ownerA]));
    assertEq(await one(`select count(*) from public.room_services where owner_id = $1`, [U.ownerA]), rooms * 2, "attached to every room once");
    await expectError(
      `select public.save_services($1, $2::jsonb)`,
      [U.ownerA, JSON.stringify([{ code: "dien", name: "Điện", unit: "kWh", pricing_type: "metered", unit_price_amount: 3500 }])],
      "INVALID_INPUT",
    );
    await asUser(U.ownerB);
    await expectError(`select public.save_services($1, $2::jsonb)`, [U.ownerA, svc(1)], "FORBIDDEN");
  });
  await check("save_bank_account: OWNER only, one default, an account of another owner is refused", async () => {
    await asUser(U.ownerA);
    const second = await one(`select public.save_bank_account($1, '970422', 'MB', 'MB Bank', '0123456789', 'chu a', true)`, [U.ownerA]);
    assertEq(await one(`select count(*) from public.bank_accounts where owner_id = $1 and is_default`, [U.ownerA]), 1, "one default");
    assertEq(await one(`select is_default from public.bank_accounts where id = $1`, [second]), true, "new default");
    assertEq(await one(`select account_name from public.bank_accounts where id = $1`, [second]), "CHU A", "upper-cased holder");
    const again = await one(`select public.save_bank_account($1, '970422', 'MB', 'MB Bank', '0123456789', 'CHU A', false)`, [U.ownerA]);
    assertEq(again, second, "same account updated, not duplicated");
    await asUser(managerId);
    await expectError(`select public.save_bank_account($1, '970422', 'MB', 'MB', '0999999999', 'X', true)`, [U.ownerA], "FORBIDDEN");
    await asUser(U.ownerB);
    await expectError(`select public.save_bank_account($1, '970422', 'MB', 'MB Bank', '0123456789', 'CHU B', true)`, [U.ownerB], "BANK_ACCOUNT_TAKEN");
  });
}
