/** PGlite checks for 20270103000100 (cash over remaining, draft edits, owner notices, buildings, plan request, SePay keys). */
export async function runOwnerWorkflowChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser, asServiceRole } = t;
  log("Owner workflow fixes:");
  const u = (n) => `e${n}000000-0000-4000-8000-0000000000e${n}`;
  const [owner, other, admin, renter] = [u(1), u(2), u(3), u(4)];
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.w@test.vn', '{"full_name":"Chủ W","account_type":"OWNER"}', now()),
     ($2, 'other.w@test.vn', '{"full_name":"Chủ X","account_type":"OWNER"}', now()),
     ($3, 'admin.w@test.vn', '{"full_name":"Quản trị W","account_type":"TENANT"}', now()),
     ($4, 'renter.w@test.vn', '{"full_name":"Thuê W","account_type":"TENANT"}', now())`,
    [owner, other, admin, renter],
  );
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'SUPER_ADMIN') on conflict do nothing`, [admin]);
  await asUser(owner);
  const prop = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu W', '1 W', 'Hà Nội') returning id`, [owner]);
  const b = await one(`select public.create_building_with_floors($1, 'Tòa W', 'W', 2)`, [prop]);
  const top = await one(`select id from public.floors where building_id = $1 and level = 2`, [b]);
  const room = await one(
    `insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount, max_occupants) values ($1, $2, $3, $4, 'W201', 2000000, 0, 2) returning id`,
    [owner, prop, b, top],
  );
  const ten = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Thuê W', '0911000001') returning id`, [owner]);
  await asSuperuser();
  await db.query(`update public.tenants set user_id = $1 where id = $2`, [renter, ten]);
  await asUser(owner);
  const period = await one(`select date_trunc('month', now())::date::text`);
  const contract = await one(`select public.create_rental_contract($1, $2, null, $3::date, ($3::date + interval '1 year')::date, 2000000, 0, 5)`, [room, ten, period]);
  const items = JSON.stringify([{ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: 2000000, amount: 2000000 }]);
  const inv = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [contract, period, items])).invoice_id;
  const money = async () => (await db.query(`select subtotal_amount::int s, discount_amount::int d, total_amount::int t, paid_amount::int p, status from public.invoices where id = $1`, [inv])).rows[0];
  const edit = (extras, discount = 0) => db.query(`select public.update_draft_invoice($1, $2::jsonb, $3, 'Khách quen')`, [inv, JSON.stringify(extras), discount]);
  const notices = async (to, type) => {
    await asSuperuser();
    return Number(await one(`select count(*) from public.notifications where recipient_user_id = $1 and type = $2`, [to, type]));
  };

  await check("draft: extra lines and discount replace each other, totals follow; generated lines stay", async () => {
    await edit([{ description: "Sửa khóa", amount: 150000 }], 50000);
    assertEq(JSON.stringify(await money()), JSON.stringify({ s: 2150000, d: 50000, t: 2100000, p: 0, status: "draft" }), "first edit");
    await edit([{ description: "Phạt trả muộn", amount: 20000 }]);
    assertEq((await money()).t, 2020000, "replaced, not added");
    assertEq(await one(`select count(*) from public.invoice_items where invoice_id = $1`, [inv]), 2, "lines");
  });
  await check("draft: bad lines, too large a discount and other landlords are refused; nothing changes", async () => {
    const bad = (extras, discount, code) => expectError(`select public.update_draft_invoice($1, $2::jsonb, $3)`, [inv, JSON.stringify(extras), discount], code);
    await bad([{ description: "", amount: 1 }], 0, "INVALID_INPUT");
    await bad([{ description: "Âm", amount: -5 }], 0, "INVALID_INPUT");
    await bad([], 9000000, "DISCOUNT_TOO_LARGE");
    await asUser(other);
    await bad([], 0, "FORBIDDEN");
    await asUser(owner);
    assertEq((await money()).t, 2020000, "total");
  });
  await db.query(`select public.issue_invoice($1, (now() + interval '9 days')::date)`, [inv]);
  await check("an issued invoice cannot be edited", async () => {
    await expectError(`select public.update_draft_invoice($1, '[]'::jsonb, 0)`, [inv], "INVOICE_LOCKED");
  });
  await check("cash above the debt is refused; the exact amount and a retry of it work", async () => {
    await expectError(`select public.apply_payment($1, 9000000, 'cash')`, [inv], "AMOUNT_EXCEEDS_REMAINING");
    assertEq((await money()).p, 0, "nothing recorded");
    const first = await one(`select (public.apply_payment($1, 1500000, 'cash', now(), null, 'w-key')).id`, [inv]);
    assertEq(await one(`select (public.apply_payment($1, 1500000, 'cash', now(), null, 'w-key')).id`, [inv]), first, "same key returns the payment");
    assertEq((await money()).p, 1500000, "counted once");
    assertEq(await notices(owner, "owner_payment_received"), 0, "no notice for the landlord's own entry");
  });
  await check("bank transfer above the debt is still accepted; the landlord hears about the money and the surplus", async () => {
    await asServiceRole();
    const ev = await one(
      `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload)
       values ($1, 'sepay', 'w-1', '123456', 600000, 'x', 'in', now(), '{}') returning id`,
      [owner],
    );
    await db.query(`select public.apply_payment($1, 600000, 'bank_transfer', now(), $2)`, [inv, ev]);
    await asUser(owner);
    assertEq((await money()).status, "paid", "paid");
    assertEq(await notices(owner, "owner_payment_received"), 1, "money notice");
    assertEq(await one(`select title from public.notifications where type = 'owner_payment_received' and recipient_user_id = $1`, [owner]), "Phòng W201 đã trả 520.000 ₫", "title");
    assertEq(await notices(owner, "transfer_needs_match"), 1, "surplus notice");
  });
  await check("a transfer without a code notifies once", async () => {
    await asServiceRole();
    const ev = await one(
      `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload)
       values ($1, 'sepay', 'w-2', '123456', 70000, 'x', 'in', now(), '{}') returning id`,
      [owner],
    );
    for (let i = 0; i < 2; i++) await db.query(`update public.payment_webhook_events set match_status = 'unmatched', processed_at = now() where id = $1`, [ev]);
    assertEq(await notices(owner, "transfer_needs_match"), 2, "surplus + this one");
  });
  await check("building: add floors, rename, drop only empty top floors, owner only", async () => {
    await asUser(owner);
    await db.query(`select public.update_building($1, 'Tòa Mới', 'w2', 4)`, [b]);
    assertEq(await one(`select name || code || floors_count from public.buildings where id = $1`, [b]), "Tòa MớiW24", "row");
    assertEq(await one(`select count(*) from public.floors where building_id = $1`, [b]), 4, "floors");
    assertEq(await one(`select floor_id from public.rooms where id = $1`, [room]), top, "rooms keep their floor");
    await expectError(`select public.update_building($1, 'Tòa Mới', 'W2', 1)`, [b], "FLOOR_HAS_ROOMS");
    await db.query(`select public.update_building($1, 'Tòa Mới', 'W2', 2)`, [b]);
    assertEq(await one(`select count(*) from public.floors where building_id = $1`, [b]), 2, "empty floors gone");
    await asUser(other);
    await expectError(`select public.update_building($1, 'Hack', 'H', 2)`, [b], "FORBIDDEN");
  });
  await check("plan request reaches the admin once a day; renters cannot send it", async () => {
    await asUser(owner);
    await db.query(`select public.request_plan_change('pro')`);
    await db.query(`select public.request_plan_change('pro')`);
    assertEq(await notices(admin, "plan_change_requested"), 1, "one notice");
    await asUser(owner);
    await expectError(`select public.request_plan_change('nope')`, [], "INVALID_INPUT");
    await asUser(renter);
    await expectError(`select public.request_plan_change('pro')`, [], "FORBIDDEN");
  });
  await check("SePay key: hash unreadable, own row only, only the server resolves it, a new key replaces the old", async () => {
    const [k1, k2] = ["a".repeat(64), "b".repeat(64)];
    await asUser(owner);
    await db.query(`select public.save_sepay_key($1, 'abcd')`, [k1]);
    await expectError(`select key_hash from public.sepay_connections`, [], "permission denied");
    await expectError(`select public.use_sepay_key($1)`, [k1], "permission denied");
    await expectError(`insert into public.sepay_connections (owner_id, key_hash, key_last4) values ($1, $2, 'abcd')`, [owner, k2], "permission denied");
    await asUser(other);
    assertEq(await one(`select count(owner_id) from public.sepay_connections`), 0, "someone else's row");
    await asUser(renter);
    await expectError(`select public.save_sepay_key($1, 'abcd')`, [k2], "FORBIDDEN");
    await asServiceRole();
    assertEq(await one(`select public.use_sepay_key($1)`, [k1]), owner, "resolved");
    await asUser(owner);
    await db.query(`select public.save_sepay_key($1, 'efgh')`, [k2]);
    await asServiceRole();
    assertEq(await one(`select public.use_sepay_key($1)`, [k1]), null, "old key dead");
    await asAnon();
    await expectError(`select public.owner_auto_match($1)`, [owner], "permission denied");
  });
  await check("auto-match is told to the landlord and their renters only", async () => {
    await asUser(renter);
    assertEq(await one(`select public.owner_auto_match($1)`, [owner]), true, "renter");
    assertEq(await one(`select public.owner_auto_match($1)`, [other]), false, "not their landlord");
    await asUser(other);
    assertEq(await one(`select public.owner_auto_match($1)`, [other]), false, "no bank notices yet");
    assertEq(await one(`select public.owner_auto_match($1)`, [owner]), false, "someone else's");
  });
}
