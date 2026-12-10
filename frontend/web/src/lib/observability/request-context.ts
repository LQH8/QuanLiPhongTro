import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";

/** Header set by proxy.ts on every request; propagated to Supabase so DB audit rows share the trace id. */
export const REQUEST_ID_HEADER = "x-request-id";
const VALID_ID = /^[A-Za-z0-9-]{8,64}$/;

export function sanitizeRequestId(value: string | null | undefined): string | null {
  return value && VALID_ID.test(value) ? value : null;
}

export async function getRequestId(): Promise<string> {
  try {
    return sanitizeRequestId((await headers()).get(REQUEST_ID_HEADER)) ?? randomUUID();
  } catch {
    return randomUUID(); // outside a request scope (scripts/tests)
  }
}

/**
 * Client IP for rate limiting / auth logs (SEC-014). A client can put anything in `X-Forwarded-For`, so the FIRST
 * value is never trusted. Resolution order:
 *  1. TRUSTED_IP_HEADER (explicit config) — the header your edge/proxy overwrites with the real client IP.
 *  2. On Vercel (VERCEL=1): `x-real-ip`, which the platform sets itself (xác minh với tài liệu Vercel).
 *  3. Otherwise the LAST `X-Forwarded-For` entry — the one appended by the nearest proxy (still spoofable when the app
 *     is exposed directly without any proxy; deploy behind one).
 * Bounded length so it cannot be abused as a payload.
 */
export function clientIpFrom(h: Headers, env: Record<string, string | undefined> = process.env): string {
  const pick = (v: string | null | undefined) => (v ? v.trim().slice(0, 64) : "");
  const configured = env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (configured) return pick(h.get(configured)?.split(",").at(-1)) || "unknown";
  if (env.VERCEL === "1") {
    const real = pick(h.get("x-real-ip"));
    if (real) return real;
  }
  const xff = h.get("x-forwarded-for");
  const last = pick(xff?.split(",").at(-1));
  return last || pick(h.get("x-real-ip")) || "unknown";
}

export async function getClientIp(): Promise<string> {
  try {
    return clientIpFrom(await headers());
  } catch {
    return "unknown";
  }
}

export async function getUserAgent(): Promise<string | null> {
  try {
    return (await headers()).get("user-agent")?.slice(0, 256) ?? null;
  } catch {
    return null;
  }
}
