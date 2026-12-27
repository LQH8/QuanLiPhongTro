/** PGlite checks for 20270104000100–300 (supplementary invoices, room photos on the public link, expenses). */
export async function runSupplementaryInvoiceChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser } = t;
  log("Supplementary invoices:");
  const [owner, other, renter] = [1, 2, 3].map((n) => `5a${n}00000-0000-4000-8000-0000000005a${n}`);
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.s@test.vn', '{"full_name":"Chủ S","account_type":"OWNER"}', now()),
     ($2, 'other.s@test.vn', '{"full_name":"Chủ T","account_type":"OWNER"}', now()),
     ($3, 'renter.s@test.vn', '{"full_name":"Thuê S","account_type":"TENANT"}', now())`,
    [owner, other, renter],
  );
  await asUser(owner);
  const prop = await one(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu S', '1 S', 'Hà Nội') returning id`, [owner]);
  const b = await one(`select public.create_building_with_floors($1, 'Tòa S', 'S', 1)`, [prop]);
  const floor = await one(`select id from public.floors where building_id = $1`, [b]);
  const room = await one(
    `insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount, max_occupants) values ($1, $2, $3, $4, 'S101', 2000000, 0, 2) returning id`,
    [owner, prop, b, floor],
  );
  const ten = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1, 'Thuê S', '0911000009') returning id`, [owner]);
  await asSuperuser();
  await db.query(`update public.tenants set user_id = $1 where id = $2`, [renter, ten]);
  await asUser(owner);
  const period = await one(`select date_trunc('month', (now() at time zone 'Asia/Ho_Chi_Minh'))::date::text`);
  const contract = await one(`select public.create_rental_contract($1, $2, null, $3::date, ($3::date + interval '1 year')::date, 2000000, 0, 5)`, [room, ten, period]);
  const rent = JSON.stringify([{ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: 2000000, amount: 2000000 }]);
  const monthly = async () => one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [contract, period, rent]);
  const SUP = `select public.create_supplementary_invoice($1, $2::date, $3::jsonb)`;
  const line = (type, amount) => ({ item_type: type, description: `Khoản ${type}`, quantity: 1, unit_price_amount: amount, amount });
  const sup = (...items) => one(SUP, [contract, period, JSON.stringify(items)]);
  const bad = (items, code) => expectError(SUP, [contract, period, JSON.stringify(items)], code);
  const issue = (id) => db.query(`select public.issue_invoice($1, ($2::date + 40))`, [id, period]);
  const voidInv = (id) => db.query(`select public.void_invoice($1, 'Lập nhầm')`, [id]);

  await check("needs the month's invoice to be sent first (missing / still a draft are refused)", () => bad([line("other", 1000)], "MONTHLY_INVOICE_MISSING"));
  const first = (await monthly()).invoice_id;
  await check("a draft monthly invoice is edited instead", () => bad([line("other", 1000)], "MONTHLY_INVOICE_DRAFT"));
  await issue(first);

  let s1;
  await check("second invoice of the month: own number and payment code, right total, the first one unchanged", async () => {
    s1 = await sup(line("electricity", 140000), line("other", 150000));
    const rows = (await db.query(`select id, kind, status, total_amount::int t, invoice_no, payment_code from public.invoices where contract_id = $1 order by created_at, invoice_no`, [contract])).rows;
    assertEq(rows.length, 2, "invoices");
    const [m, s] = [rows.find((r) => r.id === first), rows.find((r) => r.id === s1)];
    assertEq([m.kind, m.status, m.t].join(), "monthly,issued,2000000", "monthly");
    assertEq([s.kind, s.status, s.t].join(), "supplementary,draft,290000", "supplementary");
    assertEq(m.invoice_no !== s.invoice_no && m.payment_code !== s.payment_code, true, "own number and code");
    assertEq(await one(`select count(*) from public.invoice_items where invoice_id = $1`, [s1]), 2, "lines");
  });
  await check("a double click cannot make two drafts", () => bad([line("other", 1000)], "SUPPLEMENTARY_DRAFT_EXISTS"));
  await check("bad lines are refused", async () => {
    for (const items of [[], [line("rent", 1000)], [line("discount", 1000)], [line("other", 0)], [line("other", -5)], [{ ...line("other", 5), description: " " }]]) await bad(items, "INVALID_INPUT");
  });
  await check("the renter does not see the draft, sees it once issued, and cannot create one", async () => {
    await asUser(renter);
    assertEq(await one(`select count(*) from public.invoices where id = $1`, [s1]), 0, "draft hidden");
    await bad([line("other", 1000)], "FORBIDDEN");
    await asUser(owner);
    await issue(s1);
    await asUser(renter);
    assertEq(await one(`select count(*) from public.invoices where id = $1`, [s1]), 1, "issued visible");
    await asUser(owner);
  });
  await check("another landlord and visitors are refused", async () => {
    await asUser(other);
    await bad([line("other", 1000)], "FORBIDDEN");
    await asAnon();
    let blocked = false;
    try { await sup(line("other", 1000)); } catch { blocked = true; }
    await asUser(owner);
    assertEq(blocked, true, "anon");
  });
  await check("the same meter is not charged twice; a one-off charge still can be added", async () => {
    await bad([line("electricity", 5000)], "SUPPLEMENTARY_METER_BILLED");
    const s2 = await sup(line("other", 20000));
    await voidInv(s2);
  });
  await check("the monthly invoice cannot be voided while the extra units are charged separately", async () => {
    await expectError(`select public.void_invoice($1, 'Lập lại')`, [first], "SUPPLEMENTARY_EXISTS");
    await voidInv(s1);
    await voidInv(first);
    assertEq((await monthly()).created, true, "a new monthly invoice");
  });
  await check("generating again returns the monthly invoice, never the supplementary one", async () => {
    const m = await one(`select id from public.invoices where contract_id = $1 and kind = 'monthly' and status = 'draft'`, [contract]);
    await issue(m);
    const s = await sup(line("water", 30000));
    const again = await monthly();
    assertEq(again.created, false, "not created");
    assertEq(again.invoice_id, m, "monthly returned");
    await issue(s);
    await db.query(`select public.apply_payment($1, 30000, 'cash', now(), null, 'sup-pay-1')`, [s]);
    assertEq(await one(`select status from public.invoices where id = $1`, [s]), "paid", "paid like any invoice");
    assertEq(await one(`select status from public.invoices where id = $1`, [m]), "issued", "monthly untouched");
  });

  log("Room photos on the public link:");
  await asUser(owner);
  const empty = await one(
    `insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount, max_occupants) values ($1, $2, $3, $4, 'S102', 2000000, 0, 2) returning id`,
    [owner, prop, b, floor],
  );
  const shot = `${owner}/${empty}/a.jpg`;
  const put = `insert into storage.objects (bucket_id, name) values ('room-photos', $1)`;
  const seen = async (name) => Number(await one(`select count(*) from storage.objects where bucket_id = 'room-photos' and name = $1`, [name]));
  const slug = await one(`select public.save_property_listing($1, true, '0911000001', null)`, [prop]);
  const publicPhotos = async () => (await one(`select public.get_public_listing($1)`, [slug])).rooms.find((r) => r.id === empty)?.photos ?? null;
  await check("photos: the landlord uploads into their own room only", async () => {
    await db.query(put, [shot]);
    await expectError(put, [`${owner}/${owner}/x.jpg`], "row-level security");
    await asUser(other);
    await expectError(put, [`${owner}/${empty}/x.jpg`], "row-level security");
    assertEq(await seen(shot), 0, "another landlord does not see an unlisted photo");
    await asUser(renter);
    await expectError(put, [`${owner}/${empty}/x.jpg`], "row-level security");
  });
  await check("photos: a visitor opens only what is on the open link", async () => {
    await asAnon();
    assertEq(await seen(shot), 0, "uploaded, not on the room yet");
    await asUser(owner);
    await db.query(`update public.rooms set photo_paths = array[$2::text] where id = $1`, [empty, shot]);
    await asAnon();
    assertEq(await seen(shot), 1, "on the link");
    assertEq(JSON.stringify(await publicPhotos()), JSON.stringify([shot]), "listed");
    await expectError(put, [`${owner}/${empty}/y.jpg`], "row-level security");
  });
  await check("photos: closing the link or renting the room hides them", async () => {
    await asUser(owner);
    await db.query(`select public.save_property_listing($1, false, '0911000001', null)`, [prop]);
    await asAnon();
    assertEq(await seen(shot), 0, "link off");
    await asUser(owner);
    await db.query(`select public.save_property_listing($1, true, '0911000001', null)`, [prop]);
    await db.query(`update public.rooms set status = 'maintenance' where id = $1`, [empty]);
    await asAnon();
    assertEq(await seen(shot), 0, "not vacant");
    await asUser(owner);
    assertEq(await seen(shot), 1, "the landlord still sees it");
    await expectError(`update public.rooms set photo_paths = array_fill('x'::text, array[7]) where id = $1`, [empty], "rooms_photo_paths_check");
  });

  log("Expenses:");
  const today = await one(`select (now() at time zone 'Asia/Ho_Chi_Minh')::date::text`);
  const REC = `select public.record_expense($1, $2, $3, $4, $5, $6::date, 'Tiền mạng')`;
  const id = "5a900000-0000-4000-8000-0000000005a9";
  const count = async () => Number(await one(`select count(*) from public.expenses`));
  await check("expenses: recorded once however often the form is sent; bad values refused", async () => {
    await db.query(REC, [id, owner, prop, "internet", 250000, today]);
    await db.query(REC, [id, owner, prop, "internet", 250000, today]);
    assertEq(await count(), 1, "rows");
    const bad = (cat, amount, day) => expectError(REC, ["5a900000-0000-4000-8000-0000000005b9", owner, null, cat, amount, day], "INVALID_INPUT");
    await bad("internet", 0, today);
    await bad("food", 1000, today);
    await bad("internet", 1000, "2099-01-01");
  });
  await check("expenses: other landlords and renters neither read nor write; no direct writes", async () => {
    await expectError(`update public.expenses set amount = 1 where id = $1`, [id], "permission denied");
    await expectError(`delete from public.expenses where id = $1`, [id], "permission denied");
    for (const who of [other, renter]) {
      await asUser(who);
      assertEq(await count(), 0, "hidden");
      await expectError(REC, ["5a900000-0000-4000-8000-0000000005c9", owner, null, "other", 1000, today], "FORBIDDEN");
      await expectError(`select public.void_expense($1, 'x')`, [id], "FORBIDDEN");
    }
    await expectError(REC, ["5a900000-0000-4000-8000-0000000005c9", renter, null, "other", 1000, today], "FORBIDDEN");
    await asUser(other);
    await expectError(REC, ["5a900000-0000-4000-8000-0000000005c9", other, prop, "other", 1000, today], "FORBIDDEN");
    await expectError(REC, [id, other, null, "other", 1000, today], "FORBIDDEN");
    await asUser(owner);
  });
  await check("expenses: voided with a reason, kept in the table", async () => {
    await expectError(`select public.void_expense($1, ' ')`, [id], "INVALID_INPUT");
    await db.query(`select public.void_expense($1, 'Nhập nhầm')`, [id]);
    assertEq(await one(`select void_reason from public.expenses where id = $1`, [id]), "Nhập nhầm", "kept");
  });
  await asSuperuser();
}
