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
import type { ContractRequest } from "./database";
import type { UtilityRate } from "./database";
import type { AppRole, ContractRequestStatus, ContractStatus, MaintenanceStatus, TenantStatus, UtilityType } from "./enums";
import type {
  AuditLogPage,
  BuildingWithStats,
  ContractListItem,
  ContractRequestListItem,
  EmployeeAccountListItem,
  EmployeeListItem,
  OwnerActivityPage,
  ExpenseListItem,
  InvoiceDetail,
  InvoiceFilters,
  InvoiceListItem,
  MaintenanceListItem,
  Notification,
  OwnerAccountListItem,
  OwnerOverview,
  RoomEquipmentItem,
  OwnerVerificationListItem,
  PaymentListItem,
  PaymentMatchQueueItem,
  PlatformOverview,
  PlatformRevenue,
  PropertyWithStats,
  RevenuePoint,
  RoomDetail,
  RoomFilters,
  RoomListItem,
  Service,
  SubscriptionPlan,
  SubscriptionWithPlan,
  SystemMonitoring,
  TenantHome,
  TenantListItem,
  UtilityReadingListItem,
  BankAccount,
  TenantContract,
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
  /** Handover equipment of every room the caller may see (light rows, for the 3D view); [] before that table exists. */
  listRoomEquipment(ownerId: UUID): Promise<RoomEquipmentItem[]>;
  listTenants(
    ownerId: UUID,
    filters?: { search?: string; status?: TenantStatus },
  ): Promise<TenantListItem[]>;
  listContracts(ownerId: UUID, filters?: { status?: ContractStatus }): Promise<ContractListItem[]>;
  listUtilityReadings(
    ownerId: UUID,
    filters: { period: ISODate; utilityType?: UtilityType },
  ): Promise<UtilityReadingListItem[]>;
  /**
   * The latest reading of each (room, meter) in the months before `period` (looking back `monthsBack`, default 12) —
   * the old value for this month's entry. A room vacant last month still starts from its real meter value, not 0.
   */
  listLatestReadingsBefore(ownerId: UUID, period: ISODate, monthsBack?: number): Promise<UtilityReading[]>;
  /** Every reading with `from` ≤ period ≤ `to` (both "YYYY-MM-01") — usage history for the anomaly baseline. */
  listReadingsBetween(ownerId: UUID, from: ISODate, to: ISODate): Promise<UtilityReading[]>;
  listInvoices(ownerId: UUID, filters?: InvoiceFilters): Promise<InvoiceListItem[]>;
  getInvoice(ownerId: UUID, invoiceId: UUID): Promise<InvoiceDetail | null>;
  listPayments(ownerId: UUID, filters?: { from?: ISODate; to?: ISODate }): Promise<PaymentListItem[]>;
  listMaintenanceRequests(
    ownerId: UUID,
    filters?: { status?: MaintenanceStatus },
  ): Promise<MaintenanceListItem[]>;
  listEmployees(ownerId: UUID): Promise<EmployeeListItem[]>;
  /** Landlord only (RLS on audit_logs): newest first, optionally of one person. */
  listOwnerActivity(ownerId: UUID, filters?: { actorId?: UUID; before?: number }): Promise<OwnerActivityPage>;
  listServices(ownerId: UUID): Promise<Service[]>;
  listBankAccounts(ownerId: UUID): Promise<BankAccount[]>;
  /** Live costs with `from` ≤ date ≤ `to`, newest first: typed ones + finished repairs that have a cost. */
  listExpenses(ownerId: UUID, filters: { from: ISODate; to: ISODate }): Promise<ExpenseListItem[]>;
  getRevenueReport(ownerId: UUID, filters: { months: number }): Promise<RevenuePoint[]>;
  getOwnerSubscription(ownerId: UUID): Promise<SubscriptionWithPlan | null>;

  // ── Shared
  listSubscriptionPlans(): Promise<SubscriptionPlan[]>;
  listNotifications(userId: UUID): Promise<Notification[]>;

  // ── Tenant (renter) portal / mobile. Scoped by the tenant's own user id.
  getTenantHome(userId: UUID): Promise<TenantHome | null>;
  getTenantContract(userId: UUID): Promise<TenantContract | null>;
  /** Every contract of the renter: the ones they live under now first, then the ended ones, newest first. */
  listTenantContracts(userId: UUID): Promise<TenantContract[]>;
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
  listAuditLogs(filters?: { limit?: number; before?: number; platformOnly?: boolean }): Promise<AuditLogPage>;
  /** Managers and staff of every landlord. */
  listEmployeeAccounts(): Promise<EmployeeAccountListItem[]>;
  /** Accounts per role (renters are only counted). */
  getRoleCounts(): Promise<Partial<Record<AppRole, number>>>;

  // ── Renter requests on contracts (renewal / move-out)
  /** Owner side (OWNER/MANAGER): requests of this owner, newest first. */
  listContractRequests(ownerId: UUID, filters?: { status?: ContractRequestStatus }): Promise<ContractRequestListItem[]>;
  /** Renter: own requests, newest first. */
  listTenantContractRequests(userId: UUID): Promise<ContractRequest[]>;

  // ── Platform admin (SUPER_ADMIN only), continued
  /** Homi's own revenue from subscriptions (formula: PlatformRevenue). */
  getPlatformRevenue(): Promise<PlatformRevenue>;
  /** Every plan, including inactive ones (the public list only has active plans). */
  listAllSubscriptionPlans(): Promise<SubscriptionPlan[]>;
  getSystemMonitoring(filters?: { days?: number }): Promise<SystemMonitoring>;

  // ── Owner operations
  /** OWNER/MANAGER: incoming bank transfers of this owner that no payment applied yet (manual matching queue). */
  listPaymentMatchQueue(ownerId: UUID): Promise<PaymentMatchQueueItem[]>;
  /** Electricity / water rates of this owner (all properties), newest effective_from first. */
  listUtilityRates(ownerId: UUID): Promise<UtilityRate[]>;
}
