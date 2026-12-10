/** Test 2 — Normal load: 100 concurrent users for NORMAL_DURATION (default 10m), realistic think time. */
import { BASE_URL, SKIP_TELEMETRY, SUMMARY_TREND_STATS, assertSafeTargets, env, envInt, personaForVu, thresholds } from "../lib/config.js";
import { journeyFor, signIn } from "../lib/app.js";
import { makeEvents, sendBatch } from "../lib/telemetry.js";
import { makeSummary } from "../lib/summary.js";

assertSafeTargets([BASE_URL]);

export const options = {
  // keep the session cookie (and any cookies the server refreshes) across iterations; k6 resets the jar per iteration by default
  noCookiesReset: true,
  scenarios: {
    normal: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: env("RAMP", "1m"), target: envInt("VUS", 100) },
        { duration: env("NORMAL_DURATION", "10m"), target: envInt("VUS", 100) },
        { duration: "30s", target: 0 },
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

export const handleSummary = makeSummary("02-normal");
