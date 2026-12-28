import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mutations } from "@smarthost/api-client";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { demoReadOnly } from "@/lib/result";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

export type Invitation = mutations.PendingInvitation & { sample?: boolean };

/** Fixed id of the demo sample (accepting it returns DEMO_READ_ONLY — nothing is written). */
const DEMO_INVITATION_ID = "00000000-0000-4000-8000-0000000000a1";

/**
 * Invitations addressed to the signed-in person's CONFIRMED email (RPC my_pending_invitations). The app is
 * tenant-only, but employee invitations are listed too so the person knows to accept them on the web.
 */
export function useMyInvitations() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["invitations", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Invitation[]> => {
      if (isDemoMode) {
        return [
          { kind: "tenant", invitationId: DEMO_INVITATION_ID, ownerName: "Nguyễn Minh Khoa", role: "TENANT", createdAt: new Date().toISOString(), sample: true },
        ];
      }
      if (!supabase) return [];
      const res = await mutations.listMyInvitations(supabase);
      if (!res.ok) throw new Error(res.error.message);
      return res.data;
    },
  });
}

/** Accept ONE tenant invitation. On success the tenant queries refetch, so home switches to the linked room. */
export function useAcceptInvitation() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (invitationId: string): Promise<ActionResult<{ id: string }>> => {
      if (isDemoMode) return demoReadOnly();
      if (!supabase) return { ok: false, error: { code: "NOT_CONFIGURED", message: "Ứng dụng chưa được cấu hình máy chủ." } };
      return mutations.acceptTenantInvitation(supabase, invitationId);
    },
    onSuccess: (res) => {
      if (!res.ok) return;
      void qc.invalidateQueries({ queryKey: ["invitations", user?.id] });
      void qc.invalidateQueries({ queryKey: ["tenant", user?.id] });
    },
  });
}
