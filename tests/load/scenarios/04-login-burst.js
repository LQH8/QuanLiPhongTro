/**
 * Test 4 — Login burst (Tier B, Supabase Auth directly). Arrival-rate executor: logins/second ramp, then
 * a recovery window. Each iteration = 1 password sign-in with a DIFFERENT test account (round-robin).
 * Measures auth latency; system errors (5xx/timeouts) are separated from rate limiting (429).
 * NOTE: Supabase Auth applies its own per-IP sign-in rate limits (xác minh với tài liệu Supabase) — a single
 * k6 machine will hit them; that is expected and reported as login_rate_limited, not as a system failure.
 */
import exec from "k6/execution";
import { SUMMARY_TREND_STATS, SUPABASE_URL, assertSafeTargets, env, envInt } from "../lib/config.js";
import { loadTestUsers, login, requireSupabase } from "../lib/supabase.js";
import { makeSummary } from "../lib/summary.js";

requireSupabase();
assertSafeTargets([SUPABASE_URL]);
const users = loadTestUsers();
const PEAK = envInt("LOGIN_PEAK_RATE", 20); // logins per second at peak

export const options = {
  // keep the session cookie (and any cookies the server refreshes) across iterations; k6 resets the jar per iteration by default
  noCookiesReset: true,
  scenarios: {
    burst: {
      executor: "ramping-arrival-rate",
      startRate: 1,
      timeUnit: "1s",
      preAllocatedVUs: envInt("PRE_VUS", 50),
      maxVUs: envInt("MAX_VUS", 500),
      stages: [
        { duration: "1m", target: Math.ceil(PEAK / 4) },
        { duration: "1m", target: Math.ceil(PEAK / 2) },
        { duration: env("PEAK_DURATION", "2m"), target: PEAK },
        { duration: "30s", target: 1 },
        { duration: env("RECOVERY", "2m"), target: 1 }, // recovery: latency should return to baseline
      ],
    },
  },
  summaryTrendStats: SUMMARY_TREND_STATS,
  thresholds: {
    login_latency: ["p(95)<2000"],
    login_system_errors: ["rate<0.01"],
    http_5xx: ["rate<0.01"],
  },
};

export default function () {
  login(users[exec.scenario.iterationInTest % users.length]);
}

export const handleSummary = makeSummary("04-login-burst");
