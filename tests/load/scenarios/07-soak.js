/**
 * Test 7 — Soak: steady SOAK_VUS (default 300) for SOAK_DURATION (default 2h) to surface memory/connection leaks,
 * growing queues, slow DB degradation and log-storage growth. Watch server RSS, DB connections and table sizes
 * during the run (docs/PRODUCTION_MONITORING.md); export a timeline with --out csv and analyse drift.
 */
import { BASE_URL, SKIP_TELEMETRY, SUMMARY_TREND_STATS, assertSafeTargets, env, envInt, personaForVu, thresholds } from "../lib/config.js";
import { journeyFor, signIn } from "../lib/app.js";
import { makeEvents, sendBatch } from "../lib/telemetry.js";
import { makeSummary } from "../lib/summary.js";

assertSafeTargets([BASE_URL]);
const VUS = envInt("SOAK_VUS", 300);

export const options = {
  // keep the session cookie (and any cookies the server refreshes) across iterations; k6 resets the jar per iteration by default
  noCookiesReset: true,
  scenarios: {
    soak: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "5m", target: VUS },
        { duration: env("SOAK_DURATION", "2h"), target: VUS },
        { duration: "2m", target: 0 },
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

export const handleSummary = makeSummary("07-soak");
