import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { bearerMatches, errorResponse } from "@/lib/server/http";

/**
 * Liveness (public): GET /api/health → 200 `{status, time}` while the process serves requests. No dependencies,
 * no configuration details (SEC-021: the data mode is not disclosed publicly).
 * Readiness (internal): GET /api/health?deep=1 with `Authorization: Bearer <CRON_SECRET>` → also probes the database
 * through PostgREST (2 s timeout) and reports the data mode; 503 if the database is unreachable. Without a valid
 * token the deep check is refused (401), so anonymous callers cannot use it to generate database load.
 */
export async function GET(request: NextRequest) {
  const time = new Date().toISOString();
  if (request.nextUrl.searchParams.get("deep") !== "1") {
    return NextResponse.json({ status: "ok", time }, { headers: { "Cache-Control": "no-store" } });
  }

  const env = serverEnv();
  if (!bearerMatches(request.headers.get("authorization"), env.CRON_SECRET)) {
    return errorResponse(401, "UNAUTHENTICATED", "Unauthorized");
  }

  const body: { status: "ok" | "degraded"; time: string; mode: string; db: "ok" | "error" | "skipped"; dbLatencyMs?: number } = {
    status: "ok",
    time,
    mode: env.DATA_MODE,
    db: "skipped",
  };
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    const started = Date.now();
    try {
      const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      // anon may read active plans (public pricing) — a cheap, RLS-safe probe
      const probe = client.from("subscription_plans").select("id").limit(1);
      const timeout = new Promise<{ error: Error }>((r) => setTimeout(() => r({ error: new Error("timeout") }), 2000));
      const { error } = await Promise.race([probe, timeout]);
      body.db = error ? "error" : "ok";
    } catch {
      body.db = "error";
    }
    body.dbLatencyMs = Date.now() - started;
    if (body.db === "error") body.status = "degraded";
  }
  return NextResponse.json(body, { status: body.status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
