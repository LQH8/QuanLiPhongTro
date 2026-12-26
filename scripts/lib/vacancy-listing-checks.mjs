/**
 * PGlite checks for the public vacancy link (20261229000100): what an anonymous visitor can see and send, that a link
 * that is off shows nothing, the anti-spam limits, and owner isolation of the viewing requests.
 */
export async function runVacancyListingChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser, U, ctx } = t;
  log("Public vacancy link + viewing requests:");
  let slug, room;
  const ask = (over = {}) => {
    const v = { slug, room, name: "Khách Xem", phone: "0912000111", at: "now() + interval '1 day'", note: null, ...over };
    return db.query(`select public.request_viewing($1, $2, $3, $4, ${v.at}, $5, true)`, [v.slug, v.room, v.name, v.phone, v.note]);
  };

  await check("owner publishes a property; another owner cannot", async () => {
    await asSuperuser();
    const b = await one(`select id from public.buildings where property_id = $1 limit 1`, [ctx.p1]);
    room = await one(
      `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount, deposit_amount, status, description)
       values ($1, $2, $3, 'VAC1', 2500000, 2500000, 'vacant', 'ghi chú nội bộ') returning id`,
      [U.ownerA, ctx.p1, b],
    );
    await asUser(U.ownerB);
    await expectError(`select public.save_property_listing($1, true, '0900000001', null)`, [ctx.p1], "FORBIDDEN");
    await asUser(U.staff);
    await expectError(`select public.save_property_listing($1, true, '0900000001', null)`, [ctx.p1], "FORBIDDEN");
    await asUser(U.ownerA);
    slug = await one(`select public.save_property_listing($1, true, '0900000001', 'Gần trường')`, [ctx.p1]);
    assertEq(/^[0-9a-f]{16}$/.test(slug), true, "random slug");
    assertEq(await one(`select public.save_property_listing($1, true, '0900000002', 'Gần trường')`, [ctx.p1]), slug, "slug is stable");
  });

  await check("anon sees vacant rooms only, with no tenant, owner id or internal note", async () => {
    await asAnon();
    const l = await one(`select public.get_public_listing($1)`, [slug]);
    assertEq(l.phone, "0900000002", "contact");
    assertEq(l.rooms.some((r) => r.id === room), true, "vacant room listed");
    assertEq(JSON.stringify(l).includes("ghi chú nội bộ"), false, "no internal description");
    assertEq(JSON.stringify(l).includes(U.ownerA), false, "no owner id");
    await asSuperuser();
    const vacant = await one(`select count(*) from public.rooms where property_id = $1 and status = 'vacant' and archived_at is null`, [ctx.p1]);
    assertEq(l.rooms.length, Number(vacant), "only vacant rooms");
    await asAnon();
    assertEq(await one(`select public.get_public_listing('0000000000000000')`), null, "unknown slug");
    await expectError(`select * from public.property_listings`, [], "permission denied");
    await expectError(`select * from public.viewing_requests`, [], "permission denied");
  });

  await check("anon requests a viewing: owner is notified; bad input and spam are refused", async () => {
    await asAnon();
    await ask();
    await expectError(`select public.request_viewing($1, $2, 'A', '0912000112', now() + interval '1 day', null, false)`, [slug, room], "CONSENT_REQUIRED");
    await expectError(`select public.request_viewing($1, $2, 'A', 'abc', now() + interval '1 day', null, true)`, [slug, room], "INVALID_INPUT");
    await expectError(`select public.request_viewing($1, $2, 'A', '0912000112', now() - interval '1 day', null, true)`, [slug, room], "INVALID_INPUT");
    await expectError(`select public.request_viewing($1, $2, 'A', '0912000112', now() + interval '1 day', null, true)`, [slug, ctx.p1], "ROOM_NOT_VACANT");
    await ask({ at: "now() + interval '2 days'" });
    await ask({ at: "now() + interval '3 days'" });
    await expectError(`select public.request_viewing($1, $2, 'A', '0912000111', now() + interval '1 day', null, true)`, [slug, room], "VIEWING_LIMIT");
    await asUser(U.ownerA);
    assertEq(await one(`select count(*) from public.viewing_requests`), 3, "owner sees them");
    assertEq(await one(`select count(*) from public.notifications where type = 'viewing_request' and recipient_user_id = $1`, [U.ownerA]), 3, "notified");
    await asUser(U.ownerB);
    assertEq(await one(`select count(*) from public.viewing_requests`), 0, "other owner sees none");
    await asUser(U.tenant);
    assertEq(await one(`select count(*) from public.viewing_requests`), 0, "renter sees none");
  });

  await check("owner changes only the status; other owners and visitor data stay untouched", async () => {
    await asUser(U.ownerA);
    const id = await one(`select id from public.viewing_requests order by created_at limit 1`);
    await db.query(`update public.viewing_requests set status = 'confirmed' where id = $1`, [id]);
    await expectError(`update public.viewing_requests set visitor_phone = '1' where id = $1`, [id], "permission denied");
    await asUser(U.ownerB);
    await db.query(`update public.viewing_requests set status = 'cancelled' where id = $1`, [id]);
    await asUser(U.ownerA);
    assertEq(await one(`select status from public.viewing_requests where id = $1`, [id]), "confirmed", "RLS");
  });

  await check("a locked landlord's link shows nothing and takes no requests", async () => {
    await asSuperuser();
    await db.query(`update public.profiles set locked_at = now(), locked_reason = 'kiểm tra' where id = $1`, [U.ownerA]);
    await asAnon();
    const hidden = await one(`select public.get_public_listing($1)`, [slug]);
    await expectError(`select public.request_viewing($1, $2, 'A', '0912000114', now() + interval '1 day', null, true)`, [slug, room], "LISTING_NOT_FOUND");
    await asSuperuser();
    await db.query(`update public.profiles set locked_at = null, locked_reason = null where id = $1`, [U.ownerA]);
    assertEq(hidden, null, "locked = not found");
  });

  await check("the nightly job erases visitor data older than 180 days; clients cannot call it", async () => {
    await asSuperuser();
    const id = await one(`select id from public.viewing_requests order by created_at limit 1`);
    await db.query(`update public.viewing_requests set created_at = now() - interval '181 days' where id = $1`, [id]);
    await asUser(U.ownerA);
    await expectError(`select public.purge_old_viewing_requests()`, [], "permission denied");
    await asSuperuser();
    assertEq(Number(await one(`select public.purge_old_viewing_requests()`)), 1, "one row erased");
  });

  await check("visitor data older than 180 days is erased on the next request; switching the link off closes it", async () => {
    await asSuperuser();
    await db.query(`update public.viewing_requests set created_at = now() - interval '181 days'`);
    await asAnon();
    await ask({ phone: "0912000999" });
    await asSuperuser();
    assertEq(await one(`select count(*) from public.viewing_requests`), 1, "old rows gone");
    await asUser(U.ownerA);
    await db.query(`select public.save_property_listing($1, false, '0900000002', null)`, [ctx.p1]);
    await asAnon();
    assertEq(await one(`select public.get_public_listing($1)`, [slug]), null, "off = not found");
    await expectError(`select public.request_viewing($1, $2, 'A', '0912000113', now() + interval '1 day', null, true)`, [slug, room], "LISTING_NOT_FOUND");
    await asSuperuser();
    await db.query(`delete from public.viewing_requests`);
    await db.query(`delete from public.property_listings`);
    await db.query(`delete from public.rooms where id = $1`, [room]);
  });
}
