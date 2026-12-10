import { useQuery } from "@tanstack/react-query";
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

export function useTenantContract() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "contract"], queryFn: () => ds.getTenantContract(userId) });
}

export function useTenantInvoices() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "invoices"], queryFn: () => ds.listTenantInvoices(userId) });
}

export function useTenantInvoice(invoiceId: string) {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({
    queryKey: ["tenant", userId, "invoice", invoiceId],
    queryFn: () => ds.getTenantInvoice(userId, invoiceId),
    enabled: !!invoiceId,
  });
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

export function useNotifications() {
  const ds = useDataSource();
  const userId = useUserId();
  return useQuery({ queryKey: ["tenant", userId, "notifications"], queryFn: () => ds.listNotifications(userId) });
}
