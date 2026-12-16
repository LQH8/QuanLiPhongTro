import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Record a cron job run in public.cron_runs (shown on /admin/monitoring). Uses the caller's secret-key client — the
 * table has no owner data and only the service role may write it. Logging never breaks the job: a failed insert/update
 * is reported to the server log and the job result is returned unchanged.
 */
export async function recordCronRun<T>(
  admin: SupabaseClient,
  jobName: string,
  run: () => Promise<{ ok: true; rows: number | null; value: T } | { ok: false; error: string; value: T }>,
): Promise<T> {
  let runId: number | null = null;
  try {
    const { data, error } = await admin.from("cron_runs").insert({ job_name: jobName, status: "running" }).select("id").single();
    if (error) console.error("[cron] could not record run start", jobName, error.code);
    else runId = (data as { id: number }).id;
  } catch {
    console.error("[cron] could not record run start", jobName);
  }

  const result = await run();

  if (runId !== null) {
    const patch = result.ok
      ? { status: "succeeded", finished_at: new Date().toISOString(), rows_affected: result.rows }
      : { status: "failed", finished_at: new Date().toISOString(), error: result.error.slice(0, 500) };
    try {
      const { error } = await admin.from("cron_runs").update(patch).eq("id", runId);
      if (error) console.error("[cron] could not record run end", jobName, error.code);
    } catch {
      console.error("[cron] could not record run end", jobName);
    }
  }
  return result.value;
}
