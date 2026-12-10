#!/usr/bin/env node
/**
 * RLS performance benchmark (PGlite — NOT Supabase; numbers are relative, not production latencies).
 *
 * 1. Applies all migrations except *_rls_performance.sql  → "current" policies (baseline).
 * 2. Seeds ~290k synthetic rows (1 large owner: 300 rooms / ~25k invoices; 49 small owners).
 * 3. Times the hot queries the app issues (backend/api/src/supabase/supabase-data-source.ts)
 *    as OWNER / MANAGER / STAFF / TENANT: median of 5 runs + EXPLAIN ANALYZE execution time.
 * 4. Applies backend/supabase/migrations/*_rls_performance.sql as the candidate
 *    and repeats. Row counts must be IDENTICAL per query × role — otherwise semantics changed → exit 1.
 *
 * Usage: node scripts/bench-rls.mjs            (writes scripts/bench-results/rls-<date>.md)
 */
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { SHIM, createDb, migrationFiles, migrationsDir, readSql, root, sessions } from "./lib/pglite-supabase.mjs";

const RUNS = 5;
const db = createDb();
const { asSuperuser, asUser } = sessions(db);
const log = (m) => process.stdout.write(`${m}\n`);

// ── schema ──────────────────────────────────────────────────────────────────
log("Applying migrations (baseline = without *_rls_performance.sql)…");
await db.exec(SHIM);
const all = await migrationFiles();
const perfFile = all.find((f) => /_rls_performance\.sql$/.test(f));
for (const f of all.filter((f) => f !== perfFile)) await db.exec(await readSql(path.join(migrationsDir, f)));

// ── seed ────────────────────────────────────────────────────────────────────
const U = {
  owner: "10000000-0000-4000-8000-000000000001",
  manager: "20000000-0000-4000-8000-000000000002",
  staff: "30000000-0000-4000-8000-000000000003",
  tenant: "40000000-0000-4000-8000-000000000004",
};
log("Seeding synthetic data…");
const t0 = Date.now();
await asSuperuser();
await db.exec(`
create schema bench;
create function bench.code(n bigint) returns text language sql immutable as $$
  select 'SH' || string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', ((n >> (5 * i)) & 31)::int + 1, 1), '' order by i desc)
  from generate_series(0, 7) i $$;

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
select case when g = 1 then '${U.owner}'::uuid else gen_random_uuid() end, 'owner' || g || '@bench.local',
       jsonb_build_object('full_name', 'Owner ' || g, 'account_type', 'OWNER'), now()
from generate_series(1, 50) g;
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('${U.manager}', 'manager@bench.local', '{"full_name":"Manager"}', now()),
  ('${U.staff}', 'staff@bench.local', '{"full_name":"Staff"}', now()),
  ('${U.tenant}', 'tenant@bench.local', '{"full_name":"Tenant","account_type":"TENANT"}', now());

create table bench.owner as
  select (regexp_match(email, 'owner(\\d+)@'))[1]::int as n, id from auth.users where email like 'owner%@bench.local';

set session_replication_role = replica;   -- skip triggers (audit, plan limits) for bulk load; data is consistent by construction

insert into public.properties (owner_id, name, address, province)
select o.id, 'P' || o.n || '-' || p, 'Đường ' || p, 'Hà Nội'
from bench.owner o, generate_series(1, case when o.n = 1 then 5 else 1 end) p;

insert into public.buildings (owner_id, property_id, name, code, floors_count)
select p.owner_id, p.id, 'Tòa ' || b, 'B' || b, case when o.n = 1 then 5 else 1 end
from public.properties p join bench.owner o on o.id = p.owner_id, generate_series(1, case when o.n = 1 then 2 else 1 end) b;

insert into public.floors (owner_id, building_id, name, level)
select b.owner_id, b.id, 'Tầng ' || l, l from public.buildings b, generate_series(1, b.floors_count) l;

insert into public.rooms (owner_id, property_id, building_id, floor_id, code, base_rent_amount, deposit_amount, status)
select f.owner_id, b.property_id, b.id, f.id, 'R' || f.level || lpad(r::text, 2, '0'), 3000000, 3000000, 'occupied'
from public.floors f join public.buildings b on b.id = f.building_id join bench.owner o on o.id = f.owner_id,
     generate_series(1, case when o.n = 1 then 6 else 10 end) r;

create table bench.rt as
  select r.id as room_id, r.owner_id, gen_random_uuid() as tenant_id, gen_random_uuid() as contract_id,
         row_number() over (order by r.owner_id, r.code, r.id) as rn
  from public.rooms r;

insert into public.tenants (id, owner_id, full_name, phone)
select tenant_id, owner_id, 'Người thuê ' || rn, '09' || lpad(rn::text, 8, '0') from bench.rt;
insert into public.rental_contracts (id, owner_id, room_id, primary_tenant_id, contract_no, start_date, end_date, rent_amount, status)
select contract_id, owner_id, room_id, tenant_id, 'HD' || rn, current_date - 3650, current_date + (rn % 400)::int, 3000000, 'active'
from bench.rt;
insert into public.contract_tenants (owner_id, contract_id, tenant_id, is_primary, joined_at)
select owner_id, contract_id, tenant_id, true, current_date - 3650 from bench.rt;

create table bench.inv as
  select gen_random_uuid() as id, rt.owner_id, rt.contract_id, rt.room_id, rt.tenant_id,
         (date_trunc('month', current_date) - make_interval(months => m))::date as period, m,
         row_number() over (order by rt.rn, m) as n
  from bench.rt rt join bench.owner o on o.id = rt.owner_id,
       generate_series(0, case when o.n = 1 then 83 else 47 end) m;

insert into public.invoices (id, owner_id, contract_id, room_id, tenant_id, invoice_no, period, issue_date, due_date,
                             status, subtotal_amount, discount_amount, total_amount, paid_amount, payment_code, issued_at)
select id, owner_id, contract_id, room_id, tenant_id, 'INV' || n, period, period + 4, period + 9, s.status,
       4000000, 0, 4000000, case when s.status = 'paid' then 4000000 else 0 end, bench.code(n), period + 4
from bench.inv,
     lateral (select case when m = 0 then (array['paid', 'issued', 'overdue'])[(n % 3) + 1]
                          when m = 1 and n % 10 = 0 then 'overdue' else 'paid' end as status) s;

insert into public.invoice_items (owner_id, invoice_id, item_type, description, quantity, unit_price_amount, amount, sort_order)
select i.owner_id, i.id, x.t, x.d, 1, x.a, x.a, x.o
from bench.inv i, (values ('rent', 'Tiền phòng', 3000000, 0), ('electricity', 'Tiền điện', 500000, 1),
                          ('water', 'Tiền nước', 300000, 2), ('service', 'Dịch vụ', 200000, 3)) x(t, d, a, o);

insert into public.payments (owner_id, invoice_id, amount, method, status, paid_at)
select owner_id, id, total_amount, 'bank_transfer', 'confirmed', (period + 6)::timestamptz
from public.invoices where status = 'paid';

insert into public.employees (owner_id, user_id, full_name, email, role, status, joined_at) values
  ('${U.owner}', '${U.manager}', 'Quản lý', 'manager@bench.local', 'MANAGER', 'active', now()),
  ('${U.owner}', '${U.staff}', 'Nhân viên', 'staff@bench.local', 'STAFF', 'active', now());
insert into public.employee_assignments (owner_id, employee_id, property_id)
select e.owner_id, e.id, (select id from public.properties where owner_id = '${U.owner}' order by name limit 1)
from public.employees e where e.user_id = '${U.staff}';

update public.tenants set user_id = '${U.tenant}'
where id = (select tenant_id from bench.rt where owner_id = '${U.owner}' order by rn limit 1);

set session_replication_role = origin;
analyze;
`);
const counts = (
  await db.query(`select (select count(*) from public.invoices) inv, (select count(*) from public.invoice_items) items,
                         (select count(*) from public.payments) pay, (select count(*) from public.rooms) rooms,
                         (select count(*) from public.invoices where owner_id = $1) big_inv`, [U.owner])
).rows[0];
const total = Number(counts.inv) + Number(counts.items) + Number(counts.pay);
log(`  invoices ${counts.inv} · items ${counts.items} · payments ${counts.pay} · rooms ${counts.rooms} · ` +
    `large owner invoices ${counts.big_inv} · total ${total} rows (${((Date.now() - t0) / 1000).toFixed(1)}s)`);

// ── fixtures for parameters ─────────────────────────────────────────────────
const one = async (sql, p = []) => Object.values((await db.query(sql, p)).rows[0] ?? {})[0];
const P = {
  owner: U.owner,
  period: await one(`select date_trunc('month', current_date)::date::text`),
  start: await one(`select (date_trunc('month', current_date) - interval '5 months')::date::text`),
  startTs: await one(`select ((date_trunc('month', current_date) - interval '5 months')::date)::text || 'T00:00:00+07:00'`),
  soon: await one(`select (current_date + 30)::text`),
  invoiceId: await one(`select id from public.invoices where owner_id = $1 order by period desc, id limit 1`, [U.owner]),
  invoiceIds: (await db.query(`select id from public.invoices where owner_id = $1 order by period desc, id limit 20`, [U.owner])).rows.map((r) => r.id),
  tenantContracts: (await db.query(`select ct.contract_id from public.contract_tenants ct join public.tenants t on t.id = ct.tenant_id where t.user_id = $1`, [U.tenant])).rows.map((r) => r.contract_id),
};

// ── queries (mirror supabase-data-source.ts) ────────────────────────────────
const OWNER_SIDE = [
  ["invoices · list all (listInvoices)", `select * from public.invoices where owner_id = $1 order by period desc`, () => [P.owner]],
  ["invoices · by period", `select * from public.invoices where owner_id = $1 and period = $2 order by period desc`, () => [P.owner, P.period]],
  ["invoices · open (dashboard)", `select * from public.invoices where owner_id = $1 and status in ('issued','partially_paid','overdue')`, () => [P.owner]],
  ["invoices · revenue 6 months", `select period, total_amount, status from public.invoices where owner_id = $1 and period >= $2 and status <> 'void'`, () => [P.owner, P.start]],
  ["payments · revenue 6 months", `select amount, paid_at from public.payments where owner_id = $1 and status = 'confirmed' and paid_at >= $2`, () => [P.owner, P.startTs]],
  ["payments · list all (listPayments)", `select * from public.payments where owner_id = $1 order by paid_at desc`, () => [P.owner]],
  ["rooms · by owner", `select id, status from public.rooms where owner_id = $1`, () => [P.owner]],
  ["contracts · count expiring", `select count(*) from public.rental_contracts where owner_id = $1 and status = 'active' and end_date <= $2`, () => [P.owner, P.soon]],
  ["invoice_items · one invoice", `select * from public.invoice_items where invoice_id = $1 order by sort_order`, () => [P.invoiceId]],
  ["invoice_items · 20 invoices", `select * from public.invoice_items where invoice_id = any($1::uuid[])`, () => [P.invoiceIds]],
];
const TENANT_SIDE = [
  ["tenant · invoices of own contracts", `select * from public.invoices where contract_id = any($1::uuid[]) and status <> 'draft' order by period desc`, () => [P.tenantContracts]],
  ["tenant · items of own latest invoice", `select * from public.invoice_items where invoice_id = (select id from public.invoices where contract_id = any($1::uuid[]) order by period desc limit 1)`, () => [P.tenantContracts]],
];
const ROLES = [
  ["OWNER", U.owner, OWNER_SIDE],
  ["MANAGER", U.manager, OWNER_SIDE],
  ["STAFF", U.staff, OWNER_SIDE],
  ["TENANT", U.tenant, TENANT_SIDE],
];

async function measure(label) {
  const out = [];
  for (const [role, uid, queries] of ROLES) {
    for (const [name, sql, params] of queries) {
      await asUser(uid);
      const args = params();
      const rows = (await db.query(sql, args)).rows; // warm-up
      const times = [];
      for (let i = 0; i < RUNS; i++) {
        const s = performance.now();
        await db.query(sql, args);
        times.push(performance.now() - s);
      }
      times.sort((a, b) => a - b);
      const plan = (await db.query(`explain (analyze, buffers) ${sql}`, args)).rows.map((r) => r["QUERY PLAN"]).join("\n");
      const exec = Number(/Execution Time: ([\d.]+)/.exec(plan)?.[1] ?? NaN);
      const n = /count\(\*\)/.test(sql) ? Number(Object.values(rows[0])[0]) : rows.length;
      out.push({ key: `${role}|${name}`, role, name, rows: n, median: times[Math.floor(RUNS / 2)], exec, plan });
    }
  }
  await asSuperuser();
  log(`  measured ${out.length} query×role combinations (${label})`);
  return out;
}

log("Measuring current policies…");
const before = await measure("current");
if (!perfFile) throw new Error("no backend/supabase/migrations/*_rls_performance.sql to benchmark");
const candFile = path.join(migrationsDir, perfFile);
log(`Applying candidate: ${path.relative(root, candFile)}`);
await db.exec(await readSql(candFile));
log("Measuring candidate policies…");
const after = await measure("candidate");

// ── report ──────────────────────────────────────────────────────────────────
const fmt = (v) => (Number.isFinite(v) ? v.toFixed(1) : "—");
let mismatch = 0;
const lines = [
  `# RLS benchmark — ${new Date().toISOString().slice(0, 10)}`,
  "",
  `Engine: PGlite (Postgres in WASM, single connection) — **relative numbers only, not Supabase latencies.**`,
  `Data: ${counts.inv} invoices · ${counts.items} items · ${counts.pay} payments · ${counts.rooms} rooms (${total} rows); ` +
    `large owner: ${counts.big_inv} invoices / 300 rooms. Median of ${RUNS} runs (client wall time) + EXPLAIN ANALYZE execution time.`,
  `Candidate: \`${path.relative(root, candFile).replaceAll("\\", "/")}\``,
  "",
  "| Query | Role | Rows | Current median ms | Candidate median ms | Speed-up | Current exec ms | Candidate exec ms |",
  "|---|---|---:|---:|---:|---:|---:|---:|",
];
for (const b of before) {
  const a = after.find((x) => x.key === b.key);
  if (!a || a.rows !== b.rows) mismatch++;
  const rowsCell = a && a.rows === b.rows ? String(b.rows) : `**${b.rows} ≠ ${a?.rows}**`;
  lines.push(`| ${b.name} | ${b.role} | ${rowsCell} | ${fmt(b.median)} | ${fmt(a?.median)} | ${a ? (b.median / a.median).toFixed(1) + "×" : "—"} | ${fmt(b.exec)} | ${fmt(a?.exec)} |`);
}
const pick = (arr, key) => arr.find((x) => x.key === key)?.plan ?? "";
lines.push("", "## Plan excerpt — `invoices · list all`, OWNER", "", "Current:", "```", pick(before, "OWNER|invoices · list all (listInvoices)"), "```",
  "", "Candidate:", "```", pick(after, "OWNER|invoices · list all (listInvoices)"), "```",
  "", "## Plan excerpt — `invoices · list all`, STAFF", "", "Current:", "```", pick(before, "STAFF|invoices · list all (listInvoices)"), "```",
  "", "Candidate:", "```", pick(after, "STAFF|invoices · list all (listInvoices)"), "```");
if (mismatch) lines.push("", `**SEMANTIC MISMATCH in ${mismatch} combination(s) — candidate is NOT equivalent.**`);

const outDir = path.join(root, "scripts", "bench-results");
if (!existsSync(outDir)) await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, `rls-${new Date().toISOString().slice(0, 10)}.md`);
await writeFile(outFile, lines.join("\n") + "\n", "utf8");
log("\n" + lines.slice(0, lines.indexOf("## Plan excerpt — `invoices · list all`, OWNER")).join("\n"));
log(`Saved ${path.relative(root, outFile)}`);
process.exit(mismatch ? 1 : 0);
