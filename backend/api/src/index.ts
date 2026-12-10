import type { SupabaseClient } from "@supabase/supabase-js";
import type { DataMode, SmartHostDataSource } from "@smarthost/types";
import { DemoDataSource } from "./demo/demo-data-source";
import { createSupabaseDataSource } from "./supabase/supabase-data-source";

export * from "./errors";
export * as mutations from "./mutations";
export { createSupabaseDataSource } from "./supabase/supabase-data-source";
export { getSessionContext } from "./supabase/session";
export { DataSourceError } from "./supabase/query";
export { DemoDataSource, DEMO_IDS } from "./demo";

/** Resolve DATA_MODE from env-like input. Defaults to "supabase"; demo must be explicit. */
export function resolveDataMode(value: string | undefined | null): DataMode {
  return value === "demo" ? "demo" : "supabase";
}

export function createDataSource(
  opts: { mode: "demo" } | { mode: "supabase"; client: SupabaseClient },
): SmartHostDataSource {
  return opts.mode === "demo" ? new DemoDataSource() : createSupabaseDataSource(opts.client);
}
