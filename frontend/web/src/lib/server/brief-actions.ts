"use server";

/**
 * Tổng quan › Bản tin sáng. Facts come from the caller's own data source (RLS). The AI wording costs one use of the
 * plan quota; without AI, quota, permission or a trustworthy answer the same facts are shown as a plain template.
 */
import { fail, ok } from "@smarthost/api-client";
import { can } from "@smarthost/shared";
import type { ActionResult } from "@smarthost/types";
import { writeBrief } from "@/lib/ai/brief-engine";
import { loadBriefFacts } from "@/lib/ai/brief-facts";
import { numbersAreGrounded, templateBrief } from "@/lib/ai/morning-brief";
import { ownerUsageMeter } from "@/lib/ai/usage";
import { getSessionUser } from "@/lib/auth/session";
import { getDataSource } from "@/lib/data";
import { isAiConfigured, isDemoMode } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { RATE_LIMITS, rateLimitAll } from "@/lib/observability/rate-limit";

export interface MorningBrief {
  date: string;
  lines: string[];
  source: "ai" | "auto";
}

export async function morningBriefAction(): Promise<ActionResult<MorningBrief>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  if (!user.ownerId || !can(user.roles, "dashboard.view")) return fail("FORBIDDEN", "Bạn không có quyền xem bản tin này.");
  try {
    const facts = await loadBriefFacts(await getDataSource(), user.ownerId);
    const auto = ok<MorningBrief>({ date: facts.date, lines: templateBrief(facts), source: "auto" });
    if (isDemoMode() || !isAiConfigured() || !can(user.roles, "ai.use")) return auto;
    if (!(await rateLimitAll([[RATE_LIMITS.aiPerUser, user.id]])).allowed) return auto;
    const meter = await ownerUsageMeter(user.ownerId);
    const quota = meter ? await meter.check() : null;
    if (quota && !quota.allowed) return auto;

    const call = await writeBrief(facts);
    const good = call.text !== null && numbersAreGrounded(call.text, facts);
    await meter?.record({ rounds: 1, inputTokens: call.inputTokens, outputTokens: call.outputTokens, cacheReadTokens: 0, stopReason: call.error }, good);
    logger.info("ai.brief", { outcome: call.error ?? (good ? "ok" : "rejected"), tokensIn: call.inputTokens, tokensOut: call.outputTokens });
    if (!good) return auto;
    return ok({ date: facts.date, lines: call.text!.split("\n").map((l) => l.trim()).filter(Boolean), source: "ai" });
  } catch {
    logger.warn("ai.brief.failed", {});
    return fail("INTERNAL_ERROR", "Chưa lập được bản tin lúc này. Thử lại sau.");
  }
}
