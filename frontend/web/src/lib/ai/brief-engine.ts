import "server-only";
/** One stateless text call for the morning brief, on the configured provider. Sends BriefFacts only (no personal data). */
import Anthropic from "@anthropic-ai/sdk";
import { ThinkingLevel } from "@google/genai";
import { aiModel, aiProvider, anthropicClient, geminiClient } from "./client";
import { BRIEF_SYSTEM, briefPrompt, type BriefFacts } from "./morning-brief";

export interface BriefCall {
  text: string | null;
  error: "rate_limited" | "refused" | "unavailable" | null;
  inputTokens: number;
  outputTokens: number;
}
/** thinking tokens count toward this, so it is well above the ~200 tokens the text needs */
const MAX_OUTPUT_TOKENS = 1_500;

export async function writeBrief(facts: BriefFacts): Promise<BriefCall> {
  const none = { text: null, inputTokens: 0, outputTokens: 0 };
  if (aiProvider() === "gemini") {
    try {
      const res = await geminiClient().models.generateContent({
        model: aiModel("gemini"),
        contents: [{ role: "user", parts: [{ text: briefPrompt(facts) }] }],
        config: { systemInstruction: BRIEF_SYSTEM, maxOutputTokens: MAX_OUTPUT_TOKENS, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
      const u = res.usageMetadata;
      const usage = { inputTokens: u?.promptTokenCount ?? 0, outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) };
      if (res.promptFeedback?.blockReason) return { text: null, error: "refused", ...usage };
      const cut = res.candidates?.[0]?.finishReason === "MAX_TOKENS";
      return { text: cut ? null : res.text?.trim() || null, error: null, ...usage };
    } catch (err) {
      return { ...none, error: (err as { status?: number }).status === 429 ? "rate_limited" : "unavailable" };
    }
  }
  try {
    const m = await anthropicClient().beta.messages.create({
      model: aiModel("anthropic"),
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: "low" },
      system: BRIEF_SYSTEM,
      messages: [{ role: "user", content: briefPrompt(facts) }],
    });
    const usage = { inputTokens: m.usage.input_tokens, outputTokens: m.usage.output_tokens };
    if (m.stop_reason === "refusal") return { text: null, error: "refused", ...usage };
    const text = m.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return { text: m.stop_reason === "max_tokens" ? null : text || null, error: null, ...usage };
  } catch (err) {
    return { ...none, error: err instanceof Anthropic.RateLimitError ? "rate_limited" : "unavailable" };
  }
}
