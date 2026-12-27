/**
 * PGlite checks for C2 of the contract-legal batch (20261228000200): termination types + grounds + notice period
 * (Luật Nhà ở 2023 Đ.171–172) and renewal annexes the renter accepts (Đ.170) with the new rent from a given day.
 * Shared fixtures: owner A (property p1 / building b1), owner B, STAFF (p1), renter U.tenant = tenant t1.
 */
export async function runContractAmendmentChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, U, ctx } = t;
  const s = {};
  const period = (offsetMonths) =>
    one(`select (date_trunc('month', current_date) + make_interval(months => $1))::date::text`, [offsetMonths]);
  const rent = (amount) => JSON.stringify([{ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: amount, amount }]);
  const invoice = async (contract, offsetMonths, dueIn = -31) => {
    const id = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [contract, await period(offsetMonths), rent(3000000)])).invoice_id;
    await db.query(`select public.issue_invoice($1, current_date + 5)`, [id]);
    await asSuperuser();
    await db.query(`update public.invoices set due_date = current_date + $2::int where id = $1`, [id, dueIn]);
    await asUser(U.ownerA);
    return id;
  };
  const contract = async (code, phone, tenantId) => {
    const room = await one(
      `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount, area_m2) values ($1, $2, $3, $4, 3000000, 20) returning id`,
      [U.ownerA, ctx.p1, ctx.b1, code],
    );
    const tenant =
      tenantId ?? (await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Khách ' || $2, $3) returning id`, [U.ownerA, code, phone]));
    const id = await one(`select public.create_rental_contract($1, $2, '{}', current_date - 120, current_date + 240, 3000000, 0, 5)`, [room, tenant]);
    return { room, tenant, id };
  };
  const term = (id, on, type, ground = null, notice = null) =>
    `select public.terminate_rental_contract('${id}', ${on}, 'Chấm dứt', '[]'::jsonb, ${type ? `'${type}'` : "null"}, ${ground ? `'${ground}'` : "null"}, ${notice ?? "null"})`;

  log("Contract termination + renewal annexes:");

  await check("termination: type and ground are validated and stored; 'expired' only on or after the end date", async () => {
    await asUser(U.ownerA);
    const a = await contract("TM1", "0987000701");
    await expectError(term(a.id, "current_date", "whatever"), [], "INVALID_INPUT");
    await expectError(term(a.id, "current_date", "expired"), [], "CONTRACT_NOT_ENDED");
    await expectError(term(a.id, "current_date", "mutual", "sublet"), [], "INVALID_GROUND");
    await db.query(term(a.id, "current_date", "mutual"));
    const row = await one(`select row_to_json(x) from (select termination_type, termination_ground, status from public.rental_contracts where id = $1) x`, [a.id]);
    assertEq(row.termination_type, "mutual", "type stored");
    assertEq(row.status, "terminated", "terminated");
    // the old 3-argument call keeps working (recorded as mutual agreement)
    const b = await contract("TM2", "0987000702");
    await db.query(`select public.terminate_rental_contract($1, current_date, 'Chuyển đi')`, [b.id]);
    assertEq(await one(`select termination_type from public.rental_contracts where id = $1`, [b.id]), "mutual", "legacy call = mutual");
  });

  await check("unilateral termination needs a legal ground and the notice period (notice_days, default 30)", async () => {
    await asUser(U.ownerA);
    const c = await contract("TM3", "0987000703");
    await expectError(term(c.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date", "owner_unilateral", "wrong_use"), [], "NOTICE_REQUIRED");
    await expectError(term(c.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date", "owner_unilateral", null, "(now() at time zone 'Asia/Ho_Chi_Minh')::date - 30"), [], "INVALID_GROUND");
    await expectError(term(c.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date", "owner_unilateral", "no_repair", "(now() at time zone 'Asia/Ho_Chi_Minh')::date - 30"), [], "INVALID_GROUND");
    await expectError(term(c.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date", "owner_unilateral", "wrong_use", "(now() at time zone 'Asia/Ho_Chi_Minh')::date + 1"), [], "INVALID_INPUT");
    await expectError(term(c.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date - 1", "owner_unilateral", "wrong_use", "(now() at time zone 'Asia/Ho_Chi_Minh')::date - 30"), [], "NOTICE_TOO_SHORT");
    await db.query(term(c.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date", "owner_unilateral", "wrong_use", "(now() at time zone 'Asia/Ho_Chi_Minh')::date - 30"));
    assertEq(
      await one(`select termination_notice_on = (now() at time zone 'Asia/Ho_Chi_Minh')::date - 30 from public.rental_contracts where id = $1`, [c.id]),
      true,
      "notice day stored",
    );
    const d = await contract("TM4", "0987000704");
    await expectError(term(d.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date", "tenant_unilateral", "disorder", "(now() at time zone 'Asia/Ho_Chi_Minh')::date - 30"), [], "INVALID_GROUND");
    await db.query(term(d.id, "(now() at time zone 'Asia/Ho_Chi_Minh')::date", "tenant_unilateral", "no_repair", "(now() at time zone 'Asia/Ho_Chi_Minh')::date - 30"));
  });

  await check("rent arrears ground needs 3 unpaid months before the notice", async () => {
    await asUser(U.ownerA);
    const e = await contract("TM5", "0987000705");
    await invoice(e.id, -3);
    await invoice(e.id, -2);
    await expectError(term(e.id, "current_date", "owner_unilateral", "rent_arrears", "current_date - 30"), [], "ARREARS_NOT_MET");
    const last = await invoice(e.id, -1, 5);
    // issued but not due yet at the notice day → not arrears
    await expectError(term(e.id, "current_date", "owner_unilateral", "rent_arrears", "current_date - 30"), [], "ARREARS_NOT_MET");
    await asSuperuser();
    await db.query(`update public.invoices set due_date = current_date - 31 where id = $1`, [last]);
    await asUser(U.ownerA);
    await db.query(term(e.id, "current_date", "owner_unilateral", "rent_arrears", "current_date - 30"));
    assertEq(await one(`select termination_ground from public.rental_contracts where id = $1`, [e.id]), "rent_arrears", "ground stored");
    s.e = e;
  });

  await check("renewal annex: owner proposes, renter accepts in the portal; new rent only from rent_from", async () => {
    await asUser(U.ownerA);
    const f = await contract("AM1", "0987000706");
    s.f = f;
    const end = await one(`select end_date::text from public.rental_contracts where id = $1`, [f.id]);
    await expectError(`select public.propose_contract_amendment($1, $2::date, null, null, null)`, [f.id, end], "RENEWAL_END_DATE_INVALID");
    await expectError(`select public.propose_contract_amendment($1, $2::date + 365, 3300000, current_date - 1, null)`, [f.id, end], "RENT_FROM_INVALID");
    s.a1 = await one(`select public.propose_contract_amendment($1, $2::date + 365, 3300000, null, 'Gia hạn 1 năm')`, [f.id, end]);
    assertEq(
      await one(`select rent_from = $2::date + 1 from public.contract_amendments where id = $1`, [s.a1, end]),
      true,
      "new rent defaults to the day after the old end",
    );
    await expectError(`select public.propose_contract_amendment($1, $2::date + 30, null, null, null)`, [f.id, end], "AMENDMENT_PENDING");
    assertEq(await one(`select end_date::text from public.rental_contracts where id = $1`, [f.id]), end, "nothing changes before acceptance");

    await asUser(U.ownerB);
    await expectError(`select public.confirm_paper_amendment($1)`, [s.a1], "FORBIDDEN");
    assertEq(await one(`select count(*) from public.contract_amendments where id = $1`, [s.a1]), 0, "other owner sees nothing");
    await asUser(U.staff);
    await expectError(`select public.propose_contract_amendment($1, current_date + 999, null, null, null)`, [f.id], "FORBIDDEN");
    await asUser(U.tenant);
    await expectError(`select public.respond_contract_amendment($1, true)`, [s.a1], "FORBIDDEN");
  });

  await check("the primary renter accepts / declines their own annex; paper confirmation by the owner", async () => {
    // U.tenant is the primary renter of a fresh contract
    await asUser(U.ownerA);
    const g = await contract("AM2", "0", ctx.t1);
    const end = await one(`select end_date::text from public.rental_contracts where id = $1`, [g.id]);
    const a = await one(`select public.propose_contract_amendment($1, $2::date + 180, 3300000, $2::date + 1, null)`, [g.id, end]);
    await asUser(U.tenant);
    assertEq(await one(`select count(*) from public.contract_amendments where id = $1`, [a]), 1, "renter reads own annex");
    await db.query(`select public.respond_contract_amendment($1, true)`, [a]);
    await expectError(`select public.respond_contract_amendment($1, true)`, [a], "INVALID_STATE");
    await asUser(U.ownerA);
    const row = await one(
      `select row_to_json(x) from (select end_date = $2::date + 180 as extended, rent_amount, next_rent_amount, next_rent_from = $2::date + 1 as from_ok from public.rental_contracts where id = $1) x`,
      [g.id, end],
    );
    assertEq(row.extended, true, "end date moved");
    assertEq(Number(row.rent_amount), 3000000, "current rent unchanged until rent_from");
    assertEq(Number(row.next_rent_amount), 3300000, "new rent scheduled");
    assertEq(row.from_ok, true, "from the agreed day");
    assertEq(await one(`select accepted_method from public.contract_amendments where id = $1`, [a]), "portal", "accepted in the portal");

    const b = await one(`select public.propose_contract_amendment($1, $2::date + 400, null, null, null)`, [g.id, end]);
    await asUser(U.tenant);
    await db.query(`select public.respond_contract_amendment($1, false)`, [b]);
    await asUser(U.ownerA);
    assertEq(await one(`select status from public.contract_amendments where id = $1`, [b]), "declined", "declined");

    // owner records a signed paper annex; cancel only while proposed
    const pending = s.a1; // still proposed on contract AM1
    await db.query(`select public.confirm_paper_amendment($1)`, [pending]);
    assertEq(await one(`select accepted_method from public.contract_amendments where id = $1`, [pending]), "paper", "paper annex");
    await expectError(`select public.cancel_contract_amendment($1)`, [pending], "INVALID_STATE");
    await expectError(`update public.contract_amendments set status = 'cancelled' where id = $1`, [pending], "permission denied");
  });

  await check("a move-out day in the future is refused: the room is not freed early", async () => {
    await asUser(U.ownerA);
    const k = await contract("TM6", "0987000711");
    await expectError(term(k.id, "current_date + 10", "mutual"), [], "TERMINATION_IN_FUTURE");
    assertEq(await one(`select status from public.rental_contracts where id = $1`, [k.id]), "active", "still active");
    assertEq(await one(`select status from public.rooms where id = $1`, [k.room]), "occupied", "room not freed");
  });

  await check("rent changes: compared with the rent in force, one scheduled change at a time, every step kept", async () => {
    await asUser(U.ownerA);
    const h = await contract("AM3", "0987000712");
    const end = await one(`select end_date::text from public.rental_contracts where id = $1`, [h.id]);
    const propose = (days, amount, from) =>
      one(`select public.propose_contract_amendment($1, $2::date + ${days}, ${amount}, ${from}, null)`, [h.id, end]);
    await db.query(`select public.confirm_paper_amendment($1)`, [await propose(30, 3300000, "current_date + 5")]);
    // a change already agreed for later blocks a second one when it is proposed, not when the renter accepts
    await expectError(`select public.propose_contract_amendment($1, $2::date + 60, 3600000, current_date + 20, null)`, [h.id, end], "RENT_CHANGE_SCHEDULED");
    // ten days ago the 3.3M rent came into force
    await asSuperuser();
    await db.query(`update public.rental_contracts set next_rent_from = current_date - 10 where id = $1`, [h.id]);
    await asUser(U.ownerA);
    const same = await propose(60, 3300000, "current_date + 5");
    assertEq(await one(`select new_rent_amount from public.contract_amendments where id = $1`, [same]), null, "same as the rent in force = no change");
    assertEq(Number(await one(`select old_rent_amount from public.contract_amendments where id = $1`, [same])), 3300000, "old rent = the rent in force");
    await db.query(`select public.cancel_contract_amendment($1)`, [same]);
    await db.query(`select public.confirm_paper_amendment($1)`, [await propose(60, 3600000, "current_date + 5")]);
    const row = await one(
      `select row_to_json(x) from (select rent_amount, next_rent_amount, prev_rents, (current_date - 10)::text as until from public.rental_contracts where id = $1) x`,
      [h.id],
    );
    assertEq(Number(row.rent_amount), 3300000, "rent in force folded");
    assertEq(Number(row.next_rent_amount), 3600000, "next rent scheduled");
    assertEq(JSON.stringify(row.prev_rents), JSON.stringify([{ until: row.until, amount: 3000000 }]), "first rent and its last day kept");
  });

  await check("the renter cannot accept in the portal after the new rent's start day (no backdated rent)", async () => {
    await asSuperuser();
    await db.query(`update public.rental_contracts set status = 'terminated' where primary_tenant_id = $1 and status = 'active' and room_id in (select id from public.rooms where code = 'AM2')`, [ctx.t1]);
    await asUser(U.ownerA);
    const m = await contract("AM4", "0", ctx.t1);
    const a = await one(`select public.propose_contract_amendment($1, (select end_date + 30 from public.rental_contracts where id = $1), 3300000, current_date + 1, null)`, [m.id]);
    await asSuperuser();
    await db.query(`update public.contract_amendments set rent_from = current_date - 3 where id = $1`, [a]);
    await asUser(U.tenant);
    await expectError(`select public.respond_contract_amendment($1, true)`, [a], "AMENDMENT_RENT_DATE_PASSED");
    await db.query(`select public.respond_contract_amendment($1, false)`, [a]);
  });

  await check("the old one-sided renewal function is gone (a renewal always needs the renter)", async () => {
    await asSuperuser();
    assertEq(Number(await one(`select count(*) from pg_proc where proname = 'renew_rental_contract'`)), 0, "dropped");
  });
}
