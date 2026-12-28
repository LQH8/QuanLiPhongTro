import "server-only";
import { createClient } from "@supabase/supabase-js";
import { createDataSource } from "@smarthost/api-client";
import { can } from "@smarthost/shared";
import type { SmartHostDataSource } from "@smarthost/types";
import { getDataSource } from "@/lib/data";
import { isDemoMode, serverEnv } from "@/lib/env";
import { getSessionUser } from "@/lib/auth/session";
import { demoSessionUser } from "@/lib/auth/demo";
import type { AiAudience, AiToolContext } from "./tools";

export interface AiCaller {
  userId: string;
  audience: AiAudience;
  ctx: AiToolContext;
}

/**
 * Who is asking, and what they may read. Identity comes ONLY from the session (web cookie) or a verified
 * Supabase access token (mobile). ownerId/userId are never taken from the request body.
 */
export async function resolveAiCaller(request: Request, wanted: AiAudience | undefined): Promise<AiCaller | null> {
  // 1) Web: cookie session (demo role cookie or Supabase session).
  const user = await getSessionUser();
  if (user) {
    const ds = await getDataSource();
    const ownerSide = !!user.ownerId && can(user.roles, "ai.use");
    const tenant = user.roles.includes("TENANT");
    if (ownerSide && (wanted !== "tenant" || !tenant)) {
      return { userId: user.id, audience: "owner", ctx: { ds, ownerId: user.ownerId! } };
    }
    if (tenant) return { userId: user.id, audience: "tenant", ctx: { ds, userId: user.id } };
    return null;
  }

  // 2) Mobile app (tenant): Bearer <supabase access token>, verified with Supabase Auth; RLS applies to every read.
  const auth = request.headers.get("authorization");
  const env = serverEnv();
  if (auth?.startsWith("Bearer ") && env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && !isDemoMode()) {
    const token = auth.slice(7).trim();
    const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await client.auth.getUser(token);
    if (!data.user) return null;
    const { data: roles } = await client.from("user_roles").select("role").eq("user_id", data.user.id);
    if (!(roles ?? []).some((r: { role: string }) => r.role === "TENANT")) return null;
    const ds: SmartHostDataSource = createDataSource({ mode: "supabase", client });
    return { userId: data.user.id, audience: "tenant", ctx: { ds, userId: data.user.id } };
  }

  // 3) Demo mode only: the mobile demo has no sign-in, so it acts as the sample tenant (sample data, never real).
  if (isDemoMode() && wanted === "tenant" && request.headers.get("x-homi-client") === "mobile") {
    const demoTenant = demoSessionUser("TENANT");
    const ds = await getDataSource();
    return { userId: demoTenant.id, audience: "tenant", ctx: { ds, userId: demoTenant.id } };
  }
  return null;
}
