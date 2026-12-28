#!/usr/bin/env node
/**
 * Validate backend/supabase/migrations without Docker.
 *
 * Runs every migration (in order) + seed.sql inside PGlite (Postgres compiled to WASM) on top of a minimal
 * Supabase shim (auth schema + auth.uid(), roles anon/authenticated/service_role, storage schema), then executes
 * RLS / business smoke assertions as real roles with JWT claims.
 *
 * What this PROVES: SQL compiles; constraints, triggers, RLS policies and functions behave as asserted.
 * What it does NOT prove (needs `supabase start` + `supabase test db` with Docker, or a real project):
 *   - PostgREST behaviour (exposed schemas, column grants over HTTP), GoTrue auth flows, Storage API
 *   - exact Supabase Postgres version/extensions (PGlite reports a newer major version than Supabase's 17)
 *   - In this shim `session_user` is always `postgres`, so private.is_service_role() is permissive here.
 *
 * Usage: npm run db:validate        Exit code 0 = all good.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { SHIM, createDb, migrationFiles, migrationsDir, readSql, seedFile, sessions } from "./lib/pglite-supabase.mjs";
import { runPortalAdminChecks } from "./lib/portal-admin-checks.mjs";
import { runOwnerOpsChecks } from "./lib/owner-ops-checks.mjs";
import { runBillingIntegrityChecks } from "./lib/billing-integrity-checks.mjs";
import { runRoomBatchChecks } from "./lib/room-batch-checks.mjs";
import { runRoomLifecycleChecks } from "./lib/room-lifecycle-checks.mjs";
import { runAuditFixChecks } from "./lib/audit-fix-checks.mjs";
import { runBatch2Checks } from "./lib/batch2-checks.mjs";
import { runAiUsageChecks } from "./lib/ai-usage-checks.mjs";
import { runHandoverChecks } from "./lib/handover-checks.mjs";
import { runContractLegalChecks } from "./lib/contract-legal-checks.mjs";
import { runContractAmendmentChecks } from "./lib/contract-amendment-checks.mjs";
import { runConsentResidenceChecks } from "./lib/consent-residence-checks.mjs";
import { runVacancyListingChecks } from "./lib/vacancy-listing-checks.mjs";
import { runStaffScopeChecks } from "./lib/staff-scope-checks.mjs";
import { runRenterHistoryChecks } from "./lib/renter-history-checks.mjs";
import { runQrWorkplaceChecks } from "./lib/qr-workplace-checks.mjs";
import { runPushChecks } from "./lib/push-checks.mjs";
import { runOwnerWorkflowChecks } from "./lib/owner-workflow-checks.mjs";
import { runSupplementaryInvoiceChecks } from "./lib/supplementary-invoice-checks.mjs";
import { runBatch3Checks } from "./lib/batch3-checks.mjs";
import { runEmployeeSyncChecks } from "./lib/employee-sync-checks.mjs";
import { runReadingShareChecks } from "./lib/reading-share-checks.mjs";
import { runAdminVisibilityChecks } from "./lib/admin-visibility-checks.mjs";
import { runReviewFixChecks } from "./lib/review-fix-checks.mjs";


const db = createDb();
const { asSuperuser, asUser, asAnon, asServiceRole } = sessions(db);
let passed = 0;
const failures = [];

function log(msg) {
  process.stdout.write(`${msg}\n`);
}

async function applyFile(file, label) {
  const sql = await readSql(file);
  try {
    await db.exec(sql);
    log(`  ✓ ${label}`);
  } catch (e) {
    log(`  ✗ ${label}\n    ${e.message}`);
    process.exit(1);
  }
}

async function one(sql, params = []) {
  const r = await db.query(sql, params);
  return r.rows[0] ? Object.values(r.rows[0])[0] : undefined;
}

async function check(name, fn) {
  try {
    await fn();
    passed++;
    log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    log(`  ✗ ${name}\n    ${e.message}`);
  }
}
function assertEq(actual, expected, what) {
  if (String(actual) !== String(expected)) throw new Error(`${what}: expected ${expected}, got ${actual}`);
}
async function expectError(sql, params, needle) {
  try {
    await db.query(sql, params);
  } catch (e) {
    if (!needle || e.message.includes(needle)) return;
    throw new Error(`expected error containing "${needle}", got "${e.message}"`);
  }
  throw new Error(`expected error containing "${needle}", but the statement succeeded`);
}

// ── run ─────────────────────────────────────────────────────────────────────
log("Homi — migration validation (PGlite)");
await db.exec(SHIM);
log("Applying migrations:");
const files = await migrationFiles();
for (const f of files) await applyFile(path.join(migrationsDir, f), f);
if (existsSync(seedFile)) {
  await applyFile(seedFile, "seed.sql");
  await applyFile(seedFile, "seed.sql (second run is a no-op)");
}

log("Schema checks:");
// 32 base tables + contract_requests, cron_runs (20261216000500/0800); other feature migrations may add more
await check("34+ public tables exist, all with RLS enabled", async () => {
  const total = await one(`select count(*) from pg_tables where schemaname = 'public'`);
  const noRls = await one(
    `select string_agg(c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
  );
  if (noRls) throw new Error(`tables without RLS: ${noRls}`);
  if (Number(total) < 34) throw new Error(`table count: expected at least 34, got ${total}`);
});
await check("3 subscription plans as reference data", async () => {
  assertEq(await one(`select count(*) from public.subscription_plans`), 3, "plans");
});

// ── fixtures ────────────────────────────────────────────────────────────────
const U = {
  ownerA: "a0000000-0000-4000-8000-00000000000a",
  ownerB: "b0000000-0000-4000-8000-00000000000b",
  tenant: "c0000000-0000-4000-8000-00000000000c",
  staff: "d0000000-0000-4000-8000-00000000000d",
  sneaky: "e0000000-0000-4000-8000-00000000000e",
};
await asSuperuser();
await db.query(
  `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
   ($1, 'owner.a@test.vn', '{"full_name":"Chủ A","account_type":"OWNER"}', now()),
   ($2, 'owner.b@test.vn', '{"full_name":"Chủ B","account_type":"OWNER"}', now()),
   ($3, 'tenant@test.vn', '{"full_name":"Người thuê","account_type":"TENANT"}', now()),
   ($4, 'staff@test.vn', '{"full_name":"Nhân viên"}', now()),
   ($5, 'sneaky@test.vn', '{"full_name":"Kẻ gian","account_type":"SUPER_ADMIN"}', now())`,
  [U.ownerA, U.ownerB, U.tenant, U.staff, U.sneaky],
);

log("Auth bootstrap:");
await check("sign-up creates profiles and OWNER/TENANT roles", async () => {
  assertEq(await one(`select count(*) from public.profiles where id = any($1::uuid[])`, [Object.values(U)]), 5, "profiles");
  assertEq(await one(`select role from public.user_roles where user_id = $1`, [U.ownerA]), "OWNER", "owner role");
});
await check("SUPER_ADMIN cannot be self-assigned from sign-up metadata", async () => {
  assertEq(await one(`select count(*) from public.user_roles where user_id = $1`, [U.sneaky]), 0, "roles of sneaky");
});

// owner A is on the pro plan (2 properties needed for staff scoping)
await db.query(
  `insert into public.subscriptions (owner_id, plan_id, status, current_period_start, current_period_end)
   select $1, id, 'active', now(), now() + interval '30 days' from public.subscription_plans where code = 'pro'`,
  [U.ownerA],
);

log("Owner A builds inventory:");
const ctx = {};
await asUser(U.ownerA);
await check("owner inserts property, building+floors, rooms, tenant, bank account", async () => {
  ctx.p1 = await one(
    `insert into public.properties (owner_id, name, address, province) values ($1, 'Khu A1', '1 Xuân Thủy', 'Hà Nội') returning id`,
    [U.ownerA],
  );
  ctx.p2 = await one(
    `insert into public.properties (owner_id, name, address, province) values ($1, 'Khu A2', '2 Linh Trung', 'TP. Hồ Chí Minh') returning id`,
    [U.ownerA],
  );
  ctx.b1 = await one(`select public.create_building_with_floors($1, 'Tòa A', 'a', 3)`, [ctx.p1]);
  ctx.b2 = await one(`select public.create_building_with_floors($1, 'Tòa B', 'B', 2)`, [ctx.p2]);
  assertEq(await one(`select count(*) from public.floors where building_id = $1`, [ctx.b1]), 3, "floors");
  const f1 = await one(`select id from public.floors where building_id = $1 and level = 1`, [ctx.b1]);
  ctx.r1 = await one(
    `insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount)
     values ($1, $2, $3, $4, 'A101', 3000000, 3000000) returning id`,
    [U.ownerA, ctx.p1, ctx.b1, f1],
  );
  ctx.r2 = await one(
    `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, 'A102', 2800000) returning id`,
    [U.ownerA, ctx.p1, ctx.b1],
  );
  ctx.r3 = await one(
    `insert into public.rooms (owner_id, property_id, building_id, code, base_rent_amount) values ($1, $2, $3, 'B101', 3500000) returning id`,
    [U.ownerA, ctx.p2, ctx.b2],
  );
  ctx.t1 = await one(
    `insert into public.tenants (owner_id, full_name, phone) values ($1, 'Trần Thu Hà', '0987000201') returning id`,
    [U.ownerA],
  );
  ctx.t2 = await one(
    `insert into public.tenants (owner_id, full_name, phone) values ($1, 'Lê Văn Nam', '0987000202') returning id`,
    [U.ownerA],
  );
  // the app writes bank accounts only through save_bank_account() (direct writes revoked in 20261225000200)
  await db.query(`select public.save_bank_account($1, '970436', 'VCB', 'Vietcombank', '0011001234567', 'CHU A', true)`, [U.ownerA]);
});
await check("room must belong to the building's property (composite FK)", async () => {
  await expectError(
    `insert into public.rooms (owner_id, property_id, building_id, code) values ($1, $2, $3, 'X1')`,
    [U.ownerA, ctx.p2, ctx.b1],
    "foreign key",
  );
});
await check("contract activation marks room occupied; overlapping contract rejected", async () => {
  ctx.c1 = await one(
    `select public.create_rental_contract($1, $2, '{}', current_date - 30, current_date + 330, 3000000, 3000000, 5)`,
    [ctx.r1, ctx.t1],
  );
  assertEq(await one(`select status from public.rooms where id = $1`, [ctx.r1]), "occupied", "room status");
  await expectError(
    `select public.create_rental_contract($1, $2, '{}', current_date, current_date + 100, 3000000, 0, 5)`,
    [ctx.r1, ctx.t2],
    "ROOM_NOT_AVAILABLE",
  );
  ctx.c2 = await one(
    `select public.create_rental_contract($1, $2, '{}', current_date - 10, current_date + 350, 2800000, 0, 5)`,
    [ctx.r2, ctx.t2],
  );
});
await check("'occupied' cannot be set or cleared by a direct update", async () => {
  await expectError(`update public.rooms set status = 'vacant' where id = $1`, [ctx.r1], "ROOM_STATUS_MANAGED");
});
const period = await one(`select date_trunc('month', current_date)::date::text`);
const items = (rent) =>
  JSON.stringify([
    { item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: rent, amount: rent },
    { item_type: "electricity", description: "Tiền điện", quantity: 100, unit_price_amount: 3800, amount: 380000 },
    { item_type: "discount", description: "Giảm giá", quantity: 1, unit_price_amount: -80000, amount: -80000 },
  ]);
await check("invoice generation is idempotent and totals are computed", async () => {
  const first = await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c1, period, items(3000000)]);
  const again = await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c1, period, items(3000000)]);
  assertEq(first.created, true, "first created");
  assertEq(again.created, false, "second created");
  assertEq(again.invoice_id, first.invoice_id, "same invoice");
  ctx.inv1 = first.invoice_id;
  assertEq(await one(`select total_amount from public.invoices where id = $1`, [ctx.inv1]), 3300000, "total");
  ctx.inv2 = (await one(`select public.create_invoice_with_items($1, $2::date, $3::jsonb)`, [ctx.c2, period, items(2800000)])).invoice_id;
});
await check("fractional money is rejected", async () => {
  await expectError(
    `select public.create_invoice_with_items($1, (date_trunc('month', current_date) + interval '1 month')::date, $2::jsonb)`,
    [ctx.c1, JSON.stringify([{ item_type: "rent", description: "x", quantity: 1, unit_price_amount: 1, amount: 10.5 }])],
    "invalid input syntax",
  );
});
await check("issue_invoice sets dates and payment code", async () => {
  await db.query(`select public.issue_invoice($1, current_date + 5)`, [ctx.inv1]);
  await db.query(`select public.issue_invoice($1, current_date + 5)`, [ctx.inv2]);
  const code = await one(`select payment_code from public.invoices where id = $1`, [ctx.inv1]);
  if (!/^SH[0-9A-HJKMNP-TV-Z]{8}$/.test(code)) throw new Error(`bad payment code ${code}`);
  ctx.code1 = code;
  await expectError(`select public.issue_invoice($1, current_date + 5)`, [ctx.inv1], "INVOICE_NOT_DRAFT");
});
await check("owner invites the renter; the renter accepts explicitly (portal access, SEC-002)", async () => {
  const inv = await one(`select public.invite_tenant_account($1, 'tenant@test.vn')`, [ctx.t1]);
  await expectError(`select public.link_tenant_account($1, 'tenant@test.vn')`, [ctx.t1], "permission denied");
  await asUser(U.tenant);
  assertEq(await one(`select count(*) from public.my_pending_invitations() where kind = 'tenant'`), 1, "pending invitation");
  assertEq(await one(`select public.accept_tenant_invitation($1)`, [inv]), ctx.t1, "accepted tenant id");
  await expectError(`select public.accept_tenant_invitation($1)`, [inv], "INVITATION_NOT_FOUND");
  await asUser(U.ownerA);
});

log("Cross-owner isolation (owner B):");
await asUser(U.ownerB);
await check("owner B sees none of owner A's rows", async () => {
  for (const t of ["properties", "buildings", "floors", "rooms", "tenants", "rental_contracts", "invoices", "invoice_items", "payments", "bank_accounts", "audit_logs"]) {
    assertEq(await one(`select count(*) from public.${t}`), 0, t);
  }
});
await check("owner B cannot insert rows into owner A's account", async () => {
  await expectError(
    `insert into public.properties (owner_id, name, address, province) values ($1, 'Hack', 'x', 'y')`,
    [U.ownerA],
    "row-level security",
  );
});
await check("owner B cannot use owner A's rooms, invoices or payments through functions", async () => {
  await expectError(
    `select public.create_rental_contract($1, $2, '{}', current_date + 400, current_date + 500, 1, 0, 5)`,
    [ctx.r3, ctx.t2],
    "FORBIDDEN",
  );
  await expectError(`select public.apply_payment($1, 1000, 'cash')`, [ctx.inv1], "FORBIDDEN");
  await expectError(`select public.void_invoice($1, 'x')`, [ctx.inv1], "FORBIDDEN");
});
await check("free plan limit: second property rejected", async () => {
  await db.query(`insert into public.properties (owner_id, name, address, province) values ($1, 'Khu B1', '3 Cầu Giấy', 'Hà Nội')`, [U.ownerB]);
  await expectError(
    `insert into public.properties (owner_id, name, address, province) values ($1, 'Khu B2', '4 Cầu Giấy', 'Hà Nội')`,
    [U.ownerB],
    "PLAN_LIMIT_REACHED",
  );
});

log("Tenant isolation:");
await asUser(U.tenant);
await check("tenant sees only own invoice, room, contract and the landlord's bank account", async () => {
  assertEq(await one(`select count(*) from public.invoices`), 1, "invoices");
  assertEq(await one(`select id from public.invoices`), ctx.inv1, "invoice id");
  assertEq(await one(`select count(*) from public.invoice_items`), 3, "invoice items");
  assertEq(await one(`select count(*) from public.rooms`), 1, "rooms");
  assertEq(await one(`select count(*) from public.rental_contracts`), 1, "contracts");
  assertEq(await one(`select count(*) from public.tenants`), 1, "tenants");
  assertEq(await one(`select count(*) from public.bank_accounts`), 1, "bank accounts");
  assertEq(await one(`select count(*) from public.properties`), 1, "own property (address)");
  assertEq(await one(`select count(*) from public.buildings`), 1, "own building");
  assertEq(await one(`select count(*) from public.services`), 0, "services");
  assertEq(await one(`select count(*) from public.payment_webhook_events`), 0, "webhook events");
});
await check("tenant cannot confirm payments (no grant, no policy, function forbids)", async () => {
  await expectError(
    `insert into public.payments (owner_id, invoice_id, amount, method) values ($1, $2, 3300000, 'cash')`,
    [U.ownerA, ctx.inv1],
    "permission denied",
  );
  await expectError(`update public.invoices set paid_amount = total_amount where id = $1`, [ctx.inv1], "permission denied");
  await expectError(`select public.apply_payment($1, 3300000, 'bank_transfer')`, [ctx.inv1], "FORBIDDEN");
});
await check("tenant can report maintenance for own room only", async () => {
  ctx.m1 = await one(`select public.create_maintenance_request($1, 'Vòi nước rỉ', 'Vòi sen rỉ nước', 'plumbing')`, [ctx.r1]);
  await expectError(`select public.create_maintenance_request($1, 'x', 'y', 'other')`, [ctx.r2], "FORBIDDEN");
  assertEq(await one(`select count(*) from public.maintenance_requests`), 1, "own requests");
});
await check("tenant storage: cannot upload to tenant-documents", async () => {
  await expectError(
    `insert into storage.objects (bucket_id, name) values ('tenant-documents', $1)`,
    [`${U.ownerA}/tenants/cccd.jpg`],
    "row-level security",
  );
  // maintenance photos: path {owner_id}/{room_id}/{file}; only the room the tenant currently rents (SEC-006)
  await db.query(`insert into storage.objects (bucket_id, name) values ('maintenance-photos', $1)`, [`${U.ownerA}/${ctx.r1}/p.jpg`]);
  await expectError(
    `insert into storage.objects (bucket_id, name) values ('maintenance-photos', $1)`,
    [`${U.ownerA}/maintenance/p.jpg`],
    "row-level security",
  );
});

log("Payments:");
await asUser(U.ownerA);
await check("cash payment is idempotent on the idempotency key", async () => {
  await db.query(`select public.apply_payment($1, 500000, 'cash', now(), null, 'key-1')`, [ctx.inv1]);
  await db.query(`select public.apply_payment($1, 500000, 'cash', now(), null, 'key-1')`, [ctx.inv1]);
  assertEq(await one(`select count(*) from public.payments where invoice_id = $1`, [ctx.inv1]), 1, "payments");
  assertEq(await one(`select paid_amount from public.invoices where id = $1`, [ctx.inv1]), 500000, "paid");
  assertEq(await one(`select status from public.invoices where id = $1`, [ctx.inv1]), "partially_paid", "status");
});
await check("user cannot attach a webhook event to a manual payment", async () => {
  await expectError(
    `select public.apply_payment($1, 1000, 'cash', now(), gen_random_uuid())`,
    [ctx.inv1],
    "FORBIDDEN",
  );
});
await asServiceRole();
await check("webhook payment: duplicate delivery applies once; overpay flagged", async () => {
  const ev = await one(
    `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload)
     values ($1, 'sepay', '9001', '0011001234567', 3000000, $2, 'in', now(), '{}') returning id`,
    [U.ownerA, `NGUYEN VAN A ${ctx.code1}`],
  );
  await expectError(
    `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload)
     values ($1, 'sepay', '9001', '0011001234567', 3000000, 'dup', 'in', now(), '{}')`,
    [U.ownerA],
    "duplicate key",
  );
  await db.query(`select public.apply_payment($1, 3000000, 'bank_transfer', now(), $2)`, [ctx.inv1, ev]);
  await db.query(`select public.apply_payment($1, 3000000, 'bank_transfer', now(), $2)`, [ctx.inv1, ev]);
  assertEq(await one(`select count(*) from public.payments where webhook_event_id = $1`, [ev]), 1, "payments for event");
  assertEq(await one(`select paid_amount from public.invoices where id = $1`, [ctx.inv1]), 3300000, "capped paid");
  assertEq(await one(`select status from public.invoices where id = $1`, [ctx.inv1]), "paid", "status");
  assertEq(await one(`select match_status from public.payment_webhook_events where id = $1`, [ev]), "overpaid", "match");
  const ev2 = await one(
    `insert into public.payment_webhook_events (owner_id, provider, provider_event_id, account_number, amount, content, transfer_type, transaction_at, payload)
     values ($1, 'sepay', '9002', '0011001234567', 100000, 'again', 'in', now(), '{}') returning id`,
    [U.ownerA],
  );
  const res = await one(`select (public.apply_payment($1, 100000, 'bank_transfer', now(), $2)).id`, [ctx.inv1, ev2]);
  assertEq(res, null, "no payment on paid invoice");
  assertEq(await one(`select match_status from public.payment_webhook_events where id = $1`, [ev2]), "overpaid", "match2");
});
await check("tenant is notified about the payment", async () => {
  assertEq(
    await one(`select count(*) from public.notifications where recipient_user_id = $1 and type = 'payment_received'`, [U.tenant]),
    2,
    "notifications",
  );
});
await check("mark_overdue_invoices runs for the backend", async () => {
  await one(`select public.mark_overdue_invoices()`);
});
await asUser(U.ownerA);
await check("paid invoice cannot be voided; reversal restores balance", async () => {
  await expectError(`select public.void_invoice($1, 'nhầm')`, [ctx.inv1], "INVOICE_HAS_PAYMENTS");
  const pay = await one(`select id from public.payments where invoice_id = $1 and method = 'cash'`, [ctx.inv1]);
  await db.query(`select public.reverse_payment($1, 'Ghi nhầm')`, [pay]);
  assertEq(await one(`select paid_amount from public.invoices where id = $1`, [ctx.inv1]), 2800000, "paid after reversal");
  assertEq(await one(`select status from public.invoices where id = $1`, [ctx.inv1]), "partially_paid", "status after reversal");
});
await check("audit log recorded financial changes and is immutable", async () => {
  const n = Number(await one(`select count(*) from public.audit_logs where entity_type = 'payments'`));
  if (n < 2) throw new Error(`expected payment audit rows, got ${n}`);
});
await asSuperuser();
await check("audit_logs rejects updates even from the database owner", async () => {
  await expectError(`update public.audit_logs set action = 'x'`, [], "AUDIT_LOG_IMMUTABLE");
});

log("Staff scoping:");
await asUser(U.ownerA);
await check("owner invites staff to property 1 only", async () => {
  await db.query(`select public.invite_employee('Nhân viên', 'staff@test.vn', null, 'STAFF', array[$1]::uuid[])`, [ctx.p1]);
});
await asUser(U.staff);
await check("staff accepts invite and sees only assigned property; no payments", async () => {
  await expectError(`select public.accept_employee_invites()`, [], "permission denied");
  const inv = await one(`select invitation_id from public.my_pending_invitations() where kind = 'employee'`);
  assertEq(await one(`select public.accept_employee_invite($1)`, [inv]), U.ownerA, "accepted (owner id)");
  assertEq(await one(`select count(*) from public.properties`), 1, "properties");

  assertEq(await one(`select count(*) from public.rooms`), 2, "rooms (A101, A102)");
  assertEq(await one(`select count(*) from public.payments`), 0, "payments");
  await expectError(`select public.issue_invoice($1, current_date + 5)`, [ctx.inv1], "FORBIDDEN");
});
await check("staff can record a reading in an assigned room only", async () => {
  await db.query(
    `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by)
     values ($1, $2, 'electricity', $3::date, 100, 180, $4)`,
    [U.ownerA, ctx.r1, period, U.staff],
  );
  await expectError(
    `insert into public.utility_readings (owner_id, room_id, utility_type, period, previous_value, current_value, recorded_by)
     values ($1, $2, 'electricity', $3::date, 100, 180, $4)`,
    [U.ownerA, ctx.r3, period, U.staff],
    "row-level security",
  );
});
await check("session context resolves employer as owner scope", async () => {
  const c = await one(`select public.current_session_context()`);
  assertEq(c.owner_id, U.ownerA, "owner_id");
  if (!c.roles.includes("STAFF")) throw new Error(`roles ${c.roles}`);
});

// ── once-per-statement RLS (migration *_rls_performance.sql): same visible sets as the per-row helpers ──
log("RLS performance policies (semantics):");
const RLS_TABLES = ["rooms", "tenants", "rental_contracts", "contract_tenants", "utility_readings", "invoices",
  "invoice_items", "payments", "maintenance_requests", "audit_logs"];
async function countsAs(userId, where = () => "true") {
  if (userId) await asUser(userId);
  else await asSuperuser();
  const out = {};
  for (const t of RLS_TABLES) out[t] = Number(await one(`select count(*) from public.${t} where ${where(t)}`));
  return out;
}
const ownerAOnly = (t) => (t === "audit_logs" ? `owner_id = '${U.ownerA}'` : `owner_id = '${U.ownerA}'`);
await check("OWNER sees exactly all of its own rows on every replaced table", async () => {
  const expected = await countsAs(null, ownerAOnly);
  const actual = await countsAs(U.ownerA);
  for (const t of RLS_TABLES) assertEq(actual[t], expected[t], t);
  if (!expected.invoices || !expected.invoice_items || !expected.payments) throw new Error("fixture has no billing rows");
});
await check("STAFF sees exactly the rows of rooms in assigned properties", async () => {
  const assigned = (t) => {
    const rooms = `(select id from public.rooms where owner_id = '${U.ownerA}' and property_id = '${ctx.p1}')`;
    if (t === "rooms") return `id in ${rooms}`;
    if (t === "invoice_items") return `invoice_id in (select id from public.invoices where room_id in ${rooms})`;
    if (["rental_contracts", "utility_readings", "invoices", "maintenance_requests"].includes(t)) return `room_id in ${rooms}`;
    if (t === "tenants") return "false"; // name + phone only, through tenant_contacts()
    if (t === "contract_tenants") return `owner_id = '${U.ownerA}'`; // all roles of the owner
    return "false"; // payments + audit_logs: not visible to STAFF
  };
  const expected = await countsAs(null, assigned);
  const actual = await countsAs(U.staff);
  for (const t of RLS_TABLES) assertEq(actual[t], expected[t], t);
  if (!expected.invoices || !expected.utility_readings) throw new Error("fixture: staff should see some invoices/readings");
});
await asSuperuser();
const managerId = "f0000000-0000-4000-8000-00000000000f";
await db.query(
  `insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
   values ($1, 'manager@test.vn', '{"full_name":"Quản lý"}', now())`,
  [managerId],
);
await asUser(U.ownerA);
await db.query(`select public.invite_employee('Quản lý', 'manager@test.vn', null, 'MANAGER', array[$1]::uuid[])`, [ctx.p1]);
await check("MANAGER sees all owner rows except audit logs (OWNER-only)", async () => {
  await asUser(managerId);
  const inv = await one(`select invitation_id from public.my_pending_invitations() where kind = 'employee'`);
  assertEq(await one(`select public.accept_employee_invite($1)`, [inv]), U.ownerA, "accepted (owner id)");
  const expected = await countsAs(null, (t) => (t === "audit_logs" ? "false" : ownerAOnly(t)));
  const actual = await countsAs(managerId);
  for (const t of RLS_TABLES) assertEq(actual[t], expected[t], t);
});
await check("owner B still sees none of owner A's rows on the replaced tables", async () => {
  const actual = await countsAs(U.ownerB, ownerAOnly);
  for (const t of RLS_TABLES) assertEq(actual[t], 0, t);
});
await check("access is resolved once per statement (InitPlan), not per row", async () => {
  await asUser(U.ownerA);
  const plan = (await db.query(`explain select * from public.invoices`)).rows.map((r) => r["QUERY PLAN"]).join("\n");
  if (!/InitPlan/.test(plan) || /can_access_room|has_owner_access/.test(plan)) throw new Error(`unexpected plan:\n${plan}`);
});
await check("anon cannot call the new access helpers", async () => {
  await asAnon();
  await expectError(`select private.accessible_owner_ids()`, [], "permission denied");
});
await asUser(U.staff);

// renter portal + platform admin features (contract requests, ratings, owner lock, plans, monitoring, realtime)
await runPortalAdminChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });

// owner operations: manual SePay matching, contract renewal, employee lock, first-run setup writes
await runOwnerOpsChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });

// billing integrity fixes (final month after termination, reversal → queue, overpaid excess, 0 đ invoices, bank routing)
await runBillingIntegrityChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });

// bulk room creation + handover equipment (room_assets)
await runRoomBatchChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
await runRoomLifecycleChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
await runAuditFixChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runBatch2Checks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runAiUsageChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runHandoverChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runContractLegalChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runContractAmendmentChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runConsentResidenceChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runVacancyListingChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runReviewFixChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runStaffScopeChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runRenterHistoryChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runQrWorkplaceChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runPushChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runOwnerWorkflowChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runSupplementaryInvoiceChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asServiceRole, asAnon, U, ctx, managerId });
  await runBatch3Checks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asAnon });
  await runEmployeeSyncChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asAnon });
  await runAdminVisibilityChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asAnon });
  await runReadingShareChecks({ db, log, one, check, assertEq, expectError, asUser, asSuperuser, asAnon });

log("Seed data:");
await asUser("22222222-2222-4222-8222-222222222222");
await check("dev tenant from seed.sql sees exactly its issued invoice", async () => {
  assertEq(await one(`select count(*) from public.invoices where status = 'issued'`), 1, "issued invoices");
  assertEq(await one(`select total_amount from public.invoices`), 3906000, "total");
});

log("Anonymous:");
await asAnon();
await check("anon reads active plans only; nothing else", async () => {
  assertEq(await one(`select count(*) from public.subscription_plans`), 3, "plans");
  await expectError(`select count(*) from public.properties`, [], "permission denied");
  await expectError(`select public.current_session_context()`, [], "permission denied");
});

await asSuperuser();
log("");
log(`Result: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  log(`Failed: ${failures.join("; ")}`);
  process.exit(1);
}
