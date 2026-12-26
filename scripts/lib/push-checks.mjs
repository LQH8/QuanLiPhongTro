/** PGlite checks for 20270101000100 (push devices, queue, claim / finish). Own people. No pg_net here: the wake-up is a no-op. */
export async function runPushChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asAnon, asSuperuser, asServiceRole } = t;
  log("Push notifications:");
  const u = (n) => `f${n}000000-0000-4000-8000-0000000000f${n}`;
  const [owner, renter] = [u(1), u(2)];
  const KEY = "B".repeat(87);
  const AUTH = "a".repeat(22);
  const ep = (n) => `https://fcm.googleapis.com/fcm/send/device-${n}`;
  await asSuperuser();
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
     ($1, 'owner.p@test.vn', '{"full_name":"Chủ P","account_type":"OWNER"}', now()),
     ($2, 'renter.p@test.vn', '{"full_name":"Thuê P","account_type":"TENANT"}', now())`,
    [owner, renter],
  );
  const save = (endpoint) => one(`select public.save_push_subscription($1, $2, $3)`, [endpoint, KEY, AUTH]);
  const notify = async (to, title = "Có hóa đơn mới") => {
    await asSuperuser();
    return one(`insert into public.notifications (owner_id, recipient_user_id, type, title, body, status) values ($1, $2, 'invoice_issued', $3, 'Nội dung', 'sent') returning id`, [owner, to, title]);
  };
  const queued = async () => {
    await asSuperuser();
    return Number(await one(`select count(*) from private.push_queue`));
  };
  const claim = async () => {
    await asServiceRole();
    return (await db.query(`select * from public.claim_push_batch(50)`)).rows;
  };

  await check("push device: only real push services; own rows only; keys are not readable", async () => {
    await asUser(renter);
    await save(ep(1));
    for (const bad of ["http://fcm.googleapis.com/x", "https://169.254.169.254/latest", "https://evil.test/fcm.googleapis.com/", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com@evil.test/x", "https://fcm.googleapis.com:8443/x"]) {
      await expectError(`select public.save_push_subscription($1, $2, $3)`, [bad, KEY, AUTH], "push_subscriptions_endpoint_check");
    }
    for (const good of ["https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/abc", "https://wns2-sg2p.notify.windows.com/w/?token=abc"]) await save(good);
    assertEq(await one(`select count(*) from public.push_subscriptions`), 4, "own devices");
    await expectError(`select auth from public.push_subscriptions`, [], "permission denied");
    await expectError(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)`, [owner, ep(9), KEY, AUTH], "permission denied");
    await asUser(owner);
    assertEq(await one(`select count(*) from public.push_subscriptions`), 0, "someone else's devices");
    await db.query(`delete from public.push_subscriptions`);
    await asUser(renter);
    assertEq(await one(`select count(*) from public.push_subscriptions`), 4, "not deleted by someone else");
    await db.query(`delete from public.push_subscriptions where endpoint <> $1`, [ep(1)]);
    await asAnon();
    await expectError(`select public.save_push_subscription($1, $2, $3)`, [ep(2), KEY, AUTH], "permission denied");
  });

  await check("push device: a shared browser moves to the new person; at most 10 devices", async () => {
    await asUser(owner);
    await save(ep(1));
    await asUser(renter);
    assertEq(await one(`select count(*) from public.push_subscriptions`), 0, "previous person");
    for (let i = 1; i <= 12; i++) await save(ep(i));
    assertEq(await one(`select count(*) from public.push_subscriptions`), 10, "cap");
    assertEq(await one(`select count(*) from public.push_subscriptions where endpoint = $1`, [ep(12)]), 1, "newest kept");
    await db.query(`delete from public.push_subscriptions where endpoint <> $1`, [ep(12)]);
  });

  await check("push queue: only recipients with a device; claimed once; finish removes it and the dead device", async () => {
    await notify(owner);
    assertEq(await queued(), 0, "no device");
    const id = await notify(renter);
    assertEq(await queued(), 1, "queued");
    const [row, ...rest] = await claim();
    assertEq(rest.length, 0, "one row");
    assertEq(row.notification_id, id, "id");
    assertEq(row.devices[0].endpoint, ep(12), "device");
    assertEq((await claim()).length, 0, "hidden while claimed");
    await db.query(`select public.finish_push_batch($1, $2)`, [[id], [row.devices[0].id]]);
    assertEq(await queued(), 0, "finished");
    assertEq(await one(`select count(*) from public.push_subscriptions where user_id = $1`, [renter]), 0, "dead device");
  });

  await check("push queue: retried after 5 minutes, 3 times at most; read, old and locked are dropped", async () => {
    await asUser(renter);
    await save(ep(1));
    await notify(renter);
    const later = async () => {
      await asSuperuser();
      await db.query(`update private.push_queue set claimed_at = now() - interval '6 minutes'`);
    };
    for (let i = 1; i <= 3; i++) {
      assertEq((await claim()).length, 1, `try ${i}`);
      await later();
    }
    assertEq((await claim()).length, 0, "given up");
    assertEq(await queued(), 0, "removed");

    const read = await notify(renter);
    await db.query(`update public.notifications set read_at = now() where id = $1`, [read]);
    const old = await notify(renter);
    await db.query(`update private.push_queue set created_at = now() - interval '25 hours' where notification_id = $1`, [old]);
    assertEq((await claim()).length, 0, "read or old");
    await notify(renter);
    await db.query(`update public.profiles set locked_at = now(), locked_reason = 'Kiểm thử', locked_by = $2 where id = $1`, [renter, owner]);
    assertEq((await claim()).length, 0, "locked");
    await asSuperuser();
    await db.query(`update public.profiles set locked_at = null, locked_reason = null, locked_by = null where id = $1`, [renter]);
    assertEq(await queued(), 0, "all dropped");
  });

  await check("push app: Expo tokens have no keys; receipts are handed out once, after 15 minutes", async () => {
    const token = "ExponentPushToken[abcdefghij_KLMNOP-12345]";
    await asUser(renter);
    await one(`select public.save_push_subscription($1, null, null)`, [token]);
    for (const [endpoint, key] of [["ExponentPushToken[short]", null], [`${token}x`, null], [token, KEY], [ep(20), null], ["https://exp.host/ExponentPushToken[abcdefghij]", null]]) {
      await expectError(`select public.save_push_subscription($1, $2, $3)`, [endpoint, key, key && AUTH], "push_subscriptions_endpoint_check");
    }
    await expectError(`select public.save_push_tickets('[]')`, [], "permission denied");
    await expectError(`select * from public.take_push_tickets()`, [], "permission denied");
    const device = await one(`select id from public.push_subscriptions where endpoint = $1`, [token]);
    const take = async () => {
      await asServiceRole();
      return (await db.query(`select * from public.take_push_tickets()`)).rows;
    };
    await asServiceRole();
    await db.query(`select public.save_push_tickets($1)`, [JSON.stringify([{ ticket: "t-1", device }, { ticket: "t-2", device: u(9) }])]);
    assertEq((await take()).length, 0, "too early");
    await asSuperuser();
    await db.query(`update private.push_tickets set created_at = now() - interval '16 minutes'`);
    assertEq(JSON.stringify(await take()), JSON.stringify([{ ticket_id: "t-1", device_id: device }]), "ready");
    assertEq((await take()).length, 0, "once");
    await asUser(renter);
    await db.query(`delete from public.push_subscriptions where endpoint = $1`, [token]);
  });

  await check("push: a broken queue never undoes the notification; clients cannot reach queue functions", async () => {
    await asSuperuser();
    await db.query(`alter table private.push_queue rename to push_queue_off`);
    const id = await notify(renter, "Vẫn phải lưu");
    assertEq(await one(`select count(*) from public.notifications where id = $1`, [id]), 1, "saved");
    await db.query(`alter table private.push_queue_off rename to push_queue`);
    await asUser(renter);
    await expectError(`select * from public.claim_push_batch(1)`, [], "permission denied");
    await expectError(`select public.finish_push_batch('{}', '{}')`, [], "permission denied");
    await expectError(`select * from private.push_queue`, [], "permission denied");
  });
}
