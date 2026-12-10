/**
 * Test 1 — Smoke: 10 VUs. Verifies the scripts, auth, every page group and (unless SKIP_TELEMETRY=1) health + telemetry.
 * Tier A always; Tier B (login + PostgREST read + one write) only when SUPABASE_URL + TEST_USERS_FILE are set.
 */
import exec from "k6/execution";
import { BASE_URL, SKIP_TELEMETRY, SUMMARY_TREND_STATS, SUPABASE_URL, assertSafeTargets, env, envInt, personaForVu, thresholds } from "../lib/config.js";
import { journeyFor, signIn } from "../lib/app.js";
import { health, makeEvents, sendBatch } from "../lib/telemetry.js";
import { dataTierReads, loadTestUsers, login, rpc } from "../lib/supabase.js";
import { makeSummary } from "../lib/summary.js";

assertSafeTargets([BASE_URL, SUPABASE_URL]);
const tierB = !!(SUPABASE_URL && env("TEST_USERS_FILE", ""));
const users = tierB ? loadTestUsers() : [];

export const options = {
  // keep the session cookie (and any cookies the server refreshes) across iterations; k6 resets the jar per iteration by default
  noCookiesReset: true,
  scenarios: {
    app: { executor: "constant-vus", vus: envInt("VUS", 10), duration: env("SMOKE_DURATION", "1m"), exec: "app" },
    ...(tierB ? { data: { executor: "per-vu-iterations", vus: 2, iterations: 3, exec: "data" } } : {}),
  },
  summaryTrendStats: SUMMARY_TREND_STATS,
  thresholds: thresholds({ read: true, write: !SKIP_TELEMETRY || tierB, login: tierB, telemetry: false }),
};

export function app() {
  const persona = personaForVu();
  signIn(persona);
  if (exec.vu.iterationInScenario === 0) health();
  journeyFor(persona);
  sendBatch(makeEvents(5, { persona }));
}

export function data() {
  const user = users[exec.scenario.iterationInTest % users.length];
  const token = login(user);
  if (!token) return;
  dataTierReads(token);
  if (user.room_id) {
    rpc(token, "create_maintenance_request", {
      p_room_id: user.room_id,
      p_title: "[load-test] smoke",
      p_description: "Tạo bởi k6 smoke test — xóa sau khi kiểm thử",
      p_category: "other",
      p_priority: "low",
    }, "pg_write_maintenance");
  }
}

export const handleSummary = makeSummary("01-smoke");
