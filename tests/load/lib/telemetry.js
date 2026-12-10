/**
 * Telemetry ingestion client — contract: POST {BASE_URL}/api/telemetry
 *   body {"events":[{"event_id","type","ts","props"}]}  (1–50 events, ≤ 32 KB)
 *   202 {"accepted":n,"duplicates":m,"stored":bool} · 400 invalid · 413 too large · 429 + Retry-After
 */
import http from "k6/http";
import { check } from "k6";
import { BASE_URL, RUN_ID, SKIP_TELEMETRY } from "./config.js";
import {
  eventsAccepted,
  eventsDuplicates,
  eventsResent,
  eventsSent,
  eventsUnacknowledged,
  http5xx,
  telemetry429,
  telemetryLatency,
  writeLatency,
} from "./metrics.js";

const TYPES = ["page_view", "action.click", "action.filter", "ui.dialog_open", "perf.web_vital"];

export function makeEvents(n, extraProps = {}) {
  const now = new Date().toISOString();
  const events = [];
  for (let i = 0; i < n; i++) {
    events.push({
      event_id: crypto.randomUUID(),
      type: TYPES[Math.floor(Math.random() * TYPES.length)],
      ts: now,
      // load_run_id lets you count stored rows for this run afterwards (zero-loss / zero-duplicate check)
      props: { load_run_id: RUN_ID, path: "/dashboard", ms: Math.round(Math.random() * 900), ...extraProps },
    });
  }
  return events;
}

/**
 * Send one batch. `resend` = the same event_ids were sent before (idempotency probe): they must come back as duplicates.
 * Returns true when the server acknowledged (202).
 */
export function sendBatch(events, { resend = false } = {}) {
  if (SKIP_TELEMETRY) return true;
  const res = http.post(`${BASE_URL}/api/telemetry`, JSON.stringify({ events }), {
    headers: { "Content-Type": "application/json" },
    tags: { group: "telemetry", kind: "write" },
  });
  telemetryLatency.add(res.timings.duration);
  writeLatency.add(res.timings.duration, { group: "telemetry" });
  http5xx.add(res.status === 0 || res.status >= 500, { group: "telemetry" });
  if (resend) eventsResent.add(events.length);
  else eventsSent.add(events.length);

  if (res.status === 202) {
    eventsUnacknowledged.add(0); // keep the metric populated so its threshold is always evaluated
    let body = {};
    try {
      body = res.json();
    } catch (_) {
      body = {};
    }
    eventsAccepted.add(Number(body.accepted) || 0);
    eventsDuplicates.add(Number(body.duplicates) || 0);
    check(res, {
      "telemetry: 202": () => true,
      "telemetry: counts add up": () => (Number(body.accepted) || 0) + (Number(body.duplicates) || 0) === events.length,
      ...(resend ? { "telemetry: resend is duplicate": () => (Number(body.accepted) || 0) === 0 } : {}),
    });
    return true;
  }
  if (res.status === 429) telemetry429.add(1);
  eventsUnacknowledged.add(events.length);
  check(res, { "telemetry: 202": () => false });
  return false;
}

/** GET /api/health — skipped with SKIP_TELEMETRY=1 (endpoint may not exist yet). */
export function health() {
  if (SKIP_TELEMETRY) return;
  const res = http.get(`${BASE_URL}/api/health`, { tags: { group: "health", kind: "read" } });
  http5xx.add(res.status === 0 || res.status >= 500, { group: "health" });
  check(res, { "health: 200": (r) => r.status === 200 });
}
