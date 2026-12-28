/** PCCC self-check per khu trọ (properties.fire_safety_checklist, 20261228000300). Owner-scoped like updateProperty. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fireSafetySchema, type FireSafetyInput } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { fail, fromPostgrestError, ok } from "../errors";

export async function saveFireSafetyChecklist(c: SupabaseClient, ownerId: string, input: FireSafetyInput): Promise<ActionResult<{ id: string }>> {
  const p = fireSafetySchema.safeParse(input);
  if (!p.success) return fail("VALIDATION_ERROR", p.error.issues[0]?.message ?? "Dữ liệu chưa hợp lệ.");
  const checklist = { ...p.data.items, ...(p.data.checkedOn ? { checkedOn: p.data.checkedOn } : {}) };
  const r = await c.from("properties").update({ fire_safety_checklist: checklist }).eq("owner_id", ownerId).eq("id", p.data.propertyId).select("id").maybeSingle();
  if (r.error) return fromPostgrestError(r.error);
  if (!r.data) return fail("NOT_FOUND", "Không tìm thấy khu trọ.");
  return ok({ id: (r.data as { id: string }).id });
}
