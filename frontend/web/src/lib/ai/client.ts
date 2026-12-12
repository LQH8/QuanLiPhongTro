import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { serverEnv } from "@/lib/env";

/** Default assistant model; override with AI_MODEL_DEFAULT (server env). */
export const DEFAULT_AI_MODEL = "claude-opus-5-5";

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

export function aiModel(): string {
  return serverEnv().AI_MODEL_DEFAULT ?? DEFAULT_AI_MODEL;
}

export function supportsServerFallback(model: string): boolean {
  return FALLBACK_MODELS.has(model);
}

let client: Anthropic | null = null;

/** Server-only Anthropic client. The API key never leaves the server. */
export function anthropicClient(): Anthropic {
  client ??= new Anthropic({ apiKey: serverEnv().ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 });
  return client;
}
