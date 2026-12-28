import "server-only";
import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logger } from "./logger";

/**
 * Rate limiting (docs/PERFORMANCE_ARCHITECTURE.md §5).
 * Primary: Postgres fixed-window counters via public.rate_limit_hit (shared by all app instances — stateless app tier).
 * Fallback: per-instance in-memory window when Supabase isn't configured (demo/local) or the DB call fails —
 * weaker (per instance) but never "no limit at all".
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimitRule {
  /** logical name, e.g. "login:ip" */
  name: string;
  limit: number;
  windowSeconds: number;
}

/** Central policy table — tune from load-test results, not by guesswork. */
export const RATE_LIMITS = {
  loginPerIp: { name: "login:ip", limit: 20, windowSeconds: 300 },
  loginPerAccount: { name: "login:acct", limit: 5, windowSeconds: 900 },
  signupPerIp: { name: "signup:ip", limit: 5, windowSeconds: 3600 },
  resetPerIp: { name: "reset:ip", limit: 5, windowSeconds: 3600 },
  resetPerAccount: { name: "reset:acct", limit: 3, windowSeconds: 3600 },
  telemetryPerIp: { name: "telemetry:ip", limit: 120, windowSeconds: 60 },
  telemetryPerUser: { name: "telemetry:user", limit: 60, windowSeconds: 60 },
  webhookPerIp: { name: "webhook:ip", limit: 300, windowSeconds: 60 },
  // AI assistant: every request costs money → tight per-user and per-IP budgets.
  aiPerUser: { name: "ai:user", limit: 30, windowSeconds: 600 },
  invitePerIp: { name: "invite:ip", limit: 60, windowSeconds: 600 },
  viewingPerIp: { name: "viewing:ip", limit: 10, windowSeconds: 3600 },
  aiPerIp: { name: "ai:ip", limit: 60, windowSeconds: 600 },
} as const satisfies Record<string, RateLimitRule>;

/** Bucket keys never contain raw emails/IPs-as-PII beyond need: account keys are hashed. */
export function hashKey(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex").slice(0, 32);
}

// ── in-memory fallback (bounded) ────────────────────────────────────────────
const memory = new Map<string, { windowStart: number; hits: number }>();
const MEMORY_MAX_KEYS = 50_000;

export function memoryHit(bucket: string, rule: RateLimitRule, nowMs = Date.now()): RateLimitResult {
  const windowMs = rule.windowSeconds * 1000;
  const windowStart = Math.floor(nowMs / windowMs) * windowMs;
  const entry = memory.get(bucket);
  const hits = entry && entry.windowStart === windowStart ? entry.hits + 1 : 1;
  if (memory.size >= MEMORY_MAX_KEYS && !entry) {
    // evict expired windows first; if still full, drop the oldest insertion
    for (const [k, v] of memory) if (v.windowStart < windowStart) memory.delete(k);
    if (memory.size >= MEMORY_MAX_KEYS) memory.delete(memory.keys().next().value as string);
  }
  memory.set(bucket, { windowStart, hits });
  const allowed = hits <= rule.limit;
  return {
    allowed,
    remaining: Math.max(rule.limit - hits, 0),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((windowStart + windowMs - nowMs) / 1000)),
  };
}

export function __resetMemoryRateLimits() {
  memory.clear();
}

export async function rateLimit(rule: RateLimitRule, key: string): Promise<RateLimitResult> {
  const bucket = `${rule.name}:${key}`.slice(0, 200);
  const admin = createSupabaseAdminClient();
  if (!admin) return memoryHit(bucket, rule);
  try {
    const { data, error } = await admin.rpc("rate_limit_hit", {
      p_bucket: bucket,
      p_limit: rule.limit,
      p_window_seconds: rule.windowSeconds,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) throw error ?? new Error("empty rate_limit_hit result");
    return { allowed: Boolean(row.allowed), remaining: Number(row.remaining), retryAfterSeconds: Number(row.retry_after_seconds) };
  } catch (err) {
    logger.warn("rate_limit.db_unavailable_fallback_memory", { rule: rule.name, err });
    return memoryHit(bucket, rule);
  }
}

/** Check several rules; the first one that blocks wins. */
export async function rateLimitAll(checks: Array<[RateLimitRule, string]>): Promise<RateLimitResult> {
  let last: RateLimitResult = { allowed: true, remaining: Number.MAX_SAFE_INTEGER, retryAfterSeconds: 0 };
  for (const [rule, key] of checks) {
    const r = await rateLimit(rule, key);
    if (!r.allowed) return r;
    last = r.remaining < last.remaining ? r : last;
  }
  return last;
}
