/** Custom metrics. Trends are time-based (ms); every request is also tagged with `group` (endpoint group). */
import { Counter, Rate, Trend } from "k6/metrics";

export const readLatency = new Trend("read_latency", true);
export const writeLatency = new Trend("write_latency", true);
export const loginLatency = new Trend("login_latency", true);
export const telemetryLatency = new Trend("telemetry_latency", true);

/** 1 when status >= 500 (or connection failure, status 0). Requirement: < 1%. */
export const http5xx = new Rate("http_5xx");
/** Login failed because of the SYSTEM (5xx / timeout) — not wrong password, not rate limiting. */
export const loginSystemErrors = new Rate("login_system_errors");
export const loginRateLimited = new Counter("login_rate_limited");
export const authRedirects = new Counter("auth_redirects");

export const eventsSent = new Counter("events_sent");
export const eventsResent = new Counter("events_resent");
export const eventsAccepted = new Counter("events_accepted");
export const eventsDuplicates = new Counter("events_duplicates");
/** Events in batches that did NOT get a 202 (lost unless the client retries). Requirement: 0 after retries. */
export const eventsUnacknowledged = new Counter("events_unacknowledged");
export const telemetry429 = new Counter("telemetry_rate_limited");
