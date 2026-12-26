/**
 * PGlite checks for C3 of the contract-legal batch (20261228000300): consent records for the CCCD data
 * (Luật Bảo vệ dữ liệu cá nhân 91/2025 Đ.9: recorded, purpose-bound, withdrawable), residence registration dates
 * (Luật Cư trú Đ.27–28) and the fire-safety checklist per property.
 * Shared fixtures: owner A (property p1), owner B, STAFF (p1), renter U.tenant = tenant t1.
 */
export async function runConsentResidenceChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, U, ctx } = t;
  const hash = "a".repeat(64);

  log("Consent records + residence + fire safety:");

  await check("owner entering a CCCD with the paper consent records it (channel paper, purpose fixed)", async () => {
    await asUser(U.ownerA);
    const id = await one(
      `insert into public.tenants (owner_id, full_name, phone, id_number_hash, id_number_last4, id_consent_at)
       values ($1, 'Đồng Ý Giấy', '0987000801', $2, '1234', now()) returning id`,
      [U.ownerA, hash],
    );
    const rec = await one(
      `select row_to_json(x) from (select channel, purpose, withdrawn_at from public.consent_records where tenant_id = $1) x`,
      [id],
    );
    assertEq(rec.channel, "paper", "owner-entered consent = paper");
    assertEq(rec.purpose, "identity_contract", "purpose");
    assertEq(rec.withdrawn_at, null, "active");
    await expectError(`insert into public.consent_records (owner_id, tenant_id, purpose, channel) values ($1, $2, 'identity_contract', 'paper')`, [U.ownerA, id], "permission denied");
    await asUser(U.ownerB);
    assertEq(await one(`select count(*) from public.consent_records where tenant_id = $1`, [id]), 0, "other owner sees nothing");
  });

  await check("the renter grants consent in the portal and withdraws it: CCCD hash and last 4 digits are erased", async () => {
    await asUser(U.tenant);
    await db.query(`select public.grant_my_id_consent()`);
    assertEq(
      await one(`select count(*) from public.consent_records where tenant_id = $1 and channel = 'portal' and withdrawn_at is null`, [ctx.t1]),
      1,
      "portal consent recorded",
    );
    await db.query(`select public.grant_my_id_consent()`); // idempotent
    assertEq(await one(`select count(*) from public.consent_records where tenant_id = $1 and channel = 'portal' and withdrawn_at is null`, [ctx.t1]), 1, "once");
    await asUser(U.ownerA);
    await db.query(`update public.tenants set id_number_hash = $2, id_number_last4 = '9876' where id = $1`, [ctx.t1, hash]);
    await asUser(U.tenant);
    await db.query(`select public.withdraw_my_id_consent()`);
    await asUser(U.ownerA);
    const row = await one(`select row_to_json(x) from (select id_number_hash, id_number_last4, id_consent_at from public.tenants where id = $1) x`, [ctx.t1]);
    assertEq(row.id_number_hash, null, "hash erased");
    assertEq(row.id_number_last4, null, "last 4 erased");
    assertEq(row.id_consent_at, null, "consent cleared");
    assertEq(await one(`select count(*) from public.consent_records where tenant_id = $1 and withdrawn_at is null`, [ctx.t1]), 0, "all withdrawn");
    assertEq(
      await one(`select count(*) from public.notifications where recipient_user_id = $1 and type = 'consent_withdrawn'`, [U.ownerA]),
      1,
      "owner told to delete CCCD photos",
    );
    await asUser(U.ownerB);
    await expectError(`select public.withdraw_my_id_consent()`, [], "FORBIDDEN");
  });

  await check("residence registration dates: owner records them, expiry after registration", async () => {
    await asUser(U.ownerA);
    await db.query(`update public.tenants set residence_registered_on = current_date - 10, residence_expires_on = current_date + 355 where id = $1`, [ctx.t1]);
    await expectError(`update public.tenants set residence_expires_on = current_date - 20 where id = $1`, [ctx.t1], "check");
    await asUser(U.tenant);
    await db.query(`update public.tenants set residence_registered_on = current_date where id = $1`, [ctx.t1]); // RLS: 0 rows
    await asUser(U.ownerA);
    assertEq(await one(`select residence_registered_on = current_date - 10 from public.tenants where id = $1`, [ctx.t1]), true, "renter cannot change it");
  });

  await check("fire-safety checklist is an object on the property, editable by its owner only", async () => {
    await asUser(U.ownerA);
    await db.query(`update public.properties set fire_safety_checklist = '{"extinguisher": true, "checkedOn": "2026-12-01"}'::jsonb where id = $1`, [ctx.p1]);
    assertEq(await one(`select fire_safety_checklist ->> 'extinguisher' from public.properties where id = $1`, [ctx.p1]), "true", "saved");
    await expectError(`update public.properties set fire_safety_checklist = '[]'::jsonb where id = $1`, [ctx.p1], "check");
    await asUser(U.ownerB);
    await db.query(`update public.properties set fire_safety_checklist = '{}'::jsonb where id = $1`, [ctx.p1]);
    await asUser(U.ownerA);
    assertEq(await one(`select fire_safety_checklist ->> 'extinguisher' from public.properties where id = $1`, [ctx.p1]), "true", "other owner changed nothing (RLS)");
  });
}
