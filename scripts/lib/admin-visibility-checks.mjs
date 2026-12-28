/** PGlite checks for 20270107000100: verification news both ways, the admin's log and account lists without renters' details. */
export async function runAdminVisibilityChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser } = t;
  log("What the platform admin is told and may see:");
  const [admin, owner, mgr, renter] = [1, 2, 3, 4].map((n) => `7d${n}00000-0000-4000-8000-0000000007d${n}`);
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'admin.av@test.vn', '{"full_name":"Quản Trị V"}', now()),
     ($2, 'owner.av@test.vn', '{"full_name":"Chủ V","account_type":"OWNER"}', now()),
     ($3, 'mgr.av@test.vn', '{"full_name":"Quản Lý V"}', now()),
     ($4, 'renter.av@test.vn', '{"full_name":"Thuê V","account_type":"TENANT"}', now())`,
    [admin, owner, mgr, renter],
  );
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'SUPER_ADMIN')`, [admin]);
  await db.query(
    `insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
     select $1, p.id, 'active', now(), now() + interval '30 days' from public.subscription_plans p where p.code = 'pro'`,
    [owner],
  );
  const submit = async () => {
    await asUser(owner);
    return one(`insert into public.owner_verifications (owner_id, status, business_name, document_paths) values ($1::uuid, 'pending', 'HKD V', array[$1::text || '/verification/a.pdf']) returning id`, [owner]);
  };
  const notices = async (uid, type) => {
    await asUser(uid);
    return one(`select count(*) from public.notifications where type = $1 and recipient_user_id = $2`, [type, uid]);
  };

  await check("a new file reaches the admins, not the landlord's staff; no document path in it", async () => {
    await submit();
    assertEq(await notices(admin, "verification_submitted"), 1, "admin told");
    assertEq(await one(`select title from public.notifications where type = 'verification_submitted' and recipient_user_id = $1`, [admin]), "Chủ V gửi hồ sơ xác minh", "names the landlord");
    await asSuperuser();
    assertEq(await one(`select count(*) from public.notifications where type like 'verification%' and (data::text || body) like '%.pdf%'`), 0, "no path");
  });
  await check("the decision and its reason reach the landlord and the log; only an admin decides", async () => {
    await asSuperuser();
    let id = await one(`select id from public.owner_verifications where owner_id = $1 and status = 'pending'`, [owner]);
    await asUser(owner);
    await expectError(`select public.review_owner_verification($1, 'approved')`, [id], "FORBIDDEN");
    await asUser(admin);
    await one(`select public.review_owner_verification($1, 'rejected', 'Ảnh mờ')`, [id]);
    await asUser(owner);
    assertEq(await one(`select body from public.notifications where type = 'verification_reviewed'`), "Lý do: Ảnh mờ. Mở Cài đặt để gửi lại giấy tờ.", "reason");
    id = await submit();
    await asUser(admin);
    await one(`select public.review_owner_verification($1, 'approved')`, [id]);
    assertEq(await notices(owner, "verification_reviewed"), 2, "both decisions");
    await asUser(admin);
    assertEq(await one(`select string_agg(action || '|' || actor_kind || '|' || owner_name || '|' || coalesce(reason, ''), ',' order by id) from public.admin_audit_logs(200, null, true) where owner_name = 'Chủ V'`),
      "verification.rejected|admin|Chủ V|Ảnh mờ,verification.approved|admin|Chủ V|", "admin log");
  });
  await check("the admin's log keeps landlords' reasons and renters' names out, and the raw rows are closed", async () => {
    await asSuperuser();
    await db.query(
      `insert into public.audit_logs (owner_id, actor_id, action, entity_type, entity_id, after, metadata) values
       ($1, $1, 'invoices.update', 'invoices', 'x', '{"void_reason":"Khách Thuê V"}', '{"reason":"Khách Thuê V"}'),
       ($1, $2, 'contract_requests.insert', 'contract_requests', 'y', '{"note":"bí mật"}', '{}')`,
      [owner, renter],
    );
    await asUser(admin);
    assertEq(await one(`select string_agg(action || '|' || actor_kind || '|' || coalesce(actor_name, '-') || '|' || coalesce(reason, '-'), ',' order by id) from public.admin_audit_logs(2)`),
      "invoices.update|owner|Chủ V|-,contract_requests.insert|renter|-|-", "no content");
    assertEq(await one(`select count(*) from public.audit_logs`), 0, "raw rows closed to admins");
    const last = await one(`select min(id) from public.admin_audit_logs(2)`);
    assertEq(await one(`select count(*) from public.admin_audit_logs(200, $1) where id >= $1`, [last]), 0, "older page");
    await asUser(owner);
    assertEq((await one(`select count(*) from public.audit_logs where owner_id = $1`, [owner])) >= 4, true, "the landlord still reads their own");
    await expectError(`select * from public.admin_audit_logs()`, [], "FORBIDDEN");
  });
  await check("account lists: employees with their landlord, renters only as a number; admins only", async () => {
    await asUser(owner);
    await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu V', '1 V', 'Hà Nội') returning id`, [owner]);
    const e = await one(`select public.invite_employee('Quản', 'mgr.av@test.vn', null, 'MANAGER', array[]::uuid[])`);
    await asUser(mgr);
    await one(`select public.accept_employee_invite($1)`, [e]);
    await asUser(admin);
    assertEq(await one(`select full_name || '|' || role || '|' || status || '|' || owner_name || '|' || property_count from public.admin_list_employees() where employee_id = $1`, [e]), "Quản Lý V|MANAGER|active|Chủ V|1", "row");
    assertEq(await one(`select (public.admin_role_counts() ->> 'TENANT')::int > 0`), true, "renters counted");
    for (const uid of [owner, mgr, renter]) {
      await asUser(uid);
      await expectError(`select * from public.admin_list_employees()`, [], "FORBIDDEN");
      await expectError(`select public.admin_role_counts()`, [], "FORBIDDEN");
    }
    await asSuperuser();
  });
}
