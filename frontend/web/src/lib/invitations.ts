import "server-only";
import { io } from "next/cache";
import { mutations } from "@smarthost/api-client";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type InvitationItem = mutations.PendingInvitation & { sample?: boolean };

/** Fixed id for the demo sample (accepting it returns DEMO_READ_ONLY — nothing is written). */
const DEMO_INVITATION_ID = "00000000-0000-4000-8000-0000000000a1";

/**
 * Invitations addressed to the signed-in person's CONFIRMED email (DB: my_pending_invitations). Fail-soft: any error →
 * empty list, so onboarding/portal never break because of this panel. Demo mode shows one labelled sample.
 */
export async function getMyInvitations(): Promise<InvitationItem[]> {
  if (isDemoMode()) {
    await io();
    return [
      { kind: "tenant", invitationId: DEMO_INVITATION_ID, ownerName: "Nguyễn Minh Khoa", role: "TENANT", createdAt: new Date().toISOString(), sample: true },
    ];
  }
  const client = await createSupabaseServerClient();
  if (!client) return [];
  const r = await mutations.listMyInvitations(client);
  return r.ok ? r.data : [];
}
