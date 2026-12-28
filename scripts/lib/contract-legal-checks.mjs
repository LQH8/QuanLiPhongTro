/**
 * PGlite checks for the contract-legal batch (docs/superpowers/specs/2026-12-25-contract-legal-compliance-design.md).
 * C1 (20261228000100): documents numbered + hashed by the database + immutable; signatures in app / portal / paper;
 * signed_at only once owner + primary renter signed; room capacity; owner address; contract-files storage.
 * Shared fixtures: owner A (property p1 / building b1), owner B, STAFF (p1), renter U.tenant = tenant t1.
 */
export async function runContractLegalChecks(t) {
  const { db, log, one, check, assertEq, expectError, asUser, asSuperuser, U, ctx } = t;
  const s = {};
  const uuid = () => crypto.randomUUID();
  const room = (code, max = 2) =>
    one(
      `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount, max_occupants, area_m2)
       values ($1, $2, $3, $4, 3000000, $5, 20) returning id`,
      [U.ownerA, ctx.p1, ctx.b1, code, max],
    );
  const tenant = (name, phone) =>
    one(`insert into public.tenants (owner_id, full_name, phone, permanent_address) values ($1, $2, $3, 'Hà Nội') returning id`, [U.ownerA, name, phone]);
  const content = (no, kind = "contract", extra = {}) => JSON.stringify({ kind, contractNo: no, title: "HỢP ĐỒNG", sections: [], ...extra });

  log("Contract documents + signatures:");

  await check("a new contract is not 'signed' until someone signs; documents are numbered, hashed by the database", async () => {
    await asUser(U.ownerA);
    s.room = await room("LG1");
    s.c = await one(`select public.create_rental_contract($1, $2, '{}', current_date, current_date + 365, 3000000, 3000000, 5)`, [s.room, ctx.t1]);
    assertEq(await one(`select signed_at from public.rental_contracts where id = $1`, [s.c]), null, "no fake signature");
    assertEq(await one(`select notice_days from public.rental_contracts where id = $1`, [s.c]), 30, "default notice");
    s.no = await one(`select contract_no from public.rental_contracts where id = $1`, [s.c]);
    await expectError(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [s.c, content("HD-KHAC")], "INVALID_INPUT");
    await expectError(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [s.c, content(s.no, "renewal_annex")], "INVALID_INPUT");
    s.d1 = await one(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [s.c, content(s.no)]);
    s.d2 = await one(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [s.c, content(s.no, "contract", { title: "HỢP ĐỒNG v2" })]);
    assertEq(await one(`select version from public.contract_documents where id = $1`, [s.d2]), 2, "second version");
    await asSuperuser();
    assertEq(
      await one(`select content_hash = encode(extensions.digest(content::text, 'sha256'), 'hex') from public.contract_documents where id = $1`, [s.d2]),
      true,
      "hash is sha256 of the stored JSON",
    );
    await asUser(U.ownerA);
    await expectError(`insert into public.contract_documents (owner_id, contract_id, version, kind, content, content_hash) values ($1, $2, 9, 'contract', '{}', repeat('a', 64))`, [U.ownerA, s.c], "permission denied");
    await asUser(U.ownerB);
    await expectError(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [s.c, content(s.no)], "FORBIDDEN");
    assertEq(await one(`select count(*) from public.contract_documents where contract_id = $1`, [s.c]), 0, "other owner sees nothing");
    await asSuperuser();
    await expectError(`update public.contract_documents set content = '{}' where id = $1`, [s.d1], "AUDIT_LOG_IMMUTABLE");
    await expectError(`delete from public.contract_documents where id = $1`, [s.d1], "AUDIT_LOG_IMMUTABLE");
  });

  await check("signatures: landlord in app, renter in portal; old versions, strangers and staff refused; then signed", async () => {
    await asUser(U.ownerA);
    await expectError(`select public.sign_contract_document($1)`, [s.d1], "DOCUMENT_SUPERSEDED");
    await db.query(`select public.sign_contract_document($1)`, [s.d2]);
    await expectError(`select public.sign_contract_document($1)`, [s.d2], "ALREADY_SIGNED");
    assertEq(await one(`select signed_at from public.rental_contracts where id = $1`, [s.c]), null, "owner alone is not enough");
    await asUser(U.staff);
    await expectError(`select public.sign_contract_document($1)`, [s.d2], "FORBIDDEN");
    await asUser(U.ownerB);
    await expectError(`select public.sign_contract_document($1)`, [s.d2], "FORBIDDEN");

    await asUser(U.tenant);
    assertEq(await one(`select count(*) from public.contract_documents where contract_id = $1`, [s.c]), 2, "renter reads own contract documents");
    await db.query(`select public.sign_contract_document($1)`, [s.d2]);
    const sig = await one(`select row_to_json(x) from (select party, method, signer_name, document_hash from public.contract_signatures where document_id = $1 and party = 'tenant') x`, [s.d2]);
    assertEq(sig.method, "portal", "renter signs in the portal");
    assertEq(sig.signer_name, "Trần Thu Hà", "renter's own name");
    assertEq(sig.document_hash, await one(`select content_hash from public.contract_documents where id = $1`, [s.d2]), "hash of what was signed");
    await asUser(U.ownerA);
    assertEq(await one(`select signed_at is not null from public.rental_contracts where id = $1`, [s.c]), true, "fully signed");
    await expectError(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [s.c, content(s.no)], "DOCUMENT_ALREADY_SIGNED");
    await asSuperuser();
    await expectError(`delete from public.contract_signatures where document_id = $1`, [s.d2], "AUDIT_LOG_IMMUTABLE");
  });

  await check("paper signature: recorded by the owner, optional scan inside the contract's folder", async () => {
    await asUser(U.ownerA);
    const r = await room("LG2");
    const tn = await tenant("Phạm Giấy", "0987000901");
    const c = await one(`select public.create_rental_contract($1, $2, '{}', current_date, current_date + 365, 3000000, 0, 5)`, [r, tn]);
    const no = await one(`select contract_no from public.rental_contracts where id = $1`, [c]);
    const d = await one(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [c, content(no)]);
    await expectError(`select public.record_paper_signature($1, 'tenant', null)`, [d], "INVALID_INPUT");
    await expectError(`select public.record_paper_signature($1, 'tenant', $2, $3)`, [d, tn, `${U.ownerA}/${s.c}/${uuid()}.jpg`], "INVALID_INPUT");
    await expectError(`select public.record_paper_signature($1, 'tenant', $2)`, [d, ctx.t2], "INVALID_INPUT");
    const scan = `${U.ownerA}/${c}/${uuid()}.jpg`;
    await db.query(`insert into storage.objects (bucket_id, name) values ('contract-files', $1)`, [scan]);
    await db.query(`select public.record_paper_signature($1, 'tenant', $2, $3)`, [d, tn, scan]);
    await db.query(`select public.record_paper_signature($1, 'owner', null)`, [d]);
    assertEq(await one(`select signed_at is not null from public.rental_contracts where id = $1`, [c]), true, "signed on paper");
    assertEq(await one(`select count(*) from public.contract_signatures where document_id = $1 and method = 'paper'`, [d]), 2, "both on paper");
    await expectError(`insert into storage.objects (bucket_id, name) values ('contract-files', $1)`, [`${U.ownerA}/${uuid()}/${uuid()}.jpg`], "row-level security");
    await asUser(U.ownerB);
    await expectError(`insert into storage.objects (bucket_id, name) values ('contract-files', $1)`, [`${U.ownerA}/${c}/${uuid()}.jpg`], "row-level security");
    assertEq(await one(`select count(*) from storage.objects where bucket_id = 'contract-files' and name = $1`, [scan]), 0, "other owner cannot read the scan");
  });

  await check("a contract marked signed before Homi had documents can be corrected until both really sign", async () => {
    await asUser(U.ownerA);
    const tn = await tenant("Lê Hợp Đồng Cũ", "0987000904");
    const c = await one(`select public.create_rental_contract($1, $2, '{}', current_date, current_date + 365, 3000000, 0, 5)`, [await room("LG4"), tn]);
    const no = await one(`select contract_no from public.rental_contracts where id = $1`, [c]);
    await asSuperuser();
    await db.query(`update public.rental_contracts set signed_at = now() - interval '200 days' where id = $1`, [c]);
    await asUser(U.ownerA);
    await db.query(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [c, content(no)]);
    const d = await one(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [c, content(no, "contract", { title: "v2" })]);
    await db.query(`select public.record_paper_signature($1, 'owner', null)`, [d]);
    await db.query(`select public.record_paper_signature($1, 'tenant', $2)`, [d, tn]);
    await expectError(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [c, content(no)], "DOCUMENT_ALREADY_SIGNED");
  });

  await check("a roommate who moved out cannot read or sign later documents, scans or annexes; keeps the earlier ones", async () => {
    await asSuperuser();
    const saved = await one(`select user_id from public.tenants where id = $1`, [ctx.t1]);
    await db.query(`update public.tenants set user_id = null where id = $1`, [ctx.t1]);
    await asUser(U.ownerA);
    const main = await tenant("Ngô Ở Lại", "0987000905");
    const mate = await tenant("Đỗ Dọn Đi", "0987000906");
    const c = await one(`select public.create_rental_contract($1, $2, $3::uuid[], current_date - 60, current_date + 365, 3000000, 0, 5)`, [await room("LG5"), main, `{${mate}}`]);
    const no = await one(`select contract_no from public.rental_contracts where id = $1`, [c]);
    const before = await one(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [c, content(no)]);
    await asSuperuser();
    await db.query(`update public.tenants set user_id = $2 where id = $1`, [mate, U.tenant]);
    await db.exec(`alter table public.contract_documents disable trigger user`);
    await db.query(`update public.contract_documents set created_at = now() - interval '40 days' where id = $1`, [before]);
    await db.exec(`alter table public.contract_documents enable trigger user`);
    await db.query(`update public.contract_tenants set left_at = current_date - 20 where contract_id = $1 and tenant_id = $2`, [c, mate]);
    await asUser(U.ownerA);
    const after = await one(`select public.issue_contract_document($1, 'contract', $2::jsonb)`, [c, content(no, "contract", { title: "v2" })]);
    const scan = `${U.ownerA}/${c}/${uuid()}.jpg`;
    await db.query(`insert into storage.objects (bucket_id, name) values ('contract-files', $1)`, [scan]);
    await db.query(`select public.record_paper_signature($1, 'tenant', $2, $3)`, [after, main, scan]);
    await expectError(`select public.record_paper_signature($1, 'tenant', $2)`, [after, mate], "INVALID_INPUT");
    await db.query(`select public.propose_contract_amendment($1, current_date + 500, null, null, null)`, [c]);
    await asUser(U.tenant);
    await expectError(`select public.sign_contract_document($1)`, [after], "FORBIDDEN");
    assertEq(await one(`select count(*) from public.contract_documents where id = $1`, [after]), 0, "later document hidden");
    assertEq(await one(`select count(*) from public.contract_signatures where document_id = $1`, [after]), 0, "later signatures hidden");
    assertEq(await one(`select count(*) from storage.objects where bucket_id = 'contract-files' and name = $1`, [scan]), 0, "later scan hidden");
    assertEq(await one(`select count(*) from public.contract_amendments where contract_id = $1`, [c]), 0, "annex hidden");
    assertEq(await one(`select count(*) from public.contract_documents where id = $1`, [before]), 1, "document from their stay still readable");
    await asSuperuser();
    await db.query(`update public.tenants set user_id = null where id = $1`, [mate]);
    await db.query(`update public.tenants set user_id = $2 where id = $1`, [ctx.t1, saved]);
  });

  await check("room capacity: never more renters on a contract than the room allows", async () => {
    await asUser(U.ownerA);
    const r = await room("LG3", 1);
    const a = await tenant("Một Người", "0987000902");
    const b = await tenant("Hai Người", "0987000903");
    await expectError(`select public.create_rental_contract($1, $2, $3::uuid[], current_date, current_date + 365, 3000000, 0, 5)`, [r, a, `{${b}}`], "ROOM_FULL");
    const c = await one(`select public.create_rental_contract($1, $2, '{}', current_date, current_date + 365, 3000000, 0, 5)`, [r, a]);
    await expectError(`select public.add_contract_tenant($1, $2, current_date)`, [c, b], "ROOM_FULL");
  });

  await check("profiles: an owner sets their own address for the contract, nobody else's", async () => {
    await asUser(U.ownerA);
    assertEq((await db.query(`update public.profiles set address = '12 Xuân Thủy, Hà Nội' where id = $1`, [U.ownerA])).affectedRows, 1, "own row");
    assertEq((await db.query(`update public.profiles set address = 'x' where id = $1`, [U.ownerB])).affectedRows, 0, "other owner's row");
  });
}
