import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { bearerMatches, errorResponse } from "@/lib/server/http";

/** Daily job (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`). Idempotent: DB function only moves due invoices. */
export async function GET(request: Request) {
  const env = serverEnv();
  if (!env.CRON_SECRET) return errorResponse(503, "NOT_CONFIGURED", "Cron is not configured");
  if (!bearerMatches(request.headers.get("authorization"), env.CRON_SECRET)) {
    return errorResponse(401, "UNAUTHENTICATED", "Invalid cron secret");
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return errorResponse(503, "NOT_CONFIGURED", "Database is not configured");

  const { data, error } = await admin.rpc("mark_overdue_invoices");
  if (error) {
    console.error("[cron] mark_overdue_invoices failed", error.code);
    return errorResponse(500, "INTERNAL_ERROR", "Job failed");
  }
  return NextResponse.json({ ok: true, updated: data ?? null }, { headers: { "Cache-Control": "no-store" } });
}
