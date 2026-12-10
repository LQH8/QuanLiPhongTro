/**
 * Test 5 — Continuous log ingestion: INGEST_VUS (default 1,000) users, each producing ~1 event / EVENT_INTERVAL_S (5 s),
 * buffered client-side and sent in batches of BATCH_SIZE (default 5) → one request every BATCH_SIZE×5 s per user.
 * 1,000 users × 1 event/5 s ≈ 200 events/s ≈ 40 requests/s. A share of batches (DUP_RATE) is re-sent with the SAME
 * event_ids to prove idempotency: they must be reported as duplicates, never stored twice.
 * Zero-loss check afterwards: count stored rows WHERE props->>'load_run_id' = RUN_ID — must equal events_accepted.
 */
import { sleep } from "k6";
import { BASE_URL, SUMMARY_TREND_STATS, assertSafeTargets, env, envFloat, envInt } from "../lib/config.js";
import { makeEvents, sendBatch } from "../lib/telemetry.js";
import { makeSummary } from "../lib/summary.js";

assertSafeTargets([BASE_URL]);
const BATCH = envInt("BATCH_SIZE", 5);
const INTERVAL = envFloat("EVENT_INTERVAL_S", 5) * BATCH;
const DUP_RATE = envFloat("DUP_RATE", 0.05);
const MAX_RETRIES = envInt("MAX_RETRIES", 3);

export const options = {
  // keep the session cookie (and any cookies the server refreshes) across iterations; k6 resets the jar per iteration by default
  noCookiesReset: true,
  scenarios: {
    ingest: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: env("RAMP", "2m"), target: envInt("INGEST_VUS", 1000) },
        { duration: env("HOLD", "10m"), target: envInt("INGEST_VUS", 1000) },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "1m",
    },
  },
  summaryTrendStats: SUMMARY_TREND_STATS,
  thresholds: {
    telemetry_latency: ["p(95)<1000", "p(99)<2000"],
    http_5xx: ["rate<0.01"],
    checks: ["rate>0.99"],
  },
};

let last = null;

export default function () {
  // stagger first send so 1,000 VUs don't fire in lockstep
  if (last === null) sleep(Math.random() * INTERVAL);
  const events = makeEvents(BATCH, { scenario: "ingestion" });
  // client behaviour under test: retry with exponential backoff + jitter, same event_ids (idempotent)
  let ok = false;
  for (let attempt = 0; attempt <= MAX_RETRIES && !ok; attempt++) {
    if (attempt > 0) sleep(Math.min(30, 2 ** attempt) * (0.5 + Math.random()));
    ok = sendBatch(events, { resend: attempt > 0 });
  }
  if (last && Math.random() < DUP_RATE) sendBatch(last, { resend: true });
  last = events;
  sleep(INTERVAL * (0.8 + Math.random() * 0.4));
}

export const handleSummary = makeSummary("05-log-ingestion");
