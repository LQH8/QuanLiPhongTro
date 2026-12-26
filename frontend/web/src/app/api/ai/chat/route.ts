import { NextResponse, type NextRequest } from "next/server";
import { aiChatRequestSchema } from "@smarthost/schemas";
import { errorResponse } from "@/lib/server/http";
import { aiKeyName, isAiConfigured } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { RATE_LIMITS, rateLimitAll } from "@/lib/observability/rate-limit";
import { clientIpFrom } from "@/lib/observability/request-context";
import { aiModel, aiProvider, anthropicClient, geminiClient, supportsServerFallback } from "@/lib/ai/client";
import { resolveAiCaller } from "@/lib/ai/caller";
import { getSessionUser } from "@/lib/auth/session";
import { runAgent, type AgentEvent } from "@/lib/ai/agent";
import { runGeminiAgent } from "@/lib/ai/gemini-agent";
import { PROMPT_VERSION, systemPromptFor } from "@/lib/ai/prompts";
import { toolsFor } from "@/lib/ai/tools";
import { ownerUsageMeter, quotaExceededMessage } from "@/lib/ai/usage";

/**
 * POST /api/ai/chat — Homi assistant (read-only tools), on Gemini or Claude (AI_PROVIDER, see lib/ai/client.ts).
 * Response: NDJSON stream of AgentEvent (web), or one JSON `{ reply }` when the client sends `Accept: application/json` (mobile).
 * Logs metadata only (provider, model, tokens, rounds, latency) — never the conversation text.
 * Owner-side questions count against the plan's monthly AI quota (lib/ai/usage.ts): checked before the model is
 * called, recorded after it answered (or at least billed tokens). Tenant questions are rate-limited only.
 */
const MAX_BODY_BYTES = 64 * 1024;

export async function POST(request: NextRequest) {
  if (!isAiConfigured()) return errorResponse(503, "NOT_CONFIGURED", `Trợ lý AI chưa được bật trên máy chủ (thiếu ${aiKeyName()}).`);

  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return errorResponse(413, "VALIDATION_ERROR", "Nội dung quá dài.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return errorResponse(400, "VALIDATION_ERROR", "JSON không hợp lệ.");
  }
  const parsed = aiChatRequestSchema.safeParse(json);
  if (!parsed.success) return errorResponse(400, "VALIDATION_ERROR", "Câu hỏi không hợp lệ hoặc quá dài.");

  const caller = await resolveAiCaller(request, parsed.data.audience);
  if (!caller) {
    return (await getSessionUser())
      ? errorResponse(403, "FORBIDDEN", "Tài khoản của bạn chưa được cấp quyền dùng trợ lý AI.")
      : errorResponse(401, "UNAUTHENTICATED", "Bạn cần đăng nhập để dùng trợ lý.");
  }

  const rl = await rateLimitAll([
    [RATE_LIMITS.aiPerUser, caller.userId],
    [RATE_LIMITS.aiPerIp, clientIpFrom(request.headers)],
  ]);
  if (!rl.allowed) {
    const res = errorResponse(429, "RATE_LIMITED", "Bạn hỏi hơi nhiều. Đợi vài phút rồi hỏi tiếp nhé.");
    res.headers.set("Retry-After", String(rl.retryAfterSeconds));
    return res;
  }

  const meter = caller.audience === "owner" && caller.ctx.ownerId ? await ownerUsageMeter(caller.ctx.ownerId) : null;
  const quota = meter ? await meter.check() : null;
  if (quota && !quota.allowed) return errorResponse(403, "PLAN_LIMIT_REACHED", quotaExceededMessage(quota));

  const provider = aiProvider();
  const model = aiModel(provider);
  const started = Date.now();
  const common = {
    model,
    system: systemPromptFor(caller.audience),
    tools: toolsFor(caller.audience),
    ctx: caller.ctx,
    history: parsed.data.messages,
    signal: request.signal,
  };
  const run = (send: (e: AgentEvent) => void) => {
    let answered = false;
    const emit = (e: AgentEvent) => {
      if (e.type === "done") answered = true;
      send(e);
    };
    return (provider === "gemini"
      ? runGeminiAgent({ ...common, client: geminiClient(), emit })
      : runAgent({ ...common, client: anthropicClient(), useFallback: supportsServerFallback(model), emit })
    ).then(async (stats) => {
      // field names avoid "token" so the log redactor keeps these usage counters
      logger.info("ai.chat", {
        audience: caller.audience, provider, model, prompt: PROMPT_VERSION, rounds: stats.rounds, stopReason: stats.stopReason,
        usageIn: stats.inputTokens, usageOut: stats.outputTokens, usageCacheRead: stats.cacheReadTokens, latencyMs: Date.now() - started,
      });
      await meter?.record(stats, answered);
    });
  };

  // Mobile: one JSON answer.
  if ((request.headers.get("accept") ?? "").includes("application/json")) {
    let reply = "";
    let error: Extract<AgentEvent, { type: "error" }> | null = null;
    await run((e) => {
      if (e.type === "text") reply += e.text;
      if (e.type === "error") error = e;
    });
    const err = error as Extract<AgentEvent, { type: "error" }> | null;
    if (err && !reply) return errorResponse(err.code === "AI_RATE_LIMITED" ? 429 : 502, "EXTERNAL_SERVICE_ERROR", err.message);
    return NextResponse.json({ reply: err ? `${reply}\n\n${err.message}` : reply }, { headers: { "Cache-Control": "no-store" } });
  }

  // Web: stream events as NDJSON.
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          // client went away
        }
      };
      await run(emit);
      try {
        controller.close();
      } catch {
        // already closed
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
