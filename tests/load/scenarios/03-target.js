/**
 * Test 3 — Target load: ramp 100 → 500 → 1,000 VUs and HOLD 1,000 for HOLD (default 15m).
 * Mix ≈ 70% owner-side (10% of those MANAGER), 25% tenant, 5% admin; think time 3–8 s; telemetry batch per journey.
 */
import { BASE_URL, SKIP_TELEMETRY, SUMMARY_TREND_STATS, assertSafeTargets, env, envInt, personaForVu, thresholds } from "../lib/config.js";
import { journeyFor, signIn } from "../lib/app.js";
import { makeEvents, sendBatch } from "../lib/telemetry.js";
import { makeSummary } from "../lib/summary.js";

assertSafeTargets([BASE_URL]);
const TARGET = envInt("TARGET_VUS", 1000);

export const options = {
  // keep the session cookie (and any cookies the server refreshes) across iterations; k6 resets the jar per iteration by default
  noCookiesReset: true,
  scenarios: {
    target: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: env("RAMP_1", "2m"), target: 100 },
        { duration: env("RAMP_2", "3m"), target: Math.min(500, TARGET) },
        { duration: env("RAMP_3", "3m"), target: TARGET },
        { duration: env("HOLD", "15m"), target: TARGET },
        { duration: env("RAMP_DOWN", "2m"), target: 0 },
      ],
      gracefulRampDown: "30s",
    },
  },
  summaryTrendStats: SUMMARY_TREND_STATS,
  thresholds: thresholds({ read: true, write: !SKIP_TELEMETRY, telemetry: !SKIP_TELEMETRY }),
};

export default function () {
  const persona = personaForVu();
  signIn(persona);
  journeyFor(persona);
  sendBatch(makeEvents(5, { persona }));
}

export const handleSummary = makeSummary("03-target");
