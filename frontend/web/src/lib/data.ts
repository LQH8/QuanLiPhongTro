import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { createDataSource, DemoDataSource } from "@smarthost/api-client";
import type { SmartHostDataSource } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export class NotConfiguredError extends Error {
  constructor() {
    super("Supabase chưa được cấu hình. Thiết lập NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, hoặc chạy với DATA_MODE=demo.");
    this.name = "NotConfiguredError";
  }
}

let demo: { day: string; ds: DemoDataSource } | null = null;

/** Request-scoped data source: demo sample data (DATA_MODE=demo) or Supabase with the user's RLS session. */
export const getDataSource = cache(async (): Promise<SmartHostDataSource> => {
  if (isDemoMode()) {
    await io(); // demo data depends on "today": render per request, never in the static shell
    const day = new Date().toISOString().slice(0, 10);
    if (!demo || demo.day !== day) demo = { day, ds: new DemoDataSource() };
    return demo.ds;
  }
  const client = await createSupabaseServerClient();
  if (!client) throw new NotConfiguredError();
  return createDataSource({ mode: "supabase", client });
});
