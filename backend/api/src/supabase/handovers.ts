import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeterHandover } from "@smarthost/types";
import { isSchemaMissing } from "../errors";
import { DataSourceError, manyAll } from "./query";

/** Move-out values read between two days (inclusive); an older database without meter_handovers simply has none. */
export async function loadHandovers(c: SupabaseClient, ownerId: string, from: string, to: string): Promise<MeterHandover[]> {
  try {
    return await manyAll<MeterHandover>(
      () => c.from("meter_handovers").select("*").eq("owner_id", ownerId).gte("read_on", from).lte("read_on", to).order("id"),
      "chỉ số trả phòng",
    );
  } catch (e) {
    if (e instanceof DataSourceError && isSchemaMissing((e.cause ?? { code: e.code }) as { code?: string })) return [];
    throw e;
  }
}
