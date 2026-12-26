import "server-only";
/**
 * Meter OCR engine: one stateless vision call to the configured AI provider (same keys and model as the assistant,
 * lib/ai/client.ts). The image is sent once and nothing is stored on the provider's side by us; no tenant name or
 * room code goes into the prompt. OCR_ENGINE=fake returns a deterministic answer for tests; "off" disables it.
 */
import Anthropic from "@anthropic-ai/sdk";
import { ThinkingLevel } from "@google/genai";
import { aiModel, aiProvider, anthropicClient, geminiClient } from "@/lib/ai/client";
import { isAiConfigured, serverEnv } from "@/lib/env";
import { meterPrompt, parseOcrReply, type OcrReply } from "./reply";

export interface MeterImage {
  base64: string;
  mime: string;
}

export interface OcrHint {
  utilityType: "electricity" | "water";
  previousValue: number;
}

export type OcrFailure = "disabled" | "not_configured" | "unsupported_image" | "rate_limited" | "refused" | "unavailable";

export interface OcrCall {
  reply: OcrReply | null;
  error: OcrFailure | null;
  inputTokens: number;
  outputTokens: number;
  provider: string;
}

const MAX_OUTPUT_TOKENS = 400;
const CLAUDE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function ocrAvailable(): boolean {
  const engine = serverEnv().OCR_ENGINE;
  return engine === "fake" || (engine === "ai" && isAiConfigured());
}

export async function readMeter(image: MeterImage, hint: OcrHint): Promise<OcrCall> {
  const engine = serverEnv().OCR_ENGINE;
  if (engine === "off") return { reply: null, error: "disabled", inputTokens: 0, outputTokens: 0, provider: "off" };
  if (engine === "fake") {
    // a plausible month: old value + a typical usage, high confidence
    const value = Math.trunc(hint.previousValue) + (hint.utilityType === "water" ? 5 : 123);
    return { reply: { value, confidence: 0.95, unreadable: false, notes: null }, error: null, inputTokens: 0, outputTokens: 0, provider: "fake" };
  }
  if (!isAiConfigured()) return { reply: null, error: "not_configured", inputTokens: 0, outputTokens: 0, provider: "none" };
  const prompt = meterPrompt(hint.utilityType, hint.previousValue);
  return aiProvider() === "gemini" ? readWithGemini(image, prompt) : readWithClaude(image, prompt);
}

async function readWithGemini(image: MeterImage, prompt: string): Promise<OcrCall> {
  const base = { reply: null, inputTokens: 0, outputTokens: 0, provider: "gemini" } as const;
  try {
    const res = await geminiClient().models.generateContent({
      model: aiModel("gemini"),
      contents: [{ role: "user", parts: [{ inlineData: { mimeType: image.mime, data: image.base64 } }, { text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    const usage = res.usageMetadata;
    const inputTokens = usage?.promptTokenCount ?? 0;
    const outputTokens = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
    if (res.promptFeedback?.blockReason) return { ...base, error: "refused", inputTokens, outputTokens };
    return { ...base, reply: parseOcrReply(res.text ?? ""), error: null, inputTokens, outputTokens };
  } catch (err) {
    const status = (err as { status?: number }).status;
    return { ...base, error: status === 429 ? "rate_limited" : "unavailable" };
  }
}

async function readWithClaude(image: MeterImage, prompt: string): Promise<OcrCall> {
  const base = { reply: null, inputTokens: 0, outputTokens: 0, provider: "anthropic" } as const;
  if (!CLAUDE_IMAGE_TYPES.has(image.mime)) return { ...base, error: "unsupported_image" };
  try {
    const message = await anthropicClient().beta.messages.create({
      model: aiModel("anthropic"),
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: "low" },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: image.mime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: image.base64 } },
            { type: "text", text: prompt },
          ],
        },
      ],
    });
    const inputTokens = message.usage.input_tokens;
    const outputTokens = message.usage.output_tokens;
    if (message.stop_reason === "refusal") return { ...base, error: "refused", inputTokens, outputTokens };
    const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { ...base, reply: parseOcrReply(text), error: null, inputTokens, outputTokens };
  } catch (err) {
    return { ...base, error: err instanceof Anthropic.RateLimitError ? "rate_limited" : "unavailable" };
  }
}
