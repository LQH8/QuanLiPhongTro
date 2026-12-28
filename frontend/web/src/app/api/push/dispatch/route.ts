import { after, NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { bearerMatches, errorResponse } from "@/lib/server/http";
import { dispatchPush, pushConfig } from "@/lib/server/push";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Called by the database (pg_net, migration 20270101000100) when a notification was written for someone with a device.
 * Carries no data: it only means "look at the queue". Answers at once and sends afterwards.
 */
export async function POST(request: Request) {
  const { PUSH_DISPATCH_SECRET } = serverEnv();
  if (!PUSH_DISPATCH_SECRET) return errorResponse(503, "NOT_CONFIGURED", "Push is not configured");
  if (!bearerMatches(request.headers.get("authorization"), PUSH_DISPATCH_SECRET)) {
    return errorResponse(401, "UNAUTHENTICATED", "Invalid secret");
  }
  const config = pushConfig();
  const admin = createSupabaseAdminClient();
  if (!config || !admin) return errorResponse(503, "NOT_CONFIGURED", "Push is not configured");
  after(async () => {
    const { error } = await dispatchPush(admin, config);
    if (error) console.error("[push] dispatch failed", error);
  });
  return NextResponse.json({ ok: true }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
