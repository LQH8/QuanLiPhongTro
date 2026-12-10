/**
 * Test 6 — Stress: step past the 1,000-VU target (STEP every STEP_DURATION up to STRESS_MAX) to find where latency
 * and errors break, then drop to 100 VUs for RECOVERY to observe recovery. Thresholds are reported, not used to abort,
 * so the run reaches the breaking point. Run with `--out csv=tests/load/results/stress.csv` and analyse per time bucket:
 *   node tests/load/tools/analyze-timeline.mjs tests/load/results/stress.csv
 * NEVER run against production. Requires explicit approval for any shared environment.
 */
import { BASE_URL, SKIP_TELEMETRY, SUMMARY_TREND_STATS, assertSafeTargets, env, envInt, personaForVu, thresholds } from "../lib/config.js";
import { journeyFor, signIn } from "../lib/app.js";
import { makeEvents, sendBatch } from "../lib/telemetry.js";
import { makeSummary } from "../lib/summary.js";

assertSafeTargets([BASE_URL]);
const MAX = envInt("STRESS_MAX", 3000);
const STEP = envInt("STEP", 500);
const STEP_DURATION = env("STEP_DURATION", "3m");

const stages = [];
for (let v = STEP; v <= MAX; v += STEP) {
  stages.push({ duration: "1m", target: v }, { duration: STEP_DURATION, target: v });
}
stages.push({ duration: "1m", target: 100 }, { duration: env("RECOVERY", "5m"), target: 100 }, { duration: "30s", target: 0 });

export const options = {
  // keep the session cookie (and any cookies the server refreshes) across iterations; k6 resets the jar per iteration by default
  noCookiesReset: true,
  scenarios: { stress: { executor: "ramping-vus", startVUs: 0, stages, gracefulRampDown: "30s" } },
  summaryTrendStats: SUMMARY_TREND_STATS,
  thresholds: thresholds({ read: true, write: !SKIP_TELEMETRY, telemetry: false }),
};

export default function () {
  const persona = personaForVu();
  signIn(persona);
  journeyFor(persona);
  sendBatch(makeEvents(5, { persona }));
}

export const handleSummary = makeSummary("06-stress");
