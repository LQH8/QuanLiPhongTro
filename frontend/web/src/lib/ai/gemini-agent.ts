import { ApiError, FinishReason, ThinkingLevel, type Content, type FunctionCall, type GoogleGenAI, type Part } from "@google/genai";
import { MAX_TOKENS, MAX_TOOL_ROUNDS, executeTool, finishAnswer, type AgentEvent, type AgentStats, type ChatTurn } from "./agent";
import { geminiFunctionDeclarations, type AiTool, type AiToolContext } from "./tools";

export interface RunGeminiAgentOptions {
  client: Pick<GoogleGenAI, "models">;
  model: string;
  system: string;
  tools: readonly AiTool[];
  ctx: AiToolContext;
  history: ChatTurn[];
  emit: (e: AgentEvent) => void;
  signal?: AbortSignal;
}

/** Finish reasons that mean the model (or Google's filters) declined to answer. */
const REFUSED = new Set<string>([
  FinishReason.SAFETY, FinishReason.RECITATION, FinishReason.BLOCKLIST, FinishReason.PROHIBITED_CONTENT, FinishReason.SPII,
]);

/**
 * Manual function-calling loop on the Gemini Developer API (stateless `generateContentStream`: the history is sent
 * each round, nothing is stored server-side). Same contract as the Claude loop: read-only tools, at most
 * MAX_TOOL_ROUNDS rounds, text streamed as it arrives, tool output never shown to the user.
 *
 * Within one question the model's parts are replayed exactly as received — Gemini requires the `thoughtSignature`
 * attached to function-call parts to come back unchanged. All function responses of a round go back in ONE user turn.
 */
export async function runGeminiAgent(o: RunGeminiAgentOptions): Promise<AgentStats> {
  const stats: AgentStats = { rounds: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, stopReason: null };
  const contents: Content[] = o.history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] }));
  const functionDeclarations = geminiFunctionDeclarations(o.tools);
  let sawText = false;

  try {
    for (;;) {
      if (stats.rounds >= MAX_TOOL_ROUNDS) {
        o.emit({ type: "error", code: "AI_TOO_MANY_STEPS", message: "Câu hỏi cần quá nhiều bước tra cứu. Bạn hỏi cụ thể hơn giúp mình nhé." });
        return stats;
      }
      stats.rounds += 1;

      const stream = await o.client.models.generateContentStream({
        model: o.model,
        contents,
        config: {
          systemInstruction: o.system,
          tools: [{ functionDeclarations }],
          maxOutputTokens: MAX_TOKENS,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: o.signal,
        },
      });

      const modelParts: Part[] = [];
      const calls: FunctionCall[] = [];
      let finish: string | null = null;
      let blocked = false;
      let usage: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number } | undefined;
      for await (const chunk of stream) {
        if (chunk.promptFeedback?.blockReason) blocked = true;
        if (chunk.usageMetadata) usage = chunk.usageMetadata;
        const candidate = chunk.candidates?.[0];
        if (candidate?.finishReason) finish = candidate.finishReason;
        for (const part of candidate?.content?.parts ?? []) {
          modelParts.push(part);
          if (part.functionCall) calls.push(part.functionCall);
          else if (part.text && !part.thought) {
            sawText = true;
            o.emit({ type: "text", text: part.text });
          }
        }
      }
      stats.inputTokens += usage?.promptTokenCount ?? 0;
      stats.outputTokens += (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
      stats.cacheReadTokens += usage?.cachedContentTokenCount ?? 0;
      stats.stopReason = blocked ? "prompt_blocked" : finish;

      if (blocked || (finish && REFUSED.has(finish))) {
        o.emit({ type: "error", code: "AI_REFUSED", message: "Mình không thể hỗ trợ yêu cầu này." });
        return stats;
      }
      if (calls.length === 0) {
        finishAnswer(o.emit, { sawText, truncated: finish === FinishReason.MAX_TOKENS });
        return stats;
      }

      contents.push({ role: "model", parts: modelParts });
      for (const c of calls) {
        const tool = o.tools.find((t) => t.name === c.name);
        o.emit({ type: "tool", name: c.name ?? "", label: tool?.label ?? "Đang tra cứu" });
      }
      const results = await Promise.all(calls.map((c) => executeTool(o.tools, o.ctx, c.name ?? "", c.args ?? {})));
      contents.push({
        role: "user",
        parts: results.map((r, i) => ({
          functionResponse: {
            ...(calls[i]!.id ? { id: calls[i]!.id } : {}),
            name: calls[i]!.name,
            response: r.ok ? { output: r.content } : { error: r.content },
          },
        })),
      });
    }
  } catch (err) {
    if (o.signal?.aborted) return stats;
    if (err instanceof ApiError && err.status === 429) {
      o.emit({ type: "error", code: "AI_RATE_LIMITED", message: "Trợ lý đang bận. Bạn thử lại sau ít phút nhé." });
    } else {
      o.emit({ type: "error", code: "AI_UNAVAILABLE", message: "Trợ lý tạm thời không phản hồi. Bạn thử lại sau nhé." });
    }
    stats.stopReason = err instanceof ApiError ? `api_error_${err.status}` : "exception";
    return stats;
  }
}
