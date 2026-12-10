#!/usr/bin/env node
/**
 * SmartHost AI — database attack suite (red team, phase 1). Runs entirely in PGlite (no network, no real data).
 *
 * Applies every migration in backend/supabase/migrations on the minimal Supabase shim, builds fixtures for
 * Owner A (pro), Owner B (free), Owner C (pro, the attacker), Tenant A/B/C, Staff of A (property P1 only),
 * Manager of A, a Super admin and an outsider, then plays each attack as the real Postgres role
 * (`authenticated` + request.jwt.claims, exactly what PostgREST does).
 *
 *   PASS  = the attack was blocked (secure behaviour)
 *   VULN  = the attack worked → the finding (SEC-xxx) is still open
 *   INFO  = observation only (not reachable over the API, or design note) — never fails the run
 *
 * Usage:  node tests/security/db-attacks.mjs        exit 1 while any VULN remains (regression gate).
 *
 * Limits: PGlite is a single session (no true concurrency → race tests are NOT TESTED here), there is no PostgREST
 * (exposed-schema / column-grant behaviour over HTTP is BLOCKED until a Supabase project exists) and
 * `session_user` is always `postgres` in this shim.
 */
import path from "node:path";
import { createDb, migrationFiles, migrationsDir, readSql, sessions, SHIM } from "./lib/pglite-supabase.mjs";

const db = createDb();
const { asSuperuser, asUser, asAnon } = sessions(db);
const results = [];
const out = (s) => process.stdout.write(`${s}\n`);

async function one(sql, params = []) {
  const r = await db.query(sql, params);
  return r.rows[0] ? Object.values(r.rows[0])[0] : undefined;
}
async function tryQuery(sql, params = []) {
  try {
    const r = await db.query(sql, params);
    return { ok: true, rows: r.rows, affected: r.affectedRows ?? r.rows.length };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
/** expect the statement to be refused (error) or to touch zero rows */
async function blocked(sql, params = []) {
  const r = await tryQuery(sql, params);
  if (!r.ok) return { blocked: true, detail: r.error.split("\n")[0].slice(0, 90) };
  const n = r.affected ?? 0;
  const first = r.rows?.[0] ? Object.values(r.rows[0])[0] : undefined;
  // count(*) style probes return one row with a number
  if (r.rows?.length === 1 && Object.keys(r.rows[0]).length === 1 && typeof first !== "object" && /^\d+$/.test(String(first))) {
    return { blocked: Number(first) === 0, detail: `count=${first}` };
  }
  return { blocked: n === 0, detail: `rows=${n}` };
}
async function attack(id, title, fn, { sec = null, kind = "attack" } = {}) {
  try {
    const r = await fn();
    const status = kind === "info" ? "INFO" : r.blocked ? "PASS" : "VULN";
    results.push({ id, title, status, sec, detail: r.detail ?? "" });
    out(`${status.padEnd(4)} ${id.padEnd(5)} ${title}${sec ? ` [${sec}]` : ""} — ${r.detail ?? ""}`);
  } catch (e) {
    results.push({ id, title, status: "ERROR", sec, detail: e.message });
    out(`ERR  ${id.padEnd(5)} ${title} — ${e.message.split("\n")[0]}`);
  }
}

// ── setup ───────────────────────────────────────────────────────────────────
out("SmartHost AI — DB attack suite (PGlite)\n");
await db.exec(SHIM);
for (const f of await migrationFiles()) {
  try {
    await db.exec(await readSql(path.join(migrationsDir, f)));
  } catch (e) {
    out(`cannot apply ${f}: ${e.message}`);
    process.exit(2);
  }
}

const U = {
  ownerA: "a1000000-0000-4000-8000-00000000000a",
  ownerB: "b1000000-0000-4000-8000-00000000000b",
  ownerC: "c1000000-0000-4000-8000-00000000000c",
  tenantA: "a2000000-0000-4000-8000-0000000000aa",
  tenantB: "b2000000-0000-4000-8000-0000000000bb",
  tenantC: "c2000000-0000-4000-8000-0000000000cc",
  staffA: "a3000000-0000-4000-8000-00000000005a",
  managerA: "a4000000-0000-4000-8000-00000000004a",
  admin: "f0000000-0000-4000-8000-0000000000ad",
  outsider: "e0000000-0000-4000-8000-0000000000e0",
};
await asSuperuser();
const users = [
  [U.ownerA, "owner.a@test.local", "OWNER"], [U.ownerB, "owner.b@test.local", "OWNER"], [U.ownerC, "owner.c@test.local", "OWNER"],
  [U.tenantA, "tenant.a@test.local", "TENANT"], [U.tenantB, "tenant.b@test.local", "TENANT"], [U.tenantC, "tenant.c@test.local", "TENANT"],
  [U.staffA, "staff.a@test.local", ""], [U.managerA, "manager.a@test.local", ""], [U.admin, "admin@test.local", ""],
  [U.outsider, "outsider@test.local", ""],
];
for (const [id, email, type] of users) {
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, now())`,
    [id, email, JSON.stringify({ full_name: email.split("@")[0], account_type: type })],
  );
}
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'SUPER_ADMIN')`, [U.admin]);
for (const o of [U.ownerA, U.ownerC]) {
  await db.query(
    `insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
     select $1, id, 'active', now(), now() + interval '30 days' from public.subscription_plans where code = 'pro'`,
    [o],
  );
}

const X = {};
const period = await one(`select date_trunc('month', current_date)::date::text`);
const items = (rent) => JSON.stringify([{ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: rent, amount: rent }]);

// Owner A inventory (as owner A, through the real functions)
await asUser(U.ownerA);
X.p1 = await one(`insert into public.properties (owner_id, name, address, province) values ($1,'P1','1 A','HN') returning id`, [U.ownerA]);
X.p2 = await one(`insert into public.properties (owner_id, name, address, province) values ($1,'P2','2 A','HCM') returning id`, [U.ownerA]);
X.b1 = await one(`select public.create_building_with_floors($1,'B1','B1',2)`, [X.p1]);
X.b2 = await one(`select public.create_building_with_floors($1,'B2','B2',1)`, [X.p2]);
const room = async (p, b, code, owner = U.ownerA) =>
  one(`insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1,$2,$3,$4,3000000) returning id`, [owner, p, b, code]);
X.r1 = await room(X.p1, X.b1, "R1");
X.r2 = await room(X.p1, X.b1, "R2");
X.r3 = await room(X.p2, X.b2, "R3");
const tenant = async (name, owner = U.ownerA) =>
  one(`insert into public.tenants (owner_id, full_name, phone, id_number_last4) values ($1,$2,'0900000000','1234') returning id`, [owner, name]);
X.tA = await tenant("Tenant A");
X.tB = await tenant("Tenant B");
X.t3 = await tenant("Tenant P2 (no login)");
X.c1 = await one(`select public.create_rental_contract($1,$2,'{}',current_date-30,current_date+300,3000000,0,5)`, [X.r1, X.tA]);
X.c2 = await one(`select public.create_rental_contract($1,$2,'{}',current_date-30,current_date+300,3000000,0,5)`, [X.r2, X.tB]);
X.c3 = await one(`select public.create_rental_contract($1,$2,'{}',current_date-30,current_date+300,3000000,0,5)`, [X.r3, X.t3]);
for (const c of ["c1", "c2", "c3"]) {
  X[`inv_${c}`] = (await one(`select public.create_invoice_with_items($1,$2::date,$3::jsonb)`, [X[c], period, items(3000000)])).invoice_id;
  await db.query(`select public.issue_invoice($1, current_date + 5)`, [X[`inv_${c}`]]);
}
// portal access = invitation by the owner + explicit acceptance by the renter (SEC-002 remediation)
X.invTA = await one(`select public.invite_tenant_account($1,'tenant.a@test.local')`, [X.tA]);
X.invTB = await one(`select public.invite_tenant_account($1,'tenant.b@test.local')`, [X.tB]);
await asUser(U.tenantA);
await db.query(`select public.accept_tenant_invitation($1)`, [X.invTA]);
await asUser(U.tenantB);
await db.query(`select public.accept_tenant_invitation($1)`, [X.invTB]);
await asUser(U.ownerA);
X.payA = await one(`select (public.apply_payment($1, 1000000, 'cash', now(), null, 'seed-key')).id`, [X.inv_c1]);

// Owner C (attacker, pro plan) inventory
await asUser(U.ownerC);
X.pc = await one(`insert into public.properties (owner_id, name, address, province) values ($1,'PC','9 C','HN') returning id`, [U.ownerC]);
X.bc = await one(`select public.create_building_with_floors($1,'BC','BC',1)`, [X.pc]);
X.rc = await room(X.pc, X.bc, "RC", U.ownerC);
X.tc = await tenant("Fake renter", U.ownerC);

// Owner B (free plan) has one property
await asUser(U.ownerB);
X.pb = await one(`insert into public.properties (owner_id, name, address, province) values ($1,'PB','5 B','DN') returning id`, [U.ownerB]);

// Employees of A (accepted invitations), storage objects, as superuser
await asSuperuser();
X.empStaff = await one(
  `insert into public.employees (owner_id, user_id, full_name, email, role, status, joined_at) values ($1,$2,'Staff A','staff.a@test.local','STAFF','active',now()) returning id`,
  [U.ownerA, U.staffA],
);
await db.query(`insert into public.employee_assignments (owner_id, employee_id, property_id) values ($1,$2,$3)`, [U.ownerA, X.empStaff, X.p1]);
X.empMgr = await one(
  `insert into public.employees (owner_id, user_id, full_name, email, role, status, joined_at) values ($1,$2,'Manager A','manager.a@test.local','MANAGER','active',now() - interval '1 year') returning id`,
  [U.ownerA, U.managerA],
);
await db.query(`insert into public.user_roles (user_id, role) values ($1,'STAFF'),($2,'MANAGER')`, [U.staffA, U.managerA]);
await db.query(`insert into storage.objects (bucket_id, name) values ('maintenance-photos', $1), ('tenant-documents', $2), ('verification-documents', $3)`, [
  `${U.ownerA}/${X.r2}/bathroom-of-tenant-b.jpg` /* {owner}/{room}/{file} */,
  `${U.ownerA}/tenants/${X.tB}/cccd-front.jpg`,
  `${U.ownerA}/verification/business-license.pdf`,
]);

const PUBLIC_TABLES = (await db.query(`select tablename from pg_tables where schemaname='public' order by 1`)).rows.map((r) => r.tablename);
const PUBLIC_FUNCS = (
  await db.query(
    `select p.proname, pg_get_function_identity_arguments(p.oid) args from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.prokind='f' order by 1`,
  )
).rows;

// ── A. anonymous ────────────────────────────────────────────────────────────
out("— A. Anonymous (anon key, no login)");
await asAnon();
await attack("A01", "anon reads business tables (all except active plans)", async () => {
  const leaked = [];
  for (const t of PUBLIC_TABLES.filter((t) => t !== "subscription_plans")) {
    const r = await tryQuery(`select count(*)::int n from public.${t}`);
    if (r.ok && r.rows[0].n > 0) leaked.push(`${t}=${r.rows[0].n}`);
  }
  return { blocked: leaked.length === 0, detail: leaked.join(", ") || `${PUBLIC_TABLES.length - 1} tables: 0 rows / denied` };
});
await attack("A02", "anon executes public functions", async () => {
  const callable = [];
  for (const f of PUBLIC_FUNCS) {
    const r = await tryQuery(`select has_function_privilege('anon', 'public.${f.proname}(${f.args})', 'execute') ok`);
    if (r.ok && r.rows[0].ok) callable.push(f.proname);
  }
  return { blocked: callable.length === 0, detail: callable.join(", ") || `${PUBLIC_FUNCS.length} functions: no EXECUTE for anon` };
});
await attack("A03", "anon reads private storage objects", async () => blocked(`select count(*) from storage.objects`));

// ── B. cross-owner (BOLA / IDOR) ────────────────────────────────────────────
out("— B. Owner B attacks Owner A");
await asUser(U.ownerB);
await attack("B01", "owner B reads any of owner A's rows (every table)", async () => {
  const leaked = [];
  for (const t of PUBLIC_TABLES) {
    if (t === "subscription_plans" || t === "profiles" || t === "user_roles") continue;
    // owner B legitimately owns its own property PB; count only rows that belong to owner A
    const a = await one(`select count(*)::int from public.${t} t where to_jsonb(t) ->> 'owner_id' = $1`, [U.ownerA]).catch(() => 0);
    if (a > 0) leaked.push(`${t}=${a}`);
  }
  return { blocked: leaked.length === 0, detail: leaked.join(", ") || "0 rows of owner A visible" };
});
await attack("B02", "owner B updates owner A's room price (IDOR by id)", async () => blocked(`update public.rooms set base_rent_amount = 1 where id = $1`, [X.r1]));
await attack("B03", "owner B updates owner A's tenant (PII)", async () => blocked(`update public.tenants set phone = '0999999999' where id = $1`, [X.tA]));
await attack("B04", "owner B inserts a property under owner A's owner_id", async () =>
  blocked(`insert into public.properties (owner_id, name, address, province) values ($1,'x','x','x')`, [U.ownerA]));
await attack("B05", "owner B moves own property to owner A (owner_id tampering)", async () =>
  blocked(`update public.properties set owner_id = $1 where id = $2`, [U.ownerA, X.pb]));
for (const [id, title, sql, params] of [
  ["B06", "owner B apply_payment on A's invoice", `select public.apply_payment($1, 1000, 'cash')`, [X.inv_c1]],
  ["B07", "owner B void_invoice on A's invoice", `select public.void_invoice($1, 'x')`, [X.inv_c2]],
  ["B08", "owner B reverse_payment on A's payment", `select public.reverse_payment($1, 'x')`, [X.payA]],
  ["B09", "owner B terminate_rental_contract of A", `select public.terminate_rental_contract($1, current_date, 'x')`, [X.c1]],
  ["B10", "owner B create_rental_contract on A's room", `select public.create_rental_contract($1,$2,'{}',current_date+400,current_date+500,1,0,5)`, [X.r1, X.tA]],
  ["B11", "owner B create_invoice_with_items on A's contract", `select public.create_invoice_with_items($1, (current_date + 60)::date, $2::jsonb)`, [X.c1, items(1)]],
  ["B12", "owner B create_maintenance_request on A's room", `select public.create_maintenance_request($1,'x','y','other')`, [X.r1]],
  ["B13", "owner B link_tenant_account on A's tenant", `select public.link_tenant_account($1,'owner.b@test.local')`, [X.tA]],
]) {
  await attack(id, title, async () => blocked(sql, params));
}

// ── C. mass assignment / self escalation ───────────────────────────────────
out("— C. Mass assignment & privilege escalation");
await asUser(U.ownerA);
await attack("C01", "owner sets invoice paid_amount directly", async () => blocked(`update public.invoices set paid_amount = total_amount where id = $1`, [X.inv_c2]));
await attack("C02", "owner inserts a confirmed payment directly", async () =>
  blocked(`insert into public.payments (owner_id, invoice_id, amount, method) values ($1,$2,3000000,'cash')`, [U.ownerA, X.inv_c2]));
await attack("C03", "owner grants self SUPER_ADMIN (user_roles insert)", async () =>
  blocked(`insert into public.user_roles (user_id, role) values ($1,'SUPER_ADMIN')`, [U.ownerA]));
await attack("C04", "owner self-approves owner verification", async () =>
  blocked(`insert into public.owner_verifications (owner_id, status, document_paths) values ($1,'approved','{}')`, [U.ownerA]));
await attack("C05", "owner calls review_owner_verification (admin RPC)", async () =>
  blocked(`select public.review_owner_verification(gen_random_uuid(),'approved')`));
await attack("C06", "owner calls admin_list_owners / admin_platform_overview", async () => {
  const a = await blocked(`select count(*) from public.admin_list_owners()`);
  const b = await blocked(`select public.admin_platform_overview()`);
  return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
});
await attack("C07", "owner rewrites / deletes audit log", async () => {
  const a = await blocked(`update public.audit_logs set action = 'x'`);
  const b = await blocked(`delete from public.audit_logs`);
  return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
});
await attack("C08", "authenticated user runs mark_overdue_invoices (backend job)", async () => blocked(`select public.mark_overdue_invoices()`));
await attack("C09", "owner upgrades own plan (subscriptions write)", async () =>
  blocked(`update public.subscriptions set plan_id = (select id from public.subscription_plans where code='business') where owner_id = $1`, [U.ownerA]));
await asUser(U.managerA);
await attack("C10", "MANAGER promotes self (employees.role / owner-only table)", async () =>
  blocked(`update public.employees set role = 'MANAGER', status = 'active' where user_id = $1`, [U.managerA]));
await attack("C11", "MANAGER invites employees (OWNER-only)", async () =>
  blocked(`insert into public.employees (owner_id, full_name, email, role, status) values ($1,'x','x@test.local','MANAGER','invited')`, [U.ownerA]));
await asUser(U.staffA);
await attack("C12", "STAFF grants self MANAGER", async () => blocked(`update public.employees set role = 'MANAGER' where user_id = $1`, [U.staffA]));

// ── D. staff scoping ───────────────────────────────────────────────────────
out("— D. STAFF limited to assigned property P1");
await attack("D01", "STAFF reads rooms / invoices / readings of P2", async () => {
  const r = await one(`select count(*)::int from public.rooms where property_id = $1`, [X.p2]);
  const i = await one(`select count(*)::int from public.invoices where room_id = $1`, [X.r3]);
  return { blocked: r === 0 && i === 0, detail: `rooms(P2)=${r} invoices(R3)=${i}` };
});
await attack("D02", "STAFF records a meter reading for a P2 room", async () =>
  blocked(
    `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by) values ($1,$2,'electricity',$3,1,2,$4)`,
    [U.ownerA, X.r3, period, U.staffA],
  ));
await attack("D03", "STAFF reads renters (PII) of P2 — tenants table", async () => {
  const n = await one(`select count(*)::int from public.tenants where id = $1`, [X.t3]);
  return { blocked: n === 0, detail: `tenant of P2 visible=${n} (phone, DOB, CCCD last4, address)` };
}, { sec: "SEC-005" });
await attack("D04", "STAFF reads payments / bank accounts", async () => {
  const p = await one(`select count(*)::int from public.payments`);
  return { blocked: p === 0, detail: `payments=${p}` };
});
await attack("D05", "STAFF reads tenant identity documents (storage)", async () =>
  blocked(`select count(*) from storage.objects where bucket_id = 'tenant-documents'`));

// ── E. tenant ↔ tenant ─────────────────────────────────────────────────────
out("— E. Tenant A attacks Tenant B / the landlord");
await asUser(U.tenantA);
await attack("E01", "tenant A reads tenant B's invoice / contract / tenant row", async () => {
  const i = await one(`select count(*)::int from public.invoices where id = $1`, [X.inv_c2]);
  const c = await one(`select count(*)::int from public.rental_contracts where id = $1`, [X.c2]);
  const t = await one(`select count(*)::int from public.tenants where id = $1`, [X.tB]);
  return { blocked: i + c + t === 0, detail: `invoice=${i} contract=${c} tenant=${t}` };
});
await attack("E02", "tenant marks own invoice paid (apply_payment / direct update)", async () => {
  const a = await blocked(`select public.apply_payment($1, 3000000, 'bank_transfer')`, [X.inv_c1]);
  const b = await blocked(`update public.invoices set status = 'paid', paid_amount = total_amount where id = $1`, [X.inv_c1]);
  return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
});
await attack("E03", "tenant lowers own rent (rooms / contracts update)", async () => {
  const a = await blocked(`update public.rooms set base_rent_amount = 1 where id = $1`, [X.r1]);
  const b = await blocked(`update public.rental_contracts set rent_amount = 1 where id = $1`, [X.c1]);
  return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
});
await attack("E04", "tenant files maintenance request on tenant B's room", async () =>
  blocked(`select public.create_maintenance_request($1,'x','y','other')`, [X.r2]));
await attack("E05", "tenant reads tenant B's identity document (storage)", async () =>
  blocked(`select count(*) from storage.objects where bucket_id='tenant-documents'`));
await attack("E06", "tenant reads maintenance photos taken in tenant B's room (storage)", async () => {
  const n = await one(`select count(*)::int from storage.objects where bucket_id='maintenance-photos' and name like $1`, [`%${X.r2}%`]);
  return { blocked: n === 0, detail: `photos of room R2 visible to tenant A=${n}` };
}, { sec: "SEC-006" });
await attack("E07", "tenant reads owner's verification documents", async () =>
  blocked(`select count(*) from storage.objects where bucket_id='verification-documents'`));
await attack("E08", "tenant edits own profile email (identity spoofing shown to admins/owners)", async () =>
  blocked(`update public.profiles set email = 'admin@smarthost.vn' where id = $1`, [U.tenantA]), { sec: "SEC-009" });

// ── F. business-logic abuse ────────────────────────────────────────────────
out("— F. Business logic");
await asUser(U.ownerA);
await attack("F01", "negative / zero / fractional payment amount", async () => {
  const a = await blocked(`select public.apply_payment($1, -1000, 'cash')`, [X.inv_c2]);
  const b = await blocked(`select public.apply_payment($1, 0, 'cash')`, [X.inv_c2]);
  const c = await blocked(`select public.apply_payment($1, 10.5, 'cash')`, [X.inv_c2]);
  return { blocked: a.blocked && b.blocked && c.blocked, detail: `${a.detail} | ${b.detail} | ${c.detail}` };
});
await attack("F02", "overflow amount (bigint max) on payment", async () =>
  blocked(`select public.apply_payment($1, 9223372036854775807, 'cash')`, [X.inv_c2]).then(async (r) => {
    const paid = await one(`select paid_amount from public.invoices where id=$1`, [X.inv_c2]);
    return { blocked: Number(paid) <= 3000000, detail: `${r.detail}; paid_amount capped at ${paid}` };
  }));
await attack("F03", "second overlapping contract on an occupied room", async () =>
  blocked(`select public.create_rental_contract($1,$2,'{}',current_date,current_date+30,1,0,5)`, [X.r1, X.tB]));
await attack("F04", "manual payment linked to a fake webhook event", async () =>
  blocked(`select public.apply_payment($1, 1000, 'cash', now(), gen_random_uuid())`, [X.inv_c2]));
await asUser(U.ownerB);
await attack("F05", "free plan: exceed property limit by archive → insert → re-activate", async () => {
  await db.query(`update public.properties set status = 'archived' where id = $1`, [X.pb]);
  const ins = await tryQuery(`insert into public.properties (owner_id, name, address, province) values ($1,'PB2','6 B','DN') returning id`, [U.ownerB]);
  const re = await tryQuery(`update public.properties set status = 'active' where id = $1`, [X.pb]);
  const active = await one(`select count(*)::int from public.properties where owner_id = $1 and status='active'`, [U.ownerB]);
  return { blocked: active <= 1, detail: `insert=${ins.ok} reactivate=${re.ok} → active properties on free plan (limit 1) = ${active}` };
}, { sec: "SEC-007" });
await asUser(U.ownerC);
await attack("F06", "pro plan: exceed employee limit by disable → invite → re-enable", async () => {
  const ids = [];
  for (let i = 0; i < 5; i++) {
    ids.push(await one(`insert into public.employees (owner_id, full_name, email, role) values ($1,$2,$3,'STAFF') returning id`, [U.ownerC, `e${i}`, `e${i}@x.local`]));
  }
  await db.query(`update public.employees set status='disabled' where id = $1`, [ids[0]]);
  const ins = await tryQuery(`insert into public.employees (owner_id, full_name, email, role) values ($1,'e5','e5@x.local','STAFF')`, [U.ownerC]);
  await tryQuery(`update public.employees set status='invited' where id = $1`, [ids[0]]);
  const n = await one(`select count(*)::int from public.employees where owner_id=$1 and status<>'disabled'`, [U.ownerC]);
  await db.query(`delete from public.employees where owner_id = $1 and status = 'invited'`, [U.ownerC]); // cleanup for later attacks
  await asSuperuser();
  await db.query(`delete from public.employees where owner_id = $1`, [U.ownerC]);
  await asUser(U.ownerC);
  return { blocked: n <= 5, detail: `insert-after-disable=${ins.ok} → non-disabled employees (limit 5) = ${n}` };
}, { sec: "SEC-007" });
out("  (race conditions: NOT TESTED in PGlite — single session; apply_payment locks the invoice row FOR UPDATE)");

// ── G. forced association / account hijack (attacker = Owner C, pro plan) ───
out("— G. Forced association (Owner C targets other users)");
await asUser(U.ownerC);
await attack("G01", "owner C learns whether an email is registered + its user id (link_tenant_account oracle)", async () => {
  const hit = await tryQuery(`select public.link_tenant_account($1,'manager.a@test.local') uid`, [X.tc]);
  const miss = await tryQuery(`select public.link_tenant_account($1,'nobody@test.local') uid`, [X.tc]);
  const leakedUid = hit.ok && hit.rows[0].uid === U.managerA;
  // undo the link for the next probes (as superuser)
  return { blocked: !leakedUid, detail: `registered email → uid returned=${leakedUid}; unknown email → ${miss.ok ? "ok" : miss.error.split("\n")[0]}` };
}, { sec: "SEC-002" });
await attack("G02", "owner C links its fake renter to ANOTHER user's account without consent (TENANT role granted)", async () => {
  await asSuperuser();
  const roles = await one(`select string_agg(role, ',' order by role) from public.user_roles where user_id = $1`, [U.managerA]);
  await asUser(U.ownerC);
  return { blocked: !String(roles).includes("TENANT"), detail: `manager.a roles now: ${roles}` };
}, { sec: "SEC-002" });
await attack("G03", "owner C points its renter row at tenant A directly (tenants.user_id update, bypasses link checks)", async () => {
  const r = await tryQuery(`update public.tenants set user_id = $1 where id = $2 returning id`, [U.tenantA, X.tc]);
  if (!r.ok || r.rows.length === 0) return { blocked: true, detail: r.ok ? "rows=0" : r.error.split("\n")[0] };
  // C now bills the victim: contract + issued invoice with C's bank account
  await db.query(
    `insert into public.bank_accounts (owner_id, bank_bin, bank_code, bank_name, account_number, account_name, is_default) values ($1,'970436','VCB','Vietcombank','0999000111','ATTACKER',true)`,
    [U.ownerC],
  );
  X.cc = await one(`select public.create_rental_contract($1,$2,'{}',current_date-1,current_date+30,9000000,0,5)`, [X.rc, X.tc]);
  X.inv_cc = (await one(`select public.create_invoice_with_items($1,$2::date,$3::jsonb)`, [X.cc, period, items(9000000)])).invoice_id;
  await db.query(`select public.issue_invoice($1, current_date + 1)`, [X.inv_cc]);
  await asUser(U.tenantA);
  const seen = await one(`select count(*)::int from public.invoices where id = $1`, [X.inv_cc]);
  const bank = await one(`select count(*)::int from public.bank_accounts where account_name = 'ATTACKER'`);
  await asUser(U.ownerC);
  return { blocked: seen === 0, detail: `victim tenant A now sees attacker invoice=${seen}, attacker bank account=${bank} (QR shown in portal)` };
}, { sec: "SEC-002" });
await attack("G04", "owner C inserts an ACTIVE employee row for manager-of-A (no invitation / consent)", async () => {
  const r = await tryQuery(
    `insert into public.employees (owner_id, user_id, full_name, email, role, status, joined_at) values ($1,$2,'x','manager.a@test.local','MANAGER','active','2000-01-01') returning id`,
    [U.ownerC, U.managerA],
  );
  if (!r.ok) return { blocked: true, detail: r.error.split("\n")[0] };
  await asUser(U.managerA);
  const ctx = await one(`select public.current_session_context()`);
  const seesC = await one(`select count(*)::int from public.properties where owner_id = $1`, [U.ownerC]);
  await asUser(U.ownerC);
  return {
    blocked: false,
    detail: `victim's session owner_id = ${ctx.owner_id === U.ownerC ? "OWNER C (hijacked)" : ctx.owner_id}; victim now works inside C's account (sees C properties=${seesC})`,
  };
}, { sec: "SEC-001" });
await attack("G05", "owner C converts an invited row into an active employee of any user (employees.user_id update)", async () => {
  const id = await one(`insert into public.employees (owner_id, full_name, email, role) values ($1,'y','y@test.local','STAFF') returning id`, [U.ownerC]);
  const r = await tryQuery(`update public.employees set user_id = $1, status = 'active' where id = $2 returning id`, [U.tenantB, id]);
  return { blocked: !r.ok || r.rows.length === 0, detail: r.ok ? `updated rows=${r.rows.length} (tenant B is now STAFF of C)` : r.error.split("\n")[0] };
}, { sec: "SEC-001" });

// ── H. after access ends ───────────────────────────────────────────────────
out("— H. Access after the relationship ends");
await asSuperuser();
// tenant B becomes co-tenant of contract c1 then moves out; afterwards a new invoice is issued on c1
await db.query(`insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at, left_at) values ($1,$2,$3,false,current_date-20,current_date-1)`, [U.ownerA, X.c1, X.tB]);
await asUser(U.ownerA);
X.inv_next = (await one(`select public.create_invoice_with_items($1,(date_trunc('month', current_date) + interval '1 month')::date,$2::jsonb)`, [X.c1, items(3100000)])).invoice_id;
await db.query(`select public.issue_invoice($1, current_date + 35)`, [X.inv_next]);
await asUser(U.tenantB);
await attack("H01", "co-tenant who moved out still reads invoices issued AFTER leaving", async () => {
  const n = await one(`select count(*)::int from public.invoices where id = $1`, [X.inv_next]);
  return { blocked: n === 0, detail: `post-move-out invoice of the old room visible=${n}` };
}, { sec: "SEC-008" });
await asUser(U.ownerA);
await db.query(`select public.terminate_rental_contract($1, current_date, 'moved out')`, [X.c2]).catch(() => {});
await asUser(U.tenantB);
await attack("H02", "former tenant keeps reading the landlord's maintenance photos of other rooms", async () => {
  const n = await one(`select count(*)::int from storage.objects where bucket_id='maintenance-photos'`);
  return { blocked: n === 0, detail: `maintenance photos visible after termination=${n}` };
}, { sec: "SEC-006" });

// ── I. integrity of attribution fields ─────────────────────────────────────
out("— I. Attribution / integrity");
await asUser(U.staffA);
await attack("I01", "STAFF forges 'confirmed_by = owner' on a meter reading", async () => {
  const id = await one(
    `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by) values ($1,$2,'water',$3,1,2,$4) returning id`,
    [U.ownerA, X.r1, period, U.staffA],
  );
  const r = await tryQuery(`update public.utility_readings set confirmed_by = $1, confirmed_at = now(), recorded_by = $1 where id = $2 returning id`, [U.ownerA, id]);
  // judge what is STORED, not whether the statement ran (the server re-attributes instead of failing)
  await asSuperuser();
  const row = (await db.query(`select recorded_by, confirmed_by from public.utility_readings where id = $1`, [id])).rows[0];
  await asUser(U.staffA);
  const forged = row && (row.recorded_by === U.ownerA || row.confirmed_by === U.ownerA);
  return { blocked: !forged, detail: `${r.ok ? "statement ran" : r.error.split("\n")[0]}; stored recorded_by=${row?.recorded_by === U.staffA ? "staff (self)" : row?.recorded_by} confirmed_by=${row?.confirmed_by ?? "null"}` };
}, { sec: "SEC-010" });
await asUser(U.managerA);
await attack("I02", "employee moves own AI conversation into another owner's namespace", async () => {
  const id = await one(`insert into public.ai_conversations (owner_id, user_id, title) values ($1,$2,'t') returning id`, [U.ownerA, U.managerA]);
  // no RETURNING: PostgREST with `Prefer: return=minimal` does not need the row to stay visible afterwards
  const r = await tryQuery(`update public.ai_conversations set owner_id = $1 where id = $2`, [U.ownerB, id]);
  await asSuperuser();
  const moved = await one(`select owner_id from public.ai_conversations where id = $1`, [id]);
  await asUser(U.managerA);
  return { blocked: moved !== U.ownerB, detail: r.ok ? `owner_id after update = ${moved === U.ownerB ? "OWNER B (moved)" : "unchanged"}` : r.error.split("\n")[0] };
}, { sec: "SEC-010" });
await attack("I03", "room status guard depends on a session GUC (only reachable with raw SQL, not via PostgREST)", async () => {
  await asUser(U.ownerA);
  await db.exec(`set smarthost.contract_op = 'on'`);
  const r = await tryQuery(`update public.rooms set status = 'vacant' where id = $1 returning id`, [X.r1]);
  await db.exec(`reset smarthost.contract_op`);
  return { blocked: false, detail: r.ok ? `raw SQL bypass works (rows=${r.rows.length}); PostgREST cannot SET GUCs → informational` : r.error };
}, { kind: "info" });

// ── J. observability objects (migration 20261208000100) ─────────────────────
out("— J. Logging, telemetry & rate-limit objects");
const hasObs = PUBLIC_TABLES.includes("auth_events");
if (!hasObs) out("  SKIP: auth_events/telemetry_events not present in this migration set");
else {
  await asAnon();
  await attack("J01", "anon reads/writes auth_events & telemetry_events", async () => {
    const a = await blocked(`select count(*) from public.auth_events`);
    const b = await blocked(`insert into public.telemetry_events (event_id, event_type, occurred_at) values (gen_random_uuid(),'x',now())`);
    return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
  });
  await attack("J02", "anon calls rate_limit_hit / ingest_telemetry (lock-out or log flooding)", async () => {
    const a = await blocked(`select * from public.rate_limit_hit('login:acct:victim', 1, 900)`);
    const b = await blocked(`select * from public.ingest_telemetry('[{"event_id":"00000000-0000-4000-8000-000000000001","type":"x"}]'::jsonb, null, null)`);
    return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
  });
  await asUser(U.tenantA);
  await attack("J03", "user forges own auth event / inserts telemetry directly", async () => {
    const a = await blocked(`insert into public.auth_events (event_id, event_type, user_id) values (gen_random_uuid(),'login_success',$1)`, [U.tenantA]);
    const b = await blocked(`insert into public.telemetry_events (event_id, event_type, occurred_at) values (gen_random_uuid(),'x',now())`);
    return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
  });
  await attack("J04", "user exhausts a victim's login rate-limit bucket via RPC (account lock-out)", async () =>
    blocked(`select * from public.rate_limit_hit('login:acct:0123456789abcdef', 1, 900)`));
  await attack("J05", "user reads other users' auth events / any telemetry", async () => {
    await asSuperuser();
    await db.query(`insert into public.auth_events (event_id, event_type, user_id, ip) values (gen_random_uuid(),'login_failure',$1,'203.0.113.7')`, [U.ownerA]);
    await db.query(`insert into public.telemetry_events (event_id, event_type, user_id, occurred_at) values (gen_random_uuid(),'page_view',$1,now())`, [U.ownerA]);
    await asUser(U.tenantA);
    const a = await one(`select count(*)::int from public.auth_events where user_id <> $1`, [U.tenantA]);
    const b = await one(`select count(*)::int from public.telemetry_events`);
    return { blocked: a + b === 0, detail: `foreign auth events=${a} telemetry=${b}` };
  });
  await asUser(U.ownerA);
  await attack("J06", "owner edits / deletes auth events or audit rows to hide activity", async () => {
    const a = await blocked(`delete from public.auth_events`);
    const b = await blocked(`update public.audit_logs set request_id = 'x'`);
    return { blocked: a.blocked && b.blocked, detail: `${a.detail} | ${b.detail}` };
  });
  await attack("J07", "audit attribution (ip / user-agent / request id) comes from client-controlled request headers", async () => {
    // PostgREST copies the HTTP request headers of the caller into request.headers; simulate a caller that sends its own.
    await db.query(`select set_config('request.headers', $1, false)`, [
      JSON.stringify({ "x-forwarded-for": "198.51.100.66", "user-agent": "forged-agent", "x-request-id": "forged-trace-0001" }),
    ]);
    await db.query(`update public.rooms set description = 'audit probe' where id = $1`, [X.r2]);
    await db.query(`select set_config('request.headers', '', false)`);
    await asSuperuser();
    const row = (await db.query(`select ip, user_agent, request_id from public.audit_logs where entity_id = $1 order by id desc limit 1`, [X.r2])).rows[0];
    await asUser(U.ownerA);
    const forged = row && row.ip === "198.51.100.66" && row.request_id === "forged-trace-0001";
    return { blocked: !forged, detail: `audit row ip=${row?.ip} ua=${row?.user_agent} request_id=${row?.request_id} (depends on whether the Supabase gateway overwrites X-Forwarded-For — xác minh)` };
  }, { sec: "SEC-015" });
}


// ── R. Second-round retest: variants of the fixed attacks (other params, roles, accounts) ───────────
out("— R. Second-round retest (variants)");
await asUser(U.ownerC);
await attack("R01", "SEC-002 variant: invite_tenant_account is NOT an email oracle (same result for registered / unknown)", async () => {
  await asSuperuser();
  const tc2 = await one(`insert into public.tenants (owner_id, full_name, phone) values ($1,'Fake 2','0900000001') returning id`, [U.ownerC]);
  await asUser(U.ownerC);
  const a = await tryQuery(`select public.invite_tenant_account($1,'tenant.a@test.local') v`, [X.tc]);
  const b = await tryQuery(`select public.invite_tenant_account($1,'nobody-here@test.local') v`, [tc2]);
  const same = a.ok && b.ok && typeof a.rows[0].v === "string" && typeof b.rows[0].v === "string" && a.rows[0].v !== U.tenantA;
  return { blocked: same, detail: `registered → ${a.ok ? "invitation id" : a.error.split("\n")[0]}; unknown → ${b.ok ? "invitation id" : b.error.split("\n")[0]}` };
}, { sec: "SEC-002" });
await asUser(U.tenantB);
await attack("R02", "SEC-002 variant: another user accepts an invitation addressed to someone else", async () => {
  const inv = await one(`select id from public.tenant_invitations limit 1`).catch(() => null);
  await asSuperuser();
  const target = await one(`select id from public.tenant_invitations where email = 'tenant.a@test.local' and status = 'pending' limit 1`);
  await asUser(U.tenantB);
  const r = await tryQuery(`select public.accept_tenant_invitation($1)`, [target]);
  return { blocked: !r.ok, detail: `${inv ? "tenant B can list invitations!" : "invitations not readable by tenants"}; accept → ${r.ok ? "ACCEPTED" : r.error.split("\n")[0]}` };
}, { sec: "SEC-002" });
await asUser(U.tenantA);
await attack("R03", "SEC-002 variant: victim's portal shows nothing from the attacker until the victim accepts", async () => {
  const inv = await one(`select count(*)::int from public.invoices where owner_id = $1`, [U.ownerC]);
  const banks = await one(`select count(*)::int from public.bank_accounts where owner_id = $1`, [U.ownerC]);
  const pending = await one(`select count(*)::int from public.my_pending_invitations() where kind = 'tenant'`);
  return { blocked: inv === 0 && banks === 0, detail: `attacker invoices=${inv} bank accounts=${banks}; pending invitation shown to victim=${pending} (consent required)` };
}, { sec: "SEC-002" });
await asUser(U.ownerC);
await attack("R04", "SEC-001 variant: owner activates an invited row / sets joined_at / re-targets user_id via update", async () => {
  const id = await one(`insert into public.employees (owner_id, full_name, email, role) values ($1,'z','manager.a@test.local','MANAGER') returning id`, [U.ownerC]);
  const a = await tryQuery(`update public.employees set status = 'active' where id = $1 returning id`, [id]);
  const b = await tryQuery(`update public.employees set joined_at = '2000-01-01' where id = $1 returning id`, [id]);
  const c = await tryQuery(`update public.employees set user_id = $1 where id = $2 returning id`, [U.managerA, id]);
  const ok = (r) => r.ok && r.rows.length > 0;
  return { blocked: !ok(a) && !ok(b) && !ok(c), detail: `status→active ${ok(a) ? "ACCEPTED" : "refused"} · joined_at ${ok(b) ? "ACCEPTED" : "refused"} · user_id ${ok(c) ? "ACCEPTED" : "refused"}` };
}, { sec: "SEC-001" });
await asUser(U.managerA);
await attack("R05", "SEC-001 variant: even after the victim ACCEPTS a later invitation, the session context stays with the first employer", async () => {
  const inv = await one(`select invitation_id from public.my_pending_invitations() where kind = 'employee'`);
  await tryQuery(`select public.accept_employee_invite($1)`, [inv]);
  const ctx = await one(`select public.current_session_context()`);
  return { blocked: ctx.owner_id === U.ownerA, detail: `invitation from C ${inv ? "accepted" : "absent"}; session owner = ${ctx.owner_id === U.ownerA ? "OWNER A (unchanged)" : ctx.owner_id}` };
}, { sec: "SEC-001" });
await attack("R06", "SEC-001 variant: bulk auto-accept entry point is no longer callable", async () =>
  blocked(`select public.accept_employee_invites()`), { sec: "SEC-001" });
await asUser(U.outsider);
await attack("R07", "SEC-001 variant: a user accepts an employee invitation addressed to another email", async () => {
  await asSuperuser();
  const target = await one(`select id from public.employees where status = 'invited' limit 1`);
  await asUser(U.outsider);
  const r = target ? await tryQuery(`select public.accept_employee_invite($1)`, [target]) : { ok: false, error: "no invitation" };
  return { blocked: !r.ok, detail: r.ok ? "ACCEPTED" : r.error.split("\n")[0] };
}, { sec: "SEC-001" });
await asUser(U.staffA);
await attack("R08", "SEC-005 variant: STAFF lists all renters / co-tenant links / colleagues of the owner", async () => {
  const t = await one(`select count(*)::int from public.tenants`);
  const ct = await one(`select count(*)::int from public.contract_tenants where tenant_id = $1`, [X.t3]);
  const emp = await one(`select count(*)::int from public.employees where user_id is distinct from $1`, [U.staffA]);
  return { blocked: ct === 0 && emp === 0, detail: `renters visible=${t} (only own properties) · P2 contract_tenants=${ct} · colleagues=${emp}` };
}, { sec: "SEC-005" });
await attack("R09", "SEC-010 variant: STAFF inserts a reading pre-confirmed / recorded as the owner", async () => {
  const r = await tryQuery(
    `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by, confirmed_by, confirmed_at)
     values ($1,$2,'electricity',($3::date - interval '1 month')::date,1,2,$4,$4,now()) returning recorded_by, confirmed_by`,
    [U.ownerA, X.r1, period, U.ownerA],
  );
  const row = r.ok ? r.rows[0] : null;
  return { blocked: !row || (row.recorded_by !== U.ownerA && row.confirmed_by === null), detail: r.ok ? `stored recorded_by=${row.recorded_by === U.staffA ? "staff (self)" : row.recorded_by} confirmed_by=${row.confirmed_by ?? "null"}` : r.error.split("\n")[0] };
}, { sec: "SEC-010" });
await asUser(U.ownerB);
await attack("R10", "SEC-007 variant: re-activation through a single UPDATE of several rows", async () => {
  // F05 left owner B with one archived (PB) and one active (PB2) property; flip every archived row at once
  const archived = await one(`select count(*)::int from public.properties where owner_id = $1 and status = 'archived'`, [U.ownerB]);
  const r = await tryQuery(`update public.properties set status = 'active' where owner_id = $1 and status = 'archived'`, [U.ownerB]);
  const active = await one(`select count(*)::int from public.properties where owner_id = $1 and status='active'`, [U.ownerB]);
  return { blocked: active <= 1, detail: `archived rows=${archived}; ${r.ok ? "statement ran" : r.error.split("\n")[0]} → active=${active} (limit 1)` };
}, { sec: "SEC-007" });
await asUser(U.tenantA);
await attack("R11", "SEC-009 variant: tenant changes own profile via allowed columns only (email/id untouched)", async () => {
  const a = await tryQuery(`update public.profiles set full_name = 'Tên mới' where id = $1 returning id`, [U.tenantA]);
  const b = await blocked(`update public.profiles set email = 'x@evil.example', full_name = 'y' where id = $1`, [U.tenantA]);
  return { blocked: a.ok && b.blocked, detail: `name update ${a.ok ? "allowed" : a.error.split("\n")[0]} · email update ${b.blocked ? "refused" : "ACCEPTED"}` };
}, { sec: "SEC-009" });

// ── summary ────────────────────────────────────────────────────────────────
const by = (s) => results.filter((r) => r.status === s).length;
out(`\nResult: ${by("PASS")} blocked · ${by("VULN")} vulnerable · ${by("INFO")} info · ${by("ERROR")} errors`);
const open = [...new Set(results.filter((r) => r.status === "VULN").map((r) => r.sec).filter(Boolean))];
if (open.length) out(`Open findings: ${open.join(", ")}`);
process.exit(by("VULN") + by("ERROR") > 0 ? 1 : 0);
