import { z } from "zod";

/**
 * Environment contract for the web app. Validated lazily (not at import time) so `next build`
 * works without secrets; each feature checks what it needs and degrades honestly.
 */
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const serverEnvSchema = z.object({
  DATA_MODE: z.preprocess(emptyToUndefined, z.enum(["demo", "supabase"]).default("supabase")),
  NEXT_PUBLIC_SUPABASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.preprocess(emptyToUndefined, z.string().min(20).optional()),
  SUPABASE_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().min(20).optional()),
  SEPAY_WEBHOOK_API_KEY: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
  CRON_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
  ID_NUMBER_HMAC_KEY: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
  /** Separate key for hashing emails in auth logs (never reuse ID_NUMBER_HMAC_KEY for another purpose). */
  LOG_HMAC_KEY: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
  /** Assistant provider. Unset: Gemini when GEMINI_API_KEY is set, otherwise Claude (see lib/ai/client.ts). */
  AI_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["gemini", "anthropic"]).optional()),
  GEMINI_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  ANTHROPIC_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  /** Model id for the assistant (gemini-… or claude-…, must match the provider). Unset: the provider default. */
  AI_MODEL_DEFAULT: z.preprocess(emptyToUndefined, z.string().regex(/^(claude|gemini)-[a-z0-9.-]+$/).optional()),
  /** Meter OCR: "ai" (default — the AI_PROVIDER vision model), "fake" (deterministic, tests/E2E), "off". */
  OCR_ENGINE: z.preprocess(emptyToUndefined, z.enum(["ai", "fake", "off"]).default("ai")),
  /** Canonical public URL (https://…) baked into printed QR stickers. Unset: the request host (dev / previews). */
  SITE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  /** Web Push key pair (`npx web-push generate-vapid-keys`). Changing it makes every device turn notifications on again. */
  VAPID_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().regex(/^[A-Za-z0-9_-]{87}$/).optional()),
  VAPID_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional()),
  /** The database sends this when it asks for waiting pushes to be sent; same value as Vault `push_dispatch_secret`. */
  PUSH_DISPATCH_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
});
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Biến môi trường không hợp lệ: ${fields}`);
  }
  // SEC-011: demo mode has no authentication (role picker + sample data). A production server refuses to run in it
  // unless the deployment explicitly opts in (e.g. a public demo site): ALLOW_DEMO_IN_PRODUCTION=1.
  if (result.data.DATA_MODE === "demo" && source.NODE_ENV === "production" && source.ALLOW_DEMO_IN_PRODUCTION !== "1") {
    throw new Error(
      "DATA_MODE=demo bị từ chối khi NODE_ENV=production (không có xác thực). Đặt DATA_MODE=supabase, " +
        "hoặc ALLOW_DEMO_IN_PRODUCTION=1 nếu đây là trang demo công khai có chủ đích.",
    );
  }
  // the fake OCR engine invents a confident reading (previous + n) — one tap from a billed number, so never in production
  if (result.data.OCR_ENGINE === "fake" && source.NODE_ENV === "production") {
    throw new Error("OCR_ENGINE=fake bị từ chối khi NODE_ENV=production. Đặt OCR_ENGINE=ai hoặc off.");
  }
  if (result.data.DATA_MODE === "demo" && source.NODE_ENV === "production") {
    console.warn(JSON.stringify({ level: "warn", msg: "env.demo_mode_in_production_allowed_explicitly" }));
  }
  return result.data;
}

let cached: ServerEnv | null = null;
export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}

export function isDemoMode(): boolean {
  return serverEnv().DATA_MODE === "demo";
}

export function isSupabaseConfigured(env: ServerEnv = serverEnv()): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export type AiProvider = "gemini" | "anthropic";

/** Explicit AI_PROVIDER wins; otherwise Gemini when its key is set, else Claude. */
export function aiProviderOf(env: ServerEnv = serverEnv()): AiProvider {
  if (env.AI_PROVIDER) return env.AI_PROVIDER;
  return env.GEMINI_API_KEY ? "gemini" : "anthropic";
}

/** Name of the key the chosen provider needs (shown to admins when it is missing). */
export function aiKeyName(env: ServerEnv = serverEnv()): "GEMINI_API_KEY" | "ANTHROPIC_API_KEY" {
  return aiProviderOf(env) === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY";
}

export function isAiConfigured(env: ServerEnv = serverEnv()): boolean {
  return aiProviderOf(env) === "gemini" ? Boolean(env.GEMINI_API_KEY) : Boolean(env.ANTHROPIC_API_KEY);
}
