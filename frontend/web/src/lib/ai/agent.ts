import Anthropic from "@anthropic-ai/sdk";
import { formatVND } from "@smarthost/shared";
import type { AiTool, AiToolContext } from "./tools";
import { toolDefinitions } from "./tools";

/** Events streamed to the client. Text only — never raw tool output. */
export type AgentEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string; label: string }
  | { type: "done" }
  | { type: "error"; code: "AI_UNAVAILABLE" | "AI_RATE_LIMITED" | "AI_REFUSED" | "AI_TOO_MANY_STEPS"; message: string };

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AgentStats {
  rounds: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  stopReason: string | null;
}

export interface RunAgentOptions {
  client: Pick<Anthropic, "beta">;
  model: string;
  useFallback: boolean;
  system: string;
  tools: readonly AiTool[];
  ctx: AiToolContext;
  history: ChatTurn[];
  emit: (e: AgentEvent) => void;
  signal?: AbortSignal;
}

/**
 * Hard limits: tool rounds per question, and output tokens per round. Thinking counts toward max_tokens, so the
 * ceiling stays generous; a cut answer is flagged to the user (see finishAnswer), never passed off as complete.
 */
export const MAX_TOOL_ROUNDS = 5;
export const MAX_TOKENS = 8_000;

/**
 * Money goes to the model already formatted ("4.468.200 ₫"): every `…VND` number in a tool result becomes the exact
 * string the screens show, so the model copies it instead of re-writing digits (a live run rounded 4.468.200 to
 * 4.468.000 when given the raw number).
 */
export function serializeToolResult(data: unknown): string {
  return JSON.stringify(data, (key, value) => (typeof value === "number" && key.endsWith("VND") ? formatVND(value) : value));
}

export const TRUNCATED_NOTE = "\n\n_(Câu trả lời dài nên bị cắt bớt. Bạn hỏi hẹp lại, ví dụ theo một tòa hoặc một tháng, để xem đủ.)_";
export const EMPTY_ANSWER_MESSAGE = "Trợ lý chưa đưa ra được câu trả lời. Bạn hỏi lại, nói rõ hơn một chút nhé.";

/**
 * End of a question with no further tool call. An answer cut by the token limit gets a visible note; a question that
 * produced no text at all (empty turn, or the limit hit while still thinking) is an error, not a silent "done".
 */
export function finishAnswer(emit: (e: AgentEvent) => void, o: { sawText: boolean; truncated: boolean }): void {
  if (!o.sawText) {
    emit({ type: "error", code: "AI_UNAVAILABLE", message: EMPTY_ANSWER_MESSAGE });
    return;
  }
  if (o.truncated) emit({ type: "text", text: TRUNCATED_NOTE });
  emit({ type: "done" });
}

/** Outcome of one tool call, provider-neutral: `content` is what goes back to the model. */
export interface ToolOutcome {
  ok: boolean;
  content: string;
}

/**
 * Run one tool call (shared by the Claude and Gemini loops). The model's arguments are untrusted: they are validated
 * with the tool's zod schema; bad arguments or failures go back to the model as an error result, never thrown.
 */
export async function executeTool(tools: readonly AiTool[], ctx: AiToolContext, name: string, input: unknown): Promise<ToolOutcome> {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return { ok: false, content: `Không có công cụ "${name}".` };
  const parsed = tool.input.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
    return { ok: false, content: `Tham số không hợp lệ: ${issues}` };
  }
  try {
    return { ok: true, content: serializeToolResult(await tool.run(ctx, parsed.data)) };
  } catch {
    return { ok: false, content: "Không đọc được dữ liệu lúc này." };
  }
}

async function runTool(
  tools: readonly AiTool[],
  ctx: AiToolContext,
  block: Anthropic.Beta.BetaToolUseBlock,
): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
  const r = await executeTool(tools, ctx, block.name, block.input);
  return r.ok
    ? { type: "tool_result", tool_use_id: block.id, content: r.content }
    : { type: "tool_result", tool_use_id: block.id, is_error: true, content: r.content };
}

/**
 * Manual tool-use loop (Messages API, streamed). The model only READS through the tools; nothing here writes data.
 * History from the client is plain text; within one question the full content (incl. thinking/tool blocks) is replayed.
 */
export async function runAgent(o: RunAgentOptions): Promise<AgentStats> {
  const stats: AgentStats = { rounds: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, stopReason: null };
  const messages: Anthropic.Beta.BetaMessageParam[] = o.history.map((t) => ({ role: t.role, content: t.content }));
  const toolDefs = toolDefinitions(o.tools);
  let sawText = false;

  try {
    for (;;) {
      if (stats.rounds >= MAX_TOOL_ROUNDS) {
        o.emit({ type: "error", code: "AI_TOO_MANY_STEPS", message: "Câu hỏi cần quá nhiều bước tra cứu. Bạn hỏi cụ thể hơn giúp mình nhé." });
        return stats;
      }
      stats.rounds += 1;

      const stream = o.client.beta.messages.stream(
        {
          model: o.model,
          max_tokens: MAX_TOKENS,
          system: [{ type: "text", text: o.system, cache_control: { type: "ephemeral" } }],
          tools: toolDefs,
          messages,
          output_config: { effort: "low" },
          ...(o.useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        },
        { signal: o.signal },
      );
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta" && event.delta.text) {
          sawText = true;
          o.emit({ type: "text", text: event.delta.text });
        }
      }
      const message = await stream.finalMessage();
      stats.inputTokens += message.usage.input_tokens;
      stats.outputTokens += message.usage.output_tokens;
      stats.cacheReadTokens += message.usage.cache_read_input_tokens ?? 0;
      stats.stopReason = message.stop_reason;

      if (message.stop_reason === "refusal") {
        o.emit({ type: "error", code: "AI_REFUSED", message: "Mình không thể hỗ trợ yêu cầu này." });
        return stats;
      }
      const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (message.stop_reason !== "tool_use" || toolUses.length === 0) {
        finishAnswer(o.emit, { sawText, truncated: message.stop_reason === "max_tokens" });
        return stats;
      }

      messages.push({ role: "assistant", content: message.content });
      for (const b of toolUses) {
        const tool = o.tools.find((t) => t.name === b.name);
        o.emit({ type: "tool", name: b.name, label: tool?.label ?? "Đang tra cứu" });
      }
      const results = await Promise.all(toolUses.map((b) => runTool(o.tools, o.ctx, b)));
      messages.push({ role: "user", content: results }); // all results in ONE message
    }
  } catch (err) {
    if (o.signal?.aborted) return stats;
    if (err instanceof Anthropic.RateLimitError) {
      o.emit({ type: "error", code: "AI_RATE_LIMITED", message: "Trợ lý đang bận. Bạn thử lại sau ít phút nhé." });
    } else {
      o.emit({ type: "error", code: "AI_UNAVAILABLE", message: "Trợ lý tạm thời không phản hồi. Bạn thử lại sau nhé." });
    }
    stats.stopReason = err instanceof Anthropic.APIError ? `api_error_${err.status ?? "network"}` : "exception";
    return stats;
  }
}
