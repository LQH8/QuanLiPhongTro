/**
 * PGlite checks for 20261227000100_handover_deposit_settlement: handover reports (photos + signatures, locked once
 * signed) and the deposit settlement (deposit pays open invoices through apply_payment_core, then damages; the rest
 * is the refund). Shared fixtures: owner A (property p1 / building b1), owner B, STAFF (p1), renter on contract c1.
 */
export async function runHandoverChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, U, ctx } = t;
  const s = {};
  const uuid = () => crypto.randomUUID();
  const period = (offsetMonths) =>
    one(`select (date_trunc('month', current_date) + make_interval(months => $1))::date::text`, [offsetMonths]);
  const rent = (amount) => JSON.stringify([{ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: amount, amount }]);
  const invoice = async (contract, offsetMonths, amount, dueIn) => {
    const id = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [contract, await period(offsetMonths), rent(amount)])).invoice_id;
    await db.query(`select public.issue_invoice($1, current_date + $2::int)`, [id, dueIn]);
    return id;
  };
  const contract = async (code, phone, deposit) => {
    const room = await one(
      `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, $4, 3000000) returning id`,
      [U.ownerA, ctx.p1, ctx.b1, code],
    );
    const tenant = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Khách ' || $2, $3) returning id`, [U.ownerA, code, phone]);
    const id = await one(
      `select public.create_rental_contract($1, $2, '{}', current_date - 60, current_date + 300, 3000000, $3, 5)`,
      [room, tenant, deposit],
    );
    return { room, tenant, id };
  };
  const sign = (owner, report) => [`${owner}/${report}/${uuid()}.png`, `${owner}/${report}/${uuid()}.png`];

  log("Handover reports + deposit settlement:");

  await asUser(U.ownerA);
  s.x = await contract("HO1", "0987000501", 3000000);
  s.asset = await one(
    `insert into public.room_assets (owner_id, room_id, name, category, quantity, condition, compensation_amount)
     values ($1, $2, 'Máy lạnh', 'cooling', 1, 'good', 500000) returning id`,
    [U.ownerA, s.x.room],
  );

  await check("move-in report: draft with photos, signed → locked; files only into a draft of your own", async () => {
    await asUser(U.ownerA);
    const item = (extra = {}) =>
      JSON.stringify([{ asset_id: s.asset, name: "Máy lạnh", quantity: 1, condition: "good", unit_compensation_amount: 500000, ...extra }]);
    s.rIn = await one(`select public.save_handover_report($1, 'move_in', $2::jsonb, 'Phòng sạch')`, [s.x.id, item()]);
    await expectError(`select public.save_handover_report($1, 'move_in', $2::jsonb)`, [s.x.id, item({ photo_paths: ["x/y.jpg"] })], "INVALID_INPUT");
    await expectError(`select public.save_handover_report($1, 'move_out', $2::jsonb)`, [s.x.id, item()], "CONTRACT_NOT_TERMINATED");

    const photo = `${U.ownerA}/${s.rIn}/${uuid()}.jpg`;
    await db.query(`insert into storage.objects (bucket_id, name) values ('handover-files', $1)`, [photo]);
    await asUser(U.staff);
    await expectError(`insert into storage.objects (bucket_id, name) values ('handover-files', $1)`, [`${U.ownerA}/${s.rIn}/${uuid()}.jpg`], "row-level security");
    await asUser(U.ownerB);
    await expectError(`insert into storage.objects (bucket_id, name) values ('handover-files', $1)`, [`${U.ownerA}/${s.rIn}/${uuid()}.jpg`], "row-level security");

    await asUser(U.ownerA);
    assertEq(await one(`select public.save_handover_report($1, 'move_in', $2::jsonb)`, [s.x.id, item({ photo_paths: [photo] })]), s.rIn, "same draft");
    assertEq(await one(`select count(*) from public.handover_items where report_id = $1`, [s.rIn]), 1, "items replaced, not appended");
    const [tenantSig, ownerSig] = sign(U.ownerA, s.rIn);
    await expectError(`select public.complete_handover_report($1, 'A', $2, $3)`, [s.rIn, tenantSig, ownerSig], "INVALID_INPUT");
    await expectError(`select public.complete_handover_report($1, 'Khách HO1', $2, $2)`, [s.rIn, tenantSig], "INVALID_INPUT");
    await db.query(`select public.complete_handover_report($1, 'Khách HO1', $2, $3)`, [s.rIn, tenantSig, ownerSig]);
    assertEq(await one(`select status from public.handover_reports where id = $1`, [s.rIn]), "completed", "locked");
    await expectError(`select public.save_handover_report($1, 'move_in', $2::jsonb)`, [s.x.id, item()], "HANDOVER_LOCKED");
    await expectError(`select public.complete_handover_report($1, 'Khách HO1', $2, $3)`, [s.rIn, ...sign(U.ownerA, s.rIn)], "HANDOVER_LOCKED");
    await expectError(`insert into storage.objects (bucket_id, name) values ('handover-files', $1)`, [`${U.ownerA}/${s.rIn}/${uuid()}.jpg`], "row-level security");
  });

  await check("settlement: deposit pays the open invoice, then damages; idempotent; offsets cannot be reversed", async () => {
    await asUser(U.ownerA);
    s.inv = await invoice(s.x.id, 0, 1000000, 5);
    await db.query(`select public.terminate_rental_contract($1, current_date, 'Chuyển đi')`, [s.x.id]);
    await expectError(`select public.settle_deposit($1, 'cash')`, [s.x.id], "HANDOVER_REQUIRED");

    const out = JSON.stringify([
      { asset_id: s.asset, name: "Máy lạnh", quantity: 1, condition: "broken", unit_compensation_amount: 500000, damaged_quantity: 1, charge_amount: 500000 },
    ]);
    s.rOut = await one(`select public.save_handover_report($1, 'move_out', $2::jsonb)`, [s.x.id, out]);
    await db.query(`select public.complete_handover_report($1, 'Khách HO1', $2, $3)`, [s.rOut, ...sign(U.ownerA, s.rOut)]);
    assertEq(await one(`select condition from public.room_assets where id = $1`, [s.asset]), "broken", "room equipment follows the move-out report");

    // a draft invoice (e.g. the final month not yet issued) blocks the settlement and moves no money
    const draft = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [s.x.id, await period(-1), rent(200000)])).invoice_id;
    await expectError(`select public.settle_deposit($1, 'cash')`, [s.x.id], "DRAFT_INVOICE_PENDING");
    await db.query(`select public.void_invoice($1, 'Lập nhầm')`, [draft]);
    // a refund is due, so a refund method is required — the whole call rolls back
    await expectError(`select public.settle_deposit($1)`, [s.x.id], "INVALID_INPUT");
    assertEq(await one(`select count(*) from public.payments where invoice_id = $1`, [s.inv]), 0, "nothing applied by the failed calls");

    const st = await one(`select to_jsonb(public.settle_deposit($1, 'cash', 'Hoàn tiền mặt'))`, [s.x.id]);
    assertEq(
      [st.debt_offset_amount, st.damage_amount, st.damage_covered_amount, st.refund_amount, st.damage_unpaid_amount, st.refund_method].join("/"),
      "1000000/500000/500000/1500000/0/cash",
      "deposit 3.000.000 − debt 1.000.000 − damage 500.000 = refund 1.500.000",
    );
    assertEq(await one(`select status from public.invoices where id = $1`, [s.inv]), "paid", "invoice closed by the deposit");
    const again = await one(`select (public.settle_deposit($1, 'cash')).id`, [s.x.id]);
    assertEq(again, st.id, "second call returns the same settlement");
    assertEq(await one(`select count(*) from public.payments where method = 'deposit' and invoice_id = $1`, [s.inv]), 1, "deposit applied once");
    const pay = await one(`select id from public.payments where method = 'deposit' and invoice_id = $1`, [s.inv]);
    await expectError(`select public.reverse_payment($1, 'nhầm')`, [pay], "DEPOSIT_OFFSET_LOCKED");
    await expectError(`select public.apply_payment($1, 1000, 'deposit')`, [s.inv], "INVALID_INPUT");
    await asSuperuser();
    assertEq(await one(`select count(*) from public.audit_logs where entity_id = $1`, [st.id]), 1, "settlement audited");
  });

  await check("settlement: a short deposit pays the oldest due invoice first; damages beyond the deposit stay owed", async () => {
    await asUser(U.ownerA);
    const y = await contract("HO2", "0987000502", 500000);
    const first = await invoice(y.id, -1, 400000, 1);
    const second = await invoice(y.id, 0, 300000, 3);
    await db.query(`select public.terminate_rental_contract($1, current_date, 'Hết hạn')`, [y.id]);
    const rep = await one(`select public.save_handover_report($1, 'move_out', '[]'::jsonb)`, [y.id]);
    await db.query(`select public.complete_handover_report($1, 'Khách HO2', $2, $3)`, [rep, ...sign(U.ownerA, rep)]);
    const st = await one(`select to_jsonb(public.settle_deposit($1))`, [y.id]);
    assertEq([st.debt_offset_amount, st.refund_amount, st.refund_method].join("/"), "500000/0/", "all of it went to debt, no refund");
    assertEq(await one(`select status from public.invoices where id = $1`, [first]), "paid", "oldest due paid first");
    assertEq(await one(`select total_amount - paid_amount from public.invoices where id = $1`, [second]), 200000, "the rest stays on the invoice");

    const z = await contract("HO3", "0987000503", 1000000);
    await db.query(`select public.terminate_rental_contract($1, current_date, 'Chuyển đi')`, [z.id]);
    const big = JSON.stringify([{ name: "Tủ lạnh", quantity: 1, condition: "broken", damaged_quantity: 1, charge_amount: 1500000 }]);
    const rz = await one(`select public.save_handover_report($1, 'move_out', $2::jsonb)`, [z.id, big]);
    await db.query(`select public.complete_handover_report($1, 'Khách HO3', $2, $3)`, [rz, ...sign(U.ownerA, rz)]);
    const sz = await one(`select to_jsonb(public.settle_deposit($1))`, [z.id]);
    assertEq([sz.damage_covered_amount, sz.damage_unpaid_amount, sz.refund_amount].join("/"), "1000000/500000/0", "damage beyond the deposit is still owed");
  });

  await check("settlement: the deposit key space is reserved; a payment under a colliding key never counts as an offset", async () => {
    await asUser(U.ownerA);
    const w = await contract("HO4", "0987000504", 2000000);
    const x = await invoice(w.id, -1, 1000000, 1);
    const y = await invoice(w.id, 0, 300000, 5);
    const key = `deposit:${w.id}:${x}`;
    // a manual payment may not borrow the settlement's idempotency keys
    await expectError(`select public.apply_payment($1, 1, 'cash', now(), null, $2)`, [y, key], "INVALID_INPUT");
    // even if such a row exists (written by a trusted path), the settlement refuses to count it as paying X
    await asSuperuser();
    await db.query(`select private.apply_payment_core($1, 1, 'cash', now(), null, $2, null, null)`, [y, key]);
    await asUser(U.ownerA);
    await db.query(`select public.terminate_rental_contract($1, current_date, 'Chuyển đi')`, [w.id]);
    const rw = await one(`select public.save_handover_report($1, 'move_out', '[]'::jsonb)`, [w.id]);
    await db.query(`select public.complete_handover_report($1, 'Khách HO4', $2, $3)`, [rw, ...sign(U.ownerA, rw)]);
    await expectError(`select public.settle_deposit($1, 'cash')`, [w.id], "INVALID_STATE");
    assertEq(await one(`select count(*) from public.deposit_settlements where contract_id = $1`, [w.id]), 0, "nothing settled");
    assertEq(await one(`select total_amount - paid_amount from public.invoices where id = $1`, [x]), 1000000, "X untouched");
  });

  await check("access: renters read only their own reports and files; no direct writes; others are refused", async () => {
    await asUser(U.ownerA);
    s.rMine = await one(`select public.save_handover_report($1, 'move_in', '[]'::jsonb)`, [ctx.c1]);
    const mine = `${U.ownerA}/${s.rMine}/${uuid()}.jpg`;
    const other = `${U.ownerA}/${s.rOut}/${uuid()}.jpg`;
    await db.query(`insert into storage.objects (bucket_id, name) values ('handover-files', $1)`, [mine]);
    await asSuperuser();
    await db.query(`insert into storage.objects (bucket_id, name) values ('handover-files', $1)`, [other]);

    await asUser(U.tenant);
    assertEq(await one(`select count(*) from public.handover_reports`), 1, "only the report of their own contract");
    assertEq(await one(`select count(*) from public.deposit_settlements`), 0, "no one else's settlement");
    assertEq(await one(`select count(*) from storage.objects where bucket_id = 'handover-files' and name = $1`, [mine]), 1, "own file readable");
    assertEq(await one(`select count(*) from storage.objects where bucket_id = 'handover-files' and name = $1`, [other]), 0, "other contract's file hidden");
    await expectError(`select public.save_handover_report($1, 'move_in', '[]'::jsonb)`, [ctx.c1], "FORBIDDEN");
    await expectError(`insert into storage.objects (bucket_id, name) values ('handover-files', $1)`, [`${U.ownerA}/${s.rMine}/${uuid()}.jpg`], "row-level security");

    await asUser(U.ownerB);
    assertEq(await one(`select count(*) from public.handover_reports`), 0, "owner B sees nothing");
    await expectError(`select public.settle_deposit($1, 'cash')`, [s.x.id], "FORBIDDEN");
    await asUser(U.staff);
    await expectError(`select public.save_handover_report($1, 'move_in', '[]'::jsonb)`, [ctx.c1], "FORBIDDEN");

    await asUser(U.ownerA);
    await expectError(
      `insert into public.handover_reports (owner_id, contract_id, room_id, kind) values ($1, $2, $3, 'move_out')`,
      [U.ownerA, ctx.c1, ctx.r1],
      "permission denied",
    );
    await expectError(`update public.deposit_settlements set refund_amount = 0`, [], "permission denied");
    await expectError(`delete from public.handover_items`, [], "permission denied");
  });
}
