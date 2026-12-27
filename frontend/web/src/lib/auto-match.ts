import "server-only";

import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Do bank notices really arrive for this landlord? Decides whether a screen may promise that a transfer confirms
 * itself. Any doubt (function missing, error) → false: the weaker promise is never wrong.
 */
export async function ownerAutoMatch(ownerId: string): Promise<boolean> {
  if (isDemoMode()) return true;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("owner_auto_match", { p_owner_id: ownerId });
  return !error && data === true;
}
