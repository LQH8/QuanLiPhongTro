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
  ANTHROPIC_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  /** Claude model id for the assistant. Defaults to the current Opus (see lib/ai/client.ts). */
  AI_MODEL_DEFAULT: z.preprocess(emptyToUndefined, z.string().regex(/^claude-[a-z0-9-]+$/).optional()),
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

export function isAiConfigured(env: ServerEnv = serverEnv()): boolean {
  return Boolean(env.ANTHROPIC_API_KEY);
}
