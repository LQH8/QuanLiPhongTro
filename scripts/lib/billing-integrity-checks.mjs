/**
 * PGlite checks for 20261218000100_billing_integrity and 20261218000200_bank_account_routing
 * (docs/DEEP_AUDIT.md B-H1, B-M3, B-M4, B-L1, S-M2). Runs after the owner-ops checks with the shared fixtures.
 */
export async function runBillingIntegrityChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asServiceRole, U, ctx } = t;
  const rent = (amount, discount = 0) =>
    JSON.stringify([
      { item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: amount, amount },
      ...(discount ? [{ item_type: "discount", description: "Giảm giá", quantity: 1, unit_price_amount: -discount, amount: -discount }] : []),
    ]);
  const period = await one(`select date_trunc('month', current_date)::date::text`);
  const prevPeriod = await one(`select (date_trunc('month', current_date) - interval '1 month')::date::text`);
  const nextPeriod = await one(`select (date_trunc('month', current_date) + interval '1 month')::date::text`);

  log("Billing integrity (final month, reversal, overpayment, zero invoices, bank routing):");
  await check("a terminated contract is still billed for its final month — and only for months it covered", async () => {
    await asUser(U.ownerA);
    const tn = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Khách trả phòng', '0987000301') returning id`, [U.ownerA]);
    ctx.c5 = await one(`select public.create_rental_contract($1, $2, '{}', current_date - 40, current_date + 300, 1000000, 0, 5)`, [ctx.r3, tn]);
    await db.query(`select public.terminate_rental_contract($1, current_date, 'Khách chuyển đi')`, [ctx.c5]);
    assertEq(await one(`select status from public.rental_contracts where id = $1`, [ctx.c5]), "terminated", "contract status");
    const final = await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c5, period, rent(1000000)]);
    assertEq(final.created, true, "final month invoice created");
    ctx.inv5 = final.invoice_id;
    await expectError(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c5, nextPeriod, rent(1000000)], "CONTRACT_NOT_ACTIVE");
  });

  await check("a 0 đ invoice is settled when issued and never marked overdue", async () => {
    await asUser(U.ownerA);
    const zero = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c5, prevPeriod, rent(500000, 500000)])).invoice_id;
    assertEq(await one(`select total_amount from public.invoices where id = $1`, [zero]), 0, "total");
    await db.query(`select public.issue_invoice($1, (now() at time zone 'Asia/Ho_Chi_Minh')::date)`, [zero]);
    assertEq(await one(`select status from public.invoices where id = $1`, [zero]), "paid", "status after issue");
    await asServiceRole();
    await db.query(`select public.mark_overdue_invoices()`);
    assertEq(await one(`select status from public.invoices where id = $1`, [zero]), "paid", "status after the overdue job");
  });

  const newEvent = async (providerId, amount) => {
    await asServiceRole();
    return one(
      `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload, match_status, error)
       values ($1, 'sepay', $2, '0011001234567', $3, 'CK TIEN PHONG', 'in', now(), '{}', 'unmatched', 'NO_PAYMENT_CODE') returning id`,
      [U.ownerA, providerId, amount],
    );
  };

  await check("reversing a matched bank payment puts the transfer back in the manual queue", async () => {
    const ev = await newEvent("9020", 300000);
    await asUser(U.ownerA);
    await db.query(`select public.issue_invoice($1, current_date + 5)`, [ctx.inv5]);
    const pay = await one(`select (public.match_webhook_event($1, $2)).id`, [ev, ctx.inv5]);
    assertEq(await one(`select match_status from public.payment_webhook_events where id = $1`, [ev]), "partial", "after match");
    await db.query(`select public.reverse_payment($1, 'Ghép nhầm phòng')`, [pay]);
    const row = (await db.query(`select match_status, matched_invoice_id, error from public.payment_webhook_events where id = $1`, [ev])).rows[0];
    assertEq(row.match_status, "manual", "status after reversal");
    assertEq(row.matched_invoice_id, null, "matched invoice cleared");
    assertEq(row.error, "PAYMENT_REVERSED", "reason");
    assertEq(await one(`select paid_amount from public.invoices where id = $1`, [ctx.inv5]), 0, "paid_amount restored");
  });

  await check("the excess of an overpaid transfer can be matched to another invoice, never twice to the same one", async () => {
    const ev = await newEvent("9021", 2000000);
    await asUser(U.ownerA);
    const first = (await db.query(`select * from public.match_webhook_event($1, $2)`, [ev, ctx.inv5])).rows[0];
    assertEq(first.amount, 1000000, "first part capped at the outstanding amount");
    assertEq(await one(`select match_status from public.payment_webhook_events where id = $1`, [ev]), "overpaid", "flagged overpaid");
    const other = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c1, nextPeriod, rent(600000)])).invoice_id;
    await db.query(`select public.issue_invoice($1, current_date + 5)`, [other]);
    const second = (await db.query(`select * from public.match_webhook_event($1, $2, 'Phần dư tháng trước')`, [ev, other])).rows[0];
    assertEq(second.amount, 600000, "excess applied to the second invoice");
    assertEq(await one(`select sum(amount) from public.payments where webhook_event_id = $1 and status = 'confirmed'`, [ev]), 1600000, "applied in total");
    await expectError(`select public.match_webhook_event($1, $2)`, [ev, ctx.inv5], "INVOICE_NOT_PAYABLE");
    // the last 400.000 đ (refunded in cash) is closed without moving money
    await db.query(`select public.dismiss_webhook_event($1, 'Đã trả lại tiền mặt cho khách')`, [ev]);
    assertEq(await one(`select match_status from public.payment_webhook_events where id = $1`, [ev]), "ignored", "excess dismissed");
    assertEq(await one(`select count(*) from public.payments where webhook_event_id = $1 and status = 'confirmed'`, [ev]), 2, "payments kept");
  });

  await check("a fully applied transfer is still refused (match and dismiss)", async () => {
    const ev = await newEvent("9022", 100000);
    await asUser(U.ownerA);
    const later = await one(`select (date_trunc('month', current_date) + interval '3 month')::date::text`);
    const inv = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c1, later, rent(100000)])).invoice_id;
    await db.query(`select public.issue_invoice($1, current_date + 5)`, [inv]);
    await db.query(`select public.match_webhook_event($1, $2)`, [ev, inv]);
    await expectError(`select public.match_webhook_event($1, $2)`, [ev, ctx.inv2], "EVENT_ALREADY_MATCHED");
    await expectError(`select public.dismiss_webhook_event($1, 'Bỏ qua')`, [ev], "EVENT_ALREADY_MATCHED");
  });

  await check("another owner cannot register an existing account number under a different bank", async () => {
    await asUser(U.ownerB);
    await expectError(
      `select public.save_bank_account($1, '970422', 'MB', 'MB Bank', '0011001234567', 'CHU B', true)`,
      [U.ownerB],
      "BANK_ACCOUNT_TAKEN",
    );
    await asUser(U.ownerA);
    const existing = await one(`select id from public.bank_accounts where owner_id = $1 and account_number = '0011001234567'`, [U.ownerA]);
    assertEq(
      await one(`select public.save_bank_account($1, '970436', 'VCB', 'Vietcombank', '0011001234567', 'CHU A', true)`, [U.ownerA]),
      existing,
      "owner A re-saves its own account",
    );
  });
}
