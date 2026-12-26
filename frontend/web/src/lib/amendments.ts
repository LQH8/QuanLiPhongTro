import "server-only";

import { mutations } from "@smarthost/api-client";
import type { ContractAmendment } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Annexes of these contracts for a page render (RLS decides which). Demo: none — nothing is ever proposed there. */
export async function amendmentsFor(contractIds: string[]): Promise<ContractAmendment[]> {
  if (isDemoMode() || contractIds.length === 0) return [];
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const r = await mutations.listContractAmendments(supabase, contractIds);
  return r.ok ? r.data : [];
}
