/**
 * Tier B — data tier: Supabase Auth (GoTrue) + PostgREST directly, bypassing Next.js.
 * Endpoints/headers follow Supabase's public REST conventions (xác minh với tài liệu Supabase):
 *   POST {SUPABASE_URL}/auth/v1/token?grant_type=password   headers: apikey
 *   GET  {SUPABASE_URL}/rest/v1/<table>?select=…              headers: apikey, Authorization: Bearer <access_token>
 *   POST {SUPABASE_URL}/rest/v1/rpc/<function>                same headers, JSON args
 * Use ONLY dedicated test accounts on a non-production project.
 */
import http from "k6/http";
import { check } from "k6";
import { SharedArray } from "k6/data";
import { SUPABASE_KEY, SUPABASE_URL, env } from "./config.js";
import { http5xx, loginLatency, loginRateLimited, loginSystemErrors, readLatency, writeLatency } from "./metrics.js";

/**
 * Test accounts CSV (header required): email,password,role[,room_id]
 * Path resolved relative to THIS file — pass an absolute path in TEST_USERS_FILE. Never commit real credentials.
 */
export function loadTestUsers() {
  return new SharedArray("test-users", () => {
    const file = env("TEST_USERS_FILE", "");
    if (!file) throw new Error("TEST_USERS_FILE is required for Tier B (Supabase) scenarios");
    const lines = open(file).split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
    const header = lines.shift().split(",").map((h) => h.trim());
    return lines.map((l) => {
      const cols = l.split(",").map((c) => c.trim());
      return Object.fromEntries(header.map((h, i) => [h, cols[i] ?? ""]));
    });
  });
}

export function requireSupabase() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required for Tier B scenarios");
}

const baseHeaders = () => ({ apikey: SUPABASE_KEY, "Content-Type": "application/json" });

/** Password sign-in. Returns access token or null. Wrong password ≠ system error; 429 counted separately. */
export function login(user) {
  const res = http.post(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    JSON.stringify({ email: user.email, password: user.password }),
    { headers: baseHeaders(), tags: { group: "auth_login", kind: "login" } },
  );
  loginLatency.add(res.timings.duration);
  const systemError = res.status === 0 || res.status >= 500;
  loginSystemErrors.add(systemError);
  http5xx.add(systemError, { group: "auth_login" });
  if (res.status === 429) loginRateLimited.add(1);
  check(res, {
    "login: no system error": () => !systemError,
    "login: 200 or rate-limited": (r) => r.status === 200 || r.status === 429,
  });
  if (res.status !== 200) return null;
  try {
    return res.json("access_token");
  } catch (_) {
    return null;
  }
}

export function restGet(token, pathAndQuery, group) {
  const res = http.get(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    headers: { ...baseHeaders(), Authorization: `Bearer ${token}` },
    tags: { group, kind: "read" },
  });
  readLatency.add(res.timings.duration, { group });
  http5xx.add(res.status === 0 || res.status >= 500, { group });
  check(res, { [`${group}: 200`]: (r) => r.status === 200 });
  return res;
}

export function rpc(token, fn, args, group) {
  const res = http.post(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, JSON.stringify(args), {
    headers: { ...baseHeaders(), Authorization: `Bearer ${token}` },
    tags: { group, kind: "write" },
  });
  writeLatency.add(res.timings.duration, { group });
  http5xx.add(res.status === 0 || res.status >= 500, { group });
  check(res, { [`${group}: 2xx`]: (r) => r.status >= 200 && r.status < 300 });
  return res;
}

/** Read set used by data-tier scenarios: RLS decides which rows are visible. */
export function dataTierReads(token) {
  restGet(token, "rooms?select=id,code,status&order=code.asc&limit=50", "pg_rooms");
  restGet(token, "invoices?select=id,invoice_no,period,status,total_amount,paid_amount&order=period.desc&limit=50", "pg_invoices");
}
