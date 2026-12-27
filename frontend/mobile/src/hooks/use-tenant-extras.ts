import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mutations } from "@smarthost/api-client";
import type { ContractRequestInput, MaintenanceRatingInput } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { isDemoMode } from "@/lib/env";
import { demoReadOnly } from "@/lib/result";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";
import { useDataSource } from "@/providers/data-provider";

type Client = NonNullable<typeof supabase>;

/** Renter write with the renter's own session. Demo mode never pretends to save. */
function useTenantWrite<A, T>(run: (client: Client, args: A) => Promise<ActionResult<T>>) {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (args: A): Promise<ActionResult<T>> => {
      if (isDemoMode) return demoReadOnly();
      if (!supabase) return { ok: false, error: { code: "NOT_CONFIGURED", message: "Ứng dụng chưa được cấu hình máy chủ." } };
      return run(supabase, args);
    },
    onSuccess: (r) => {
      if (r.ok) void qc.invalidateQueries({ queryKey: ["tenant", user?.id] });
    },
  });
}

export const useSendContractRequest = () => useTenantWrite((c, input: ContractRequestInput) => mutations.createContractRequest(c, input));
export const useRateRepair = () => useTenantWrite((c, input: MaintenanceRatingInput) => mutations.rateMaintenanceRequest(c, input));
export const useIdConsent = () => useTenantWrite((c, grant: boolean) => (grant ? mutations.grantMyIdConsent(c) : mutations.withdrawMyIdConsent(c)));

/** Renewal / move-out requests this renter has sent. */
export function useContractRequests() {
  const ds = useDataSource();
  const { user } = useAuth();
  return useQuery({ queryKey: ["tenant", user?.id, "contract-requests"], enabled: !!user, queryFn: () => ds.listTenantContractRequests(user!.id) });
}

/** Name and phone of the landlord of each of the renter's contracts. None in the sample data. */
export function useLandlordContacts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["tenant", user?.id, "landlord"],
    enabled: !!user,
    queryFn: async () => {
      if (isDemoMode || !supabase) return [];
      const r = await mutations.landlordContacts(supabase);
      if (!r.ok) throw new Error(r.error.code);
      return r.data;
    },
  });
}

/** Handover reports + deposit settlement of the renter's contracts (RLS). None in the sample data. */
export function useHandovers() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["tenant", user?.id, "handovers"],
    enabled: !!user,
    queryFn: async () => {
      if (isDemoMode || !supabase) return [];
      const r = await mutations.getTenantHandovers(supabase);
      if (!r.ok) throw new Error(r.error.code);
      return r.data;
    },
  });
}
