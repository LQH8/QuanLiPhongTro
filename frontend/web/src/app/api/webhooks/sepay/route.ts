import { NextResponse } from "next/server";
import { ownerOfSepayKey, processSepayWebhook, verifySepayAuthorization } from "@smarthost/api-client/server";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { errorResponse } from "@/lib/server/http";
import { RATE_LIMITS, rateLimit } from "@/lib/observability/rate-limit";
import { clientIpFrom } from "@/lib/observability/request-context";

const MAX_BODY_BYTES = 64 * 1024;

/**
 * SePay bank-transfer webhook. Verifies `Authorization: Apikey <key>` in constant time, reads the RAW body,
 * then hands off to processSepayWebhook (idempotent on provider transaction id). Never trusts the client
 * for payment confirmation.
 *
 * Two kinds of key: the platform key (env, any registered account) and a landlord's own key created in Cài đặt, which
 * only counts for that landlord's accounts. Details: payment-integration skill.
 */
export async function POST(request: Request) {
  const env = serverEnv();
  // Throttle per source IP BEFORE checking the key, so the API key cannot be guessed at high speed.
  const rl = await rateLimit(RATE_LIMITS.webhookPerIp, clientIpFrom(request.headers));
  if (!rl.allowed) {
    const res = errorResponse(429, "RATE_LIMITED", "Too many requests");
    res.headers.set("Retry-After", String(rl.retryAfterSeconds));
    return res;
  }
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return errorResponse(413, "VALIDATION_ERROR", "Payload too large");
  }
  const authorization = request.headers.get("authorization");
  const admin = createSupabaseAdminClient();
  const isPlatformKey = Boolean(env.SEPAY_WEBHOOK_API_KEY) && verifySepayAuthorization(authorization, env.SEPAY_WEBHOOK_API_KEY ?? "");
  let keyOwnerId: string | null = null;
  if (!isPlatformKey) {
    if (!admin) return errorResponse(503, "NOT_CONFIGURED", "Webhook is not configured");
    const found = await ownerOfSepayKey(admin, authorization);
    if (found.failed) return errorResponse(500, "INTERNAL_ERROR", "Temporary error"); // SePay retries
    if (!found.ownerId) return errorResponse(401, "UNAUTHENTICATED", "Invalid API key");
    keyOwnerId = found.ownerId;
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return errorResponse(413, "VALIDATION_ERROR", "Payload too large");

  if (!admin) return errorResponse(503, "NOT_CONFIGURED", "Database is not configured");

  const result = await processSepayWebhook(admin, raw, keyOwnerId);
  return NextResponse.json(result.body, { status: result.httpStatus, headers: { "Cache-Control": "no-store" } });
}
