import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { aiProviderOf, serverEnv, type AiProvider } from "@/lib/env";

/**
 * Default assistant model per provider; override with AI_MODEL_DEFAULT (server env, must match the provider).
 * Gemini: flash-lite — measured 2026-12-13 on the demo question set at 1–4 s per answer with correct figures and
 * refusals; gemini-3.8-flash took 9–20 s per round on the same key, too slow for a chat.
 * Claude: Sonnet 5.5 ($2/$10 per MTok, half of Opus 5.5) — the assistant only reads figures through tools and answers
 * short questions at effort "low"; set AI_MODEL_DEFAULT=claude-opus-5-5 to go back to Opus.
 */
export const DEFAULT_AI_MODEL: Record<AiProvider, string> = {
  gemini: "gemini-3.5-flash-lite",
  anthropic: "claude-sonnet-5-5",
};

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). Claude only. */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

export function aiProvider(): AiProvider {
  return aiProviderOf();
}

/** The configured model, or the provider default when AI_MODEL_DEFAULT is unset or names the other provider's model. */
export function aiModel(provider: AiProvider = aiProvider()): string {
  const configured = serverEnv().AI_MODEL_DEFAULT;
  const prefix = provider === "gemini" ? "gemini-" : "claude-";
  return configured?.startsWith(prefix) ? configured : DEFAULT_AI_MODEL[provider];
}

export function supportsServerFallback(model: string): boolean {
  return FALLBACK_MODELS.has(model);
}

let anthropic: Anthropic | null = null;
let gemini: GoogleGenAI | null = null;

/** Server-only Anthropic client. The API key never leaves the server. */
export function anthropicClient(): Anthropic {
  anthropic ??= new Anthropic({ apiKey: serverEnv().ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 });
  return anthropic;
}

/**
 * Server-only Gemini client (Gemini Developer API). The API key never leaves the server. Stateless calls only
 * (`models.generateContentStream` with the history sent each time) so no conversation is stored on Google's side.
 */
export function geminiClient(): GoogleGenAI {
  gemini ??= new GoogleGenAI({
    apiKey: serverEnv().GEMINI_API_KEY,
    httpOptions: {
      timeout: 60_000,
      // short retries on transient overload only; 429 (quota) is NOT retried — it would burn quota and the user waits
      retryOptions: { attempts: 3, initialDelay: 0.5, maxDelay: 4, httpStatusCodes: [500, 502, 503, 504] },
    },
  });
  return gemini;
}
