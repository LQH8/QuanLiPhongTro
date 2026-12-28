import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSchemaMissing } from "@smarthost/api-client";
import { isDemoMode } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AgentStats } from "./agent";

export interface AiQuota {
  used: number;
  /** null = unlimited plan */
  quota: number | null;
  allowed: boolean;
}

/**
 * Monthly AI usage of one owner (owner + managers + staff share the plan's ai_monthly_quota). Backed by the
 * SECURITY DEFINER functions of migration 20261226000200, called with the user's own session (RLS applies).
 *
 * Fails OPEN: if the functions are missing (migration not applied yet) or the call errors, the question goes
 * through and a warning is logged — the quota is a plan limit, not a security boundary; access control stays in
 * resolveAiCaller + RLS.
 */
export interface AiUsageMeter {
  check(): Promise<AiQuota | null>;
  record(stats: AgentStats, answered: boolean): Promise<void>;
}

export function usageMeterFor(client: SupabaseClient, ownerId: string): AiUsageMeter {
  return {
    async check() {
      const { data, error } = await client.rpc("ai_quota_status", { p_owner_id: ownerId });
      if (error) {
        logger.warn("ai.quota.unavailable", { reason: isSchemaMissing(error) ? "schema_missing" : (error.code ?? "error") });
        return null;
      }
      const q = data as { used?: number; quota?: number | null; allowed?: boolean } | null;
      if (!q || typeof q.used !== "number") return null;
      return { used: q.used, quota: q.quota ?? null, allowed: q.allowed !== false };
    },
    async record(stats, answered) {
      // only questions the provider actually billed: an outage before the first token costs the owner nothing
      if (stats.inputTokens <= 0) return;
      const { error } = await client.rpc("record_ai_usage", {
        p_owner_id: ownerId,
        p_tokens_in: stats.inputTokens,
        p_tokens_out: stats.outputTokens,
        p_answered: answered,
      });
      if (error) logger.warn("ai.usage.not_recorded", { reason: isSchemaMissing(error) ? "schema_missing" : (error.code ?? "error") });
    },
  };
}

/** Meter for an owner-side caller in Supabase mode; null in demo mode (sample data, nothing is recorded). */
export async function ownerUsageMeter(ownerId: string): Promise<AiUsageMeter | null> {
  if (isDemoMode()) return null;
  const client = await createSupabaseServerClient();
  return client ? usageMeterFor(client, ownerId) : null;
}

export function quotaExceededMessage(q: AiQuota): string {
  return `Gói hiện tại đã dùng hết ${q.quota ?? q.used} lượt hỏi trợ lý AI của tháng này. Nâng cấp gói ở mục Gói dịch vụ hoặc chờ sang tháng sau nhé.`;
}
