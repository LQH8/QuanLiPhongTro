import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import type { AuthEventType } from "@smarthost/types";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logger } from "./logger";
import { getClientIp, getRequestId, getUserAgent } from "./request-context";

/**
 * Authentication log (docs/LOGGING_ARCHITECTURE.md §2). Written by the BACKEND only, synchronously
 * (awaited, bounded by a timeout) — not fire-and-forget. If the DB write fails, the full event goes to the
 * structured error log so the platform log drain still has it (no silent loss on restart).
 */
const WRITE_TIMEOUT_MS = 1500;

export function emailHmac(email: string | null | undefined): string | null {
  const key = serverEnv().LOG_HMAC_KEY;
  if (!email || !key) return null;
  return createHmac("sha256", key).update(email.trim().toLowerCase()).digest("hex");
}

export async function recordAuthEvent(
  type: AuthEventType,
  details: { userId?: string | null; email?: string | null; metadata?: Record<string, unknown> } = {},
): Promise<void> {
  const event = {
    event_id: randomUUID(),
    event_type: type,
    user_id: details.userId ?? null,
    email_hmac: emailHmac(details.email),
    ip: await getClientIp(),
    user_agent: await getUserAgent(),
    request_id: await getRequestId(),
    metadata: details.metadata ?? {},
  };
  const admin = createSupabaseAdminClient();
  if (!admin) {
    logger.info("auth_event", { ...event, stored: false });
    return;
  }
  try {
    const write = admin.from("auth_events").insert(event);
    const timeout = new Promise<{ error: Error }>((resolve) =>
      setTimeout(() => resolve({ error: new Error("auth_events write timeout") }), WRITE_TIMEOUT_MS),
    );
    const { error } = await Promise.race([write, timeout]);
    if (error) throw error;
  } catch (err) {
    // durable fallback: the log drain keeps it; an operator can backfill from logs (event_id makes it idempotent)
    logger.error("auth_event.write_failed", { ...event, err });
  }
}
