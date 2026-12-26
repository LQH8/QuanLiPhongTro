/**
 * PGlite checks for 20261226000200_ai_usage_quota: usage recording, the monthly plan quota, and no client writes.
 * Owner A is on the pro plan (500/month); owner B has no subscription, so the free plan (20/month) applies.
 */
export async function runAiUsageChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, U } = t;

  log("AI usage + plan quota:");

  await check("record_ai_usage counts owner + staff together, tokens on the assistant row, content never stored", async () => {
    await asUser(U.ownerA);
    assertEq(await one(`select (public.ai_quota_status($1))->>'used'`, [U.ownerA]), "0", "starts at 0");
    assertEq(await one(`select (public.ai_quota_status($1))->>'quota'`, [U.ownerA]), "500", "pro quota");
    assertEq(await one(`select public.record_ai_usage($1, 1200, 300)`, [U.ownerA]), 1, "owner question");
    assertEq(await one(`select public.record_ai_usage($1, 900, 0, false)`, [U.ownerA]), 2, "billed but unanswered");
    await asUser(U.staff);
    assertEq(await one(`select public.record_ai_usage($1, 500, 100)`, [U.ownerA]), 3, "staff question counts for owner A");
    await asUser(U.ownerA);
    assertEq(await one(`select count(*) from public.ai_conversations where user_id = $1`, [U.ownerA]), 1, "one conversation per month");
    assertEq(await one(`select count(*) from public.ai_messages where role = 'assistant'`), 1, "owner sees only own messages");
    assertEq(await one(`select coalesce(sum(tokens_in), 0) from public.ai_messages`), 2100, "tokens recorded");
    assertEq(await one(`select count(*) from public.ai_messages where content <> ''`), 0, "no content stored");
    assertEq(await one(`select (public.ai_quota_status($1))->>'used'`, [U.ownerA]), "3", "status sees staff usage too");
    await expectError(`select public.record_ai_usage($1, -1, 0)`, [U.ownerA], "INVALID_INPUT");
  });

  await check("quota: last month does not count; free plan stops at 20; other owners and tenants are refused", async () => {
    await asSuperuser();
    const conv = await one(
      `insert into public.ai_conversations (owner_id, user_id, created_at) values ($1, $1, now() - interval '40 days') returning id`,
      [U.ownerB],
    );
    await db.query(
      `insert into public.ai_messages (owner_id, conversation_id, role, content, created_at)
       select $1, $2, 'user', '', now() - interval '40 days' from generate_series(1, 30)`,
      [U.ownerB, conv],
    );
    await asUser(U.ownerB);
    assertEq(await one(`select (public.ai_quota_status($1))->>'used'`, [U.ownerB]), "0", "previous month ignored");
    for (let i = 0; i < 19; i++) await db.query(`select public.record_ai_usage($1, 10, 10)`, [U.ownerB]);
    assertEq(await one(`select (public.ai_quota_status($1))->>'allowed'`, [U.ownerB]), "true", "19 of 20");
    await db.query(`select public.record_ai_usage($1, 10, 10)`, [U.ownerB]);
    assertEq(await one(`select (public.ai_quota_status($1))->>'allowed'`, [U.ownerB]), "false", "20 of 20 → blocked");
    assertEq(await one(`select (public.ai_quota_status($1))->>'quota'`, [U.ownerB]), "20", "free quota");

    await expectError(`select public.ai_quota_status($1)`, [U.ownerA], "FORBIDDEN");
    await expectError(`select public.record_ai_usage($1, 1, 1)`, [U.ownerA], "FORBIDDEN");
    await asUser(U.tenant);
    await expectError(`select public.ai_quota_status($1)`, [U.ownerA], "FORBIDDEN");
  });

  await check("no direct writes: deleting history cannot reset the month's count", async () => {
    await asUser(U.ownerA);
    const conv = await one(`select id from public.ai_conversations where user_id = $1`, [U.ownerA]);
    await expectError(`delete from public.ai_conversations where id = $1`, [conv], "permission denied");
    await expectError(`delete from public.ai_messages where conversation_id = $1`, [conv], "permission denied");
    await expectError(
      `insert into public.ai_messages (owner_id, conversation_id, role, content) values ($1, $2, 'user', 'x')`,
      [U.ownerA, conv],
      "permission denied",
    );
    await expectError(`update public.ai_conversations set created_at = now() - interval '90 days' where id = $1`, [conv], "permission denied");
    assertEq(await one(`select (public.ai_quota_status($1))->>'used'`, [U.ownerA]), "3", "count unchanged");
  });
}
