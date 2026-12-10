/**
 * SmartHostDataSource — the read contract shared by web and mobile.
 *
 * Implementations (backend/api):
 * - SupabaseDataSource: real data, RLS-scoped by the caller's Supabase client.
 * - DemoDataSource: in-memory sample data, ONLY when DATA_MODE=demo. UI must show a demo banner.
 *
 * Writes are NOT part of this interface: they go through Zod-validated server actions (web)
 * or api-client mutations (mobile), which run against Supabase with RLS and DB functions.
 */
import type { ISODate, UUID } from "./database";
import type { ContractStatus, MaintenanceStatus, TenantStatus, UtilityType } from "./enums";
import type {
  AuditLogListItem,
  BuildingWithStats,
  ContractListItem,
  EmployeeListItem,
  InvoiceDetail,
  InvoiceFilters,
  InvoiceListItem,
  MaintenanceListItem,
  Notification,
  OwnerAccountListItem,
  OwnerOverview,
  OwnerVerificationListItem,
  PaymentListItem,
  PlatformOverview,
  PropertyWithStats,
  RevenuePoint,
  RoomDetail,
  RoomFilters,
  RoomListItem,
  Service,
  SubscriptionPlan,
  SubscriptionWithPlan,
  TenantHome,
  TenantListItem,
  UtilityReadingListItem,
  BankAccount,
  ContractListItem as TenantContract,
  UtilityReading,
} from "./view-models";

export type DataMode = "demo" | "supabase";

export interface SmartHostDataSource {
  readonly mode: DataMode;

  // ── Owner side (OWNER / MANAGER / STAFF). `ownerId` is resolved server-side from the session.
  getOwnerOverview(ownerId: UUID): Promise<OwnerOverview>;
  listProperties(ownerId: UUID): Promise<PropertyWithStats[]>;
  listBuildings(ownerId: UUID, filters?: { propertyId?: UUID }): Promise<BuildingWithStats[]>;
  listRooms(ownerId: UUID, filters?: RoomFilters): Promise<RoomListItem[]>;
  getRoom(ownerId: UUID, roomId: UUID): Promise<RoomDetail | null>;
  listTenants(
    ownerId: UUID,
    filters?: { search?: string; status?: TenantStatus },
  ): Promise<TenantListItem[]>;
  listContracts(ownerId: UUID, filters?: { status?: ContractStatus }): Promise<ContractListItem[]>;
  listUtilityReadings(
    ownerId: UUID,
    filters: { period: ISODate; utilityType?: UtilityType },
  ): Promise<UtilityReadingListItem[]>;
  listInvoices(ownerId: UUID, filters?: InvoiceFilters): Promise<InvoiceListItem[]>;
  getInvoice(ownerId: UUID, invoiceId: UUID): Promise<InvoiceDetail | null>;
  listPayments(ownerId: UUID, filters?: { from?: ISODate; to?: ISODate }): Promise<PaymentListItem[]>;
  listMaintenanceRequests(
    ownerId: UUID,
    filters?: { status?: MaintenanceStatus },
  ): Promise<MaintenanceListItem[]>;
  listEmployees(ownerId: UUID): Promise<EmployeeListItem[]>;
  listServices(ownerId: UUID): Promise<Service[]>;
  listBankAccounts(ownerId: UUID): Promise<BankAccount[]>;
  getRevenueReport(ownerId: UUID, filters: { months: number }): Promise<RevenuePoint[]>;
  getOwnerSubscription(ownerId: UUID): Promise<SubscriptionWithPlan | null>;

  // ── Shared
  listSubscriptionPlans(): Promise<SubscriptionPlan[]>;
  listNotifications(userId: UUID): Promise<Notification[]>;

  // ── Tenant (renter) portal / mobile. Scoped by the tenant's own user id.
  getTenantHome(userId: UUID): Promise<TenantHome | null>;
  getTenantContract(userId: UUID): Promise<TenantContract | null>;
  listTenantInvoices(userId: UUID): Promise<InvoiceListItem[]>;
  getTenantInvoice(userId: UUID, invoiceId: UUID): Promise<InvoiceDetail | null>;
  listTenantPayments(userId: UUID): Promise<PaymentListItem[]>;
  listTenantUtilityReadings(userId: UUID): Promise<UtilityReading[]>;
  listTenantMaintenance(userId: UUID): Promise<MaintenanceListItem[]>;

  // ── Platform admin (SUPER_ADMIN only)
  getPlatformOverview(): Promise<PlatformOverview>;
  listOwners(): Promise<OwnerAccountListItem[]>;
  listOwnerVerifications(): Promise<OwnerVerificationListItem[]>;
  listPlatformPayments(): Promise<PaymentListItem[]>;
  listAuditLogs(filters?: { limit?: number }): Promise<AuditLogListItem[]>;
}
