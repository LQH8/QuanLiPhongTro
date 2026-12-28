import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mutations } from "@smarthost/api-client";
import type { ActionResult, ContractAmendment, ContractDocumentView } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { demoReadOnly } from "@/lib/result";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

export interface ContractPapers {
  /** latest contract text the landlord issued; null = none yet */
  document: ContractDocumentView | null;
  /** renewal annex waiting for an answer */
  amendment: ContractAmendment | null;
  /** my renter rows (one account can rent from more than one landlord) */
  myTenantIds: string[];
}

/** Contract text, signatures and pending annex, read with the renter's session (RLS). Demo: nothing is ever issued. */
export function useContractPapers(contractId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["tenant", user?.id, "contract-papers", contractId],
    enabled: !!contractId && !!user,
    queryFn: async (): Promise<ContractPapers> => {
      if (isDemoMode || !supabase) return { document: null, amendment: null, myTenantIds: [] };
      const [docs, amendments, mine] = await Promise.all([
        mutations.getContractDocuments(supabase, contractId!),
        mutations.listContractAmendments(supabase, [contractId!]),
        supabase.from("tenants").select("id").eq("user_id", user!.id),
      ]);
      if (!docs.ok) throw new Error(docs.error.code);
      if (!amendments.ok) throw new Error(amendments.error.code);
      if (mine.error) throw mine.error;
      return {
        document: docs.data.find((d) => d.kind === "contract") ?? null,
        amendment: amendments.data.find((a) => a.status === "proposed") ?? null,
        myTenantIds: mine.data.map((t) => String(t.id)),
      };
    },
  });
}

const notConfigured = { ok: false as const, error: { code: "NOT_CONFIGURED" as const, message: "Ứng dụng chưa được cấu hình máy chủ." } };

/** Signs exactly the version on screen; the database refuses it when the landlord has issued a newer one. */
export function useSignContract() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (documentId: string): Promise<ActionResult<{ id: string }>> => {
      if (isDemoMode) return demoReadOnly();
      return supabase ? mutations.signContractDocument(supabase, { documentId, agreed: true }) : notConfigured;
    },
    // also after a refusal: the text on screen may be out of date
    onSettled: () => qc.invalidateQueries({ queryKey: ["tenant", user?.id] }),
  });
}

export function useAnswerAmendment() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (args: { amendmentId: string; accept: boolean }) => {
      if (isDemoMode) return demoReadOnly<{ id: string }>();
      return supabase ? mutations.respondAmendment(supabase, args) : notConfigured;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["tenant", user?.id] }),
  });
}
