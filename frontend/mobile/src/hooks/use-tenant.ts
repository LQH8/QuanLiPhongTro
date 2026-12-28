import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { InvoiceStatus } from "@smarthost/types";
import { MAINTENANCE_PHOTO_BUCKET } from "@smarthost/shared";
import { isDemoMode } from "@/lib/env";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";
import { useDataSource } from "@/providers/data-provider";

/** Tenant-scoped read hooks. Data access is limited by the user id (and by RLS in Supabase mode). */
function useUserId(): string {
  const { user } = useAuth();
  if (!user) throw new Error("Chưa đăng nhập");
  return user.id;
}

export function useTenantHome() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "home"], queryFn: () => ds.getTenantHome(userId) });
}

export function useTenantContracts() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "contracts"], queryFn: () => ds.listTenantContracts(userId) });
}

export function useTenantInvoices() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "invoices"], queryFn: () => ds.listTenantInvoices(userId) });
}

/** Statuses a payment can still change; paid / void / draft never move from the renter's side. */
const PAYABLE: ReadonlySet<InvoiceStatus> = new Set(["issued", "partially_paid", "overdue"]);
/** Fallback poll while the pay screen is open (Realtime is the fast path; this covers a dropped socket). */
const PAY_POLL_MS = 15_000;

/**
 * One invoice, kept live while it is payable: a Realtime UPDATE on this invoice (RLS applies to the renter) refetches
 * it, and a 15 s poll runs as a fallback. The status only changes server-side (SePay webhook → apply_payment()).
 */
export function useTenantInvoice(invoiceId: string) {
  const ds = useDataSource();
  const userId = useUserId();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["tenant", userId, "invoice", invoiceId],
    queryFn: () => ds.getTenantInvoice(userId, invoiceId),
    enabled: !!invoiceId,
    refetchInterval: (q) => (!isDemoMode && q.state.data && PAYABLE.has(q.state.data.status) ? PAY_POLL_MS : false),
  });
  const payable = Boolean(query.data && PAYABLE.has(query.data.status));
  useEffect(() => {
    if (!payable || isDemoMode || !supabase || !invoiceId) return;
    const client = supabase;
    const channel = client
      .channel(`invoice-status:${invoiceId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "invoices", filter: `id=eq.${invoiceId}` }, () => {
        void qc.invalidateQueries({ queryKey: ["tenant", userId] });
      })
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [payable, invoiceId, userId, qc]);
  return query;
}

export function useTenantPayments() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "payments"], queryFn: () => ds.listTenantPayments(userId) });
}

export function useTenantReadings() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "readings"], queryFn: () => ds.listTenantUtilityReadings(userId) });
}

export function useTenantMaintenance() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "maintenance"], queryFn: () => ds.listTenantMaintenance(userId) });
}

/** Signed links are valid for 10 minutes; refreshed before that while the screen stays open. */
const PHOTO_URL_TTL_S = 600;

/** Links for repair photos, signed with the renter's own session (storage RLS decides). Missing path = cannot be opened. */
export function useRepairPhotoUrls(paths: string[]) {
  const userId = useUserId();
  return useQuery({
    queryKey: ["tenant", userId, "repair-photos", paths],
    enabled: !isDemoMode && !!supabase && paths.length > 0,
    staleTime: (PHOTO_URL_TTL_S - 120) * 1000,
    refetchInterval: (PHOTO_URL_TTL_S - 60) * 1000,
    queryFn: async () => {
      const { data, error } = await supabase!.storage.from(MAINTENANCE_PHOTO_BUCKET).createSignedUrls(paths, PHOTO_URL_TTL_S);
      if (error) throw error;
      const urls: Record<string, string> = {};
      for (const s of data) if (s.path && s.signedUrl && !s.error) urls[s.path] = s.signedUrl;
      return urls;
    },
  });
}

export function useNotifications() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "notifications"], queryFn: () => ds.listNotifications(userId) });
}
