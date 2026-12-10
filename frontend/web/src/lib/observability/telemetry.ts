import "server-only";
import type { TelemetryBatch } from "@smarthost/schemas";
import { redact } from "@smarthost/shared";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type IngestResult =
  | { ok: true; accepted: number; duplicates: number; stored: boolean }
  | { ok: false; retryable: boolean };

/** One RPC (one INSERT … ON CONFLICT DO NOTHING) per batch — never one DB call per event. */
export async function ingestTelemetry(batch: TelemetryBatch, userId: string | null, requestId: string): Promise<IngestResult> {
  const events = batch.events.map((e) => ({ ...e, props: e.props ? redact(e.props) : {} }));
  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: true, accepted: events.length, duplicates: 0, stored: false };
  const { data, error } = await admin.rpc("ingest_telemetry", { p_events: events, p_user_id: userId, p_request_id: requestId });
  if (error) return { ok: false, retryable: true };
  const row = Array.isArray(data) ? data[0] : data;
  return { ok: true, accepted: Number(row?.accepted ?? 0), duplicates: Number(row?.duplicates ?? 0), stored: true };
}
