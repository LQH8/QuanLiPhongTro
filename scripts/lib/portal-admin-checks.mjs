/**
 * DB checks for the renter-portal + platform-admin features (migrations 20261216000500 … 20261216000900):
 * contract requests, maintenance ratings, owner account lock, plan editing audit, cron runs, monitoring, realtime.
 * Called from scripts/validate-migrations.mjs with its fixtures (owner A with contracts c1/c2, renter linked to c1, staff,
 * manager, owner B) and helpers. Every check runs as the real API role with JWT claims, like PostgREST.
 */
export async function runPortalAdminChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId } = t;
  const admin = "a1000000-0000-4000-8000-0000000000ad";
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ($1, 'admin@test.vn', '{"full_name":"Quản trị"}', now())`,
    [admin],
  );
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'SUPER_ADMIN')`, [admin]);
  const future = (days) => one(`select (private.today_vn() + $1::int)::text`, [days]);

  log("Contract requests (renewal / move-out):");
  await asUser(U.tenant);
  await check("renter files a renewal request on own contract; owner is notified", async () => {
    const end = await one(`select end_date::text from public.rental_contracts where id = $1`, [ctx.c1]);
    ctx.req1 = await one(`select public.create_contract_request($1, 'renewal', ($2::date + 180), 'Muốn ở thêm 6 tháng')`, [ctx.c1, end]);
    assertEq(await one(`select count(*) from public.contract_requests`), 1, "own requests");
    await asSuperuser();
    assertEq(
      await one(`select count(*) from public.notifications where recipient_user_id = $1 and type = 'contract_request'`, [U.ownerA]),
      1,
      "owner notification",
    );
    const row = await db.query(`select owner_id, tenant_id, requested_by, status from public.contract_requests where id = $1`, [ctx.req1]);
    assertEq(row.rows[0].owner_id, U.ownerA, "owner derived from contract");
    assertEq(row.rows[0].tenant_id, ctx.t1, "tenant derived from login");
    assertEq(row.rows[0].requested_by, U.tenant, "requested_by");
    assertEq(row.rows[0].status, "pending", "status");
    await asUser(U.tenant);
  });
  await check("second pending request of the same kind is rejected", async () => {
    const end = await one(`select end_date::text from public.rental_contracts where id = $1`, [ctx.c1]);
    await expectError(`select public.create_contract_request($1, 'renewal', ($2::date + 90))`, [ctx.c1, end], "CONTRACT_REQUEST_PENDING");
  });
  await check("renter cannot file a request on someone else's contract (no existence oracle)", async () => {
    await expectError(`select public.create_contract_request($1, 'move_out', $2::date)`, [ctx.c2, await future(10)], "CONTRACT_NOT_FOUND");
    await expectError(
      `select public.create_contract_request(gen_random_uuid(), 'move_out', $1::date)`,
      [await future(10)],
      "CONTRACT_NOT_FOUND",
    );
  });
  await check("dates are validated (move-out in the past, renewal before the current end)", async () => {
    await expectError(`select public.create_contract_request($1, 'move_out', private.today_vn() - 1)`, [ctx.c1], "INVALID_DATE");
    await expectError(`select public.create_contract_request($1, 'sublet', $2::date)`, [ctx.c1, await future(5)], "INVALID_INPUT");
  });
  await check("renter cannot write contract_requests directly", async () => {
    await expectError(
      `insert into public.contract_requests (owner_id, contract_id, tenant_id, type, desired_date) values ($1, $2, $3, 'move_out', current_date + 5)`,
      [U.ownerA, ctx.c1, ctx.t1],
      "permission denied",
    );
    await expectError(`update public.contract_requests set status = 'accepted' where id = $1`, [ctx.req1], "permission denied");
  });
  await check("visibility: owner A sees it, owner B and STAFF do not", async () => {
    await asUser(U.ownerA);
    assertEq(await one(`select count(*) from public.contract_requests`), 1, "owner A");
    await asUser(U.ownerB);
    assertEq(await one(`select count(*) from public.contract_requests`), 0, "owner B");
    await asUser(U.staff);
    assertEq(await one(`select count(*) from public.contract_requests`), 0, "staff");
  });
  await check("only OWNER/MANAGER of that owner can answer; renter is notified", async () => {
    await asUser(U.ownerB);
    await expectError(`select public.respond_contract_request($1, 'accepted')`, [ctx.req1], "CONTRACT_REQUEST_NOT_FOUND");
    await asUser(U.tenant);
    await expectError(`select public.respond_contract_request($1, 'accepted')`, [ctx.req1], "CONTRACT_REQUEST_NOT_FOUND");
    await asUser(U.ownerA);
    await db.query(`select public.respond_contract_request($1, 'accepted', 'Đồng ý gia hạn')`, [ctx.req1]);
    assertEq(await one(`select status from public.contract_requests where id = $1`, [ctx.req1]), "accepted", "status");
    await expectError(`select public.respond_contract_request($1, 'declined')`, [ctx.req1], "INVALID_STATE");
    await asUser(U.tenant);
    assertEq(await one(`select count(*) from public.notifications where type = 'contract_request_answered'`), 1, "renter notified");
  });

  log("Maintenance ratings:");
  await asUser(U.tenant);
  await check("an unfinished repair cannot be rated", async () => {
    await expectError(`select public.rate_maintenance_request($1, 5, 'Tốt')`, [ctx.m1], "MAINTENANCE_NOT_COMPLETED");
  });
  await check("renter rates own finished repair once (1–5)", async () => {
    await asUser(U.ownerA);
    await db.query(`update public.maintenance_requests set status = 'resolved', resolved_at = now() where id = $1`, [ctx.m1]);
    await asUser(U.tenant);
    await expectError(`select public.rate_maintenance_request($1, 6)`, [ctx.m1], "INVALID_INPUT");
    await expectError(`select public.rate_maintenance_request($1, 0)`, [ctx.m1], "INVALID_INPUT");
    await db.query(`select public.rate_maintenance_request($1, 4, '  Sửa nhanh, sạch sẽ  ')`, [ctx.m1]);
    const r = (await db.query(`select rating, rating_comment, rated_by from public.maintenance_requests where id = $1`, [ctx.m1])).rows[0];
    assertEq(r.rating, 4, "rating");
    assertEq(r.rating_comment, "Sửa nhanh, sạch sẽ", "comment trimmed");
    assertEq(r.rated_by, U.tenant, "rated_by");
    await expectError(`select public.rate_maintenance_request($1, 5)`, [ctx.m1], "MAINTENANCE_ALREADY_RATED");
  });
  await check("renter cannot rate another renter's / an owner-side repair", async () => {
    await asUser(U.ownerA);
    ctx.m2 = await one(`select public.create_maintenance_request($1, 'Khóa cửa hỏng', 'Khóa kẹt', 'furniture')`, [ctx.r2]);
    await db.query(`update public.maintenance_requests set status = 'closed', resolved_at = now() where id = $1`, [ctx.m2]);
    await asUser(U.tenant);
    await expectError(`select public.rate_maintenance_request($1, 1)`, [ctx.m2], "MAINTENANCE_NOT_FOUND");
    await asUser(U.staff);
    await expectError(`select public.rate_maintenance_request($1, 1)`, [ctx.m2], "MAINTENANCE_NOT_FOUND");
    await asUser(U.ownerA);
    await expectError(`select public.rate_maintenance_request($1, 1)`, [ctx.m2], "MAINTENANCE_NOT_FOUND");
  });
  await check("owner-side users cannot write or erase a rating directly", async () => {
    await asUser(U.ownerA);
    await expectError(`update public.maintenance_requests set rating = 5, rated_at = now() where id = $1`, [ctx.m2], "FORBIDDEN");
    await expectError(`update public.maintenance_requests set rating = null, rated_at = null where id = $1`, [ctx.m1], "FORBIDDEN");
    // ordinary edits still work
    await db.query(`update public.maintenance_requests set cost_amount = 120000 where id = $1`, [ctx.m1]);
    assertEq(await one(`select rating from public.maintenance_requests where id = $1`, [ctx.m1]), 4, "rating kept");
  });

  log("Subscription plans (admin):");
  await check("SUPER_ADMIN creates and edits a plan; changes are audit-logged", async () => {
    await asUser(admin);
    ctx.plan = await one(
      `insert into public.subscription_plans (code, name, price_monthly_amount, price_yearly_amount, max_properties, max_rooms, max_employees, ai_monthly_quota, is_active, sort_order)
       values ('starter', 'Khởi đầu', 99000, 990000, 1, 20, 1, 100, false, 9) returning id`,
    );
    await db.query(`update public.subscription_plans set ai_monthly_quota = 150, name = 'Khởi đầu+' where id = $1`, [ctx.plan]);
    assertEq(await one(`select ai_monthly_quota from public.subscription_plans where id = $1`, [ctx.plan]), 150, "quota");
    await asSuperuser(); // admins read the log through admin_audit_logs() only
    assertEq(
      await one(`select count(*) from public.audit_logs where entity_type = 'subscription_plans' and entity_id = $1`, [ctx.plan]),
      2,
      "audit rows",
    );
  });
  await check("non-admins cannot create, edit or delete plans", async () => {
    await asUser(U.ownerA);
    await expectError(`insert into public.subscription_plans (code, name) values ('hack', 'Hack')`, [], "row-level security");
    await db.query(`update public.subscription_plans set price_monthly_amount = 0 where code = 'pro'`);
    await asSuperuser();
    assertEq(await one(`select price_monthly_amount from public.subscription_plans where code = 'pro'`), 299000, "pro unchanged");
    await asUser(admin);
    await expectError(`delete from public.subscription_plans where id = $1`, [ctx.plan], "permission denied");
  });

  log("Owner account lock:");
  await check("only SUPER_ADMIN may lock; a reason is required; only OWNER accounts", async () => {
    await asUser(U.ownerA);
    await expectError(`select public.admin_set_owner_lock($1, true, 'Vi phạm điều khoản')`, [U.ownerB], "FORBIDDEN");
    await asUser(U.staff);
    await expectError(`select public.admin_set_owner_lock($1, true, 'Vi phạm điều khoản')`, [U.ownerA], "FORBIDDEN");
    await asUser(admin);
    await expectError(`select public.admin_set_owner_lock($1, true, 'abc')`, [U.ownerB], "INVALID_INPUT");
    await expectError(`select public.admin_set_owner_lock($1, true, 'Không phải chủ nhà')`, [U.tenant], "OWNER_NOT_FOUND");
    await expectError(`select public.admin_set_owner_lock($1, true, 'Tự khóa mình')`, [admin], "OWNER_NOT_FOUND");
    await expectError(`select public.admin_set_owner_lock($1, false, 'Chưa khóa mà mở')`, [U.ownerB], "INVALID_STATE");
  });
  await check("profiles.locked_* are not writable by the owner", async () => {
    await asUser(U.ownerB);
    await expectError(`update public.profiles set locked_at = null, locked_reason = null where id = $1`, [U.ownerB], "permission denied");
  });
  await check("locking owner A blocks the owner, MANAGER and STAFF; the renter still sees their invoice", async () => {
    await asUser(admin);
    await db.query(`select public.admin_set_owner_lock($1, true, 'Nợ phí dịch vụ quá hạn')`, [U.ownerA]);
    await asSuperuser();
    assertEq(await one(`select count(*) from public.audit_logs where action = 'account.locked' and entity_id = $1`, [U.ownerA]), 1, "audit");
    await asUser(admin);
    const listed = (await db.query(`select locked_reason from public.admin_list_owners() where owner_id = $1`, [U.ownerA])).rows[0];
    assertEq(listed.locked_reason, "Nợ phí dịch vụ quá hạn", "admin list shows the lock");

    await asUser(U.ownerA);
    for (const tbl of ["properties", "rooms", "invoices", "payments", "tenants", "contract_requests"]) {
      assertEq(await one(`select count(*) from public.${tbl}`), 0, `owner ${tbl}`);
    }
    await expectError(
      `insert into public.properties (owner_id, name, address, province) values ($1, 'Khu mới', 'x', 'y')`,
      [U.ownerA],
      "row-level security",
    );
    await expectError(`select public.issue_invoice($1, current_date + 5)`, [ctx.inv2], "FORBIDDEN");
    const c = await one(`select public.current_session_context()`);
    assertEq(c.owner_locked, true, "session context flags the lock");
    const me = (await db.query(`select locked, locked_reason from public.my_account_lock()`)).rows[0];
    assertEq(me.locked, true, "my_account_lock");
    assertEq(me.locked_reason, "Nợ phí dịch vụ quá hạn", "owner sees the reason");

    await asUser(managerId);
    assertEq(await one(`select count(*) from public.invoices`), 0, "manager invoices");
    const mgr = (await db.query(`select locked, locked_reason from public.my_account_lock()`)).rows[0];
    assertEq(mgr.locked, true, "manager context locked");
    assertEq(mgr.locked_reason, null, "employees do not see the reason");
    await asUser(U.staff);
    assertEq(await one(`select count(*) from public.rooms`), 0, "staff rooms");
    assertEq(await one(`select count(*) from public.utility_readings`), 0, "staff readings");

    await asUser(U.tenant);
    assertEq(await one(`select count(*) from public.invoices`), 1, "renter keeps own invoice");
  });
  await check("unlocking restores access and is audit-logged", async () => {
    await asUser(admin);
    await db.query(`select public.admin_set_owner_lock($1, false, 'Đã thanh toán phí')`, [U.ownerA]);
    await asSuperuser();
    assertEq(await one(`select count(*) from public.audit_logs where action = 'account.unlocked' and entity_id = $1`, [U.ownerA]), 1, "audit");
    await asUser(U.ownerA);
    if (Number(await one(`select count(*) from public.rooms`)) < 3) throw new Error("owner A rooms not visible after unlock");
    await asUser(U.staff);
    assertEq(await one(`select count(*) from public.rooms`), 2, "staff rooms after unlock");
    assertEq((await one(`select public.current_session_context()`)).owner_locked, false, "context unlocked");
  });
  await check("anon cannot call the lock helpers", async () => {
    await asAnon();
    await expectError(`select public.admin_set_owner_lock($1, true, 'xxxxxx')`, [U.ownerB], "permission denied");
    await asUser(U.ownerA);
    await expectError(`select private.owner_is_locked($1)`, [U.ownerB], "permission denied");
  });

  log("Monitoring (cron runs, webhooks, AI usage):");
  await check("cron runs are written by the service role only and read by SUPER_ADMIN only", async () => {
    await asServiceRole();
    await db.query(`insert into public.cron_runs (job_name, status, finished_at, rows_affected) values ('mark-overdue', 'succeeded', now(), 3)`);
    await db.query(`insert into public.cron_runs (job_name, status, finished_at, error) values ('mark-overdue', 'failed', now(), 'DB_TIMEOUT')`);
    await db.query(
      `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload)
       values ($1, 'sepay', '9100', '0011001234567', 150000, 'KHONG CO MA', 'in', now(), '{}')`,
      [U.ownerA],
    );
    await asUser(U.ownerA);
    assertEq(await one(`select count(*) from public.cron_runs`), 0, "owner sees no cron runs");
    await expectError(`insert into public.cron_runs (job_name) values ('x')`, [], "permission denied");
    await asUser(admin);
    assertEq(await one(`select count(*) from public.cron_runs`), 2, "admin sees cron runs");
  });
  await check("admin_system_monitoring: SUPER_ADMIN only; problems listed without transfer content", async () => {
    await asUser(U.ownerA);
    await expectError(`select public.admin_system_monitoring(7)`, [], "FORBIDDEN");
    await asUser(admin);
    const m = await one(`select public.admin_system_monitoring(7)`);
    if (!m.webhooks.problems.length) throw new Error("expected the unmatched webhook event");
    const p = m.webhooks.problems.find((x) => x.providerEventId === "9100");
    if (!p) throw new Error("unmatched event 9100 missing");
    assertEq(p.accountLast4, "4567", "masked account");
    if ("content" in p || "payload" in p) throw new Error("transfer content leaked");
    assertEq(m.cron.failures.length, 1, "cron failures");
    assertEq(m.cron.latest.length, 1, "one job");
    assertEq(m.ai.tokensIn, 0, "ai tokens (none recorded in fixtures)");
  });

  log("Realtime:");
  await check("invoices are in the supabase_realtime publication (renters' RLS applies to events)", async () => {
    await asSuperuser();
    assertEq(
      await one(`select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'invoices'`),
      1,
      "published",
    );
    assertEq(
      await one(`select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('payments', 'payment_webhook_events')`),
      0,
      "financial detail tables not published",
    );
  });
  await asSuperuser();
}
