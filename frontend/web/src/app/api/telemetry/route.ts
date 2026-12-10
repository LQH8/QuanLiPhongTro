import { NextResponse, type NextRequest } from "next/server";
import { TELEMETRY_LIMITS, telemetryBatchSchema } from "@smarthost/schemas";
import { errorResponse } from "@/lib/server/http";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logger } from "@/lib/observability/logger";
import { RATE_LIMITS, rateLimitAll } from "@/lib/observability/rate-limit";
import { clientIpFrom, sanitizeRequestId } from "@/lib/observability/request-context";
import { ingestTelemetry } from "@/lib/observability/telemetry";

/**
 * Telemetry ingestion (docs/LOGGING_ARCHITECTURE.md §4): bounded batches (≤50 events, ≤32 KB), rate limited per IP
 * and per user, one INSERT per batch, idempotent by event_id. Best effort — 202 means "accepted", clients retry
 * on 429/503 with backoff. Security/audit events never come through here.
 */
function limited(retryAfterSeconds: number, code: "RATE_LIMITED" | "EXTERNAL_SERVICE_ERROR", message: string, status: 429 | 503) {
  const res = errorResponse(status, code, message);
  res.headers.set("Retry-After", String(retryAfterSeconds));
  return res;
}

export async function POST(request: NextRequest) {
  const requestId = sanitizeRequestId(request.headers.get("x-request-id")) ?? crypto.randomUUID();

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > TELEMETRY_LIMITS.maxBodyBytes) return errorResponse(413, "VALIDATION_ERROR", "Payload quá lớn.");
  const raw = await request.text();
  if (Buffer.byteLength(raw) > TELEMETRY_LIMITS.maxBodyBytes) return errorResponse(413, "VALIDATION_ERROR", "Payload quá lớn.");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return errorResponse(400, "VALIDATION_ERROR", "JSON không hợp lệ.");
  }
  const parsed = telemetryBatchSchema.safeParse(json);
  if (!parsed.success) return errorResponse(400, "VALIDATION_ERROR", "Dữ liệu sự kiện không hợp lệ.");

  // Optional attribution: local JWT verification, no Auth round-trip. Anonymous telemetry is allowed (IP-limited).
  let userId: string | null = null;
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { data } = await supabase.auth.getClaims();
    userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  }

  const checks: Parameters<typeof rateLimitAll>[0] = [[RATE_LIMITS.telemetryPerIp, clientIpFrom(request.headers)]];
  if (userId) checks.push([RATE_LIMITS.telemetryPerUser, userId]);
  const rl = await rateLimitAll(checks);
  if (!rl.allowed) return limited(rl.retryAfterSeconds, "RATE_LIMITED", "Gửi quá nhiều sự kiện.", 429);

  const result = await ingestTelemetry(parsed.data, userId, requestId);
  if (!result.ok) {
    logger.warn("telemetry.ingest_failed", { requestId, events: parsed.data.events.length });
    return limited(5, "EXTERNAL_SERVICE_ERROR", "Tạm thời không ghi được sự kiện.", 503);
  }
  return NextResponse.json(
    { accepted: result.accepted, duplicates: result.duplicates, stored: result.stored },
    { status: 202, headers: { "Cache-Control": "no-store", "x-request-id": requestId } },
  );
}
