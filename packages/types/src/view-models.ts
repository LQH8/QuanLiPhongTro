/**
 * Read models returned by SmartHostDataSource. Screens render these; they never query tables directly.
 */
import type {
  BankAccount,
  Building,
  ContractRequest,
  CronRun,
  Employee,
  Floor,
  Invoice,
  InvoiceItem,
  MaintenanceRequest,
  Notification,
  OwnerVerification,
  Payment,
  Property,
  RentalContract,
  Room,
  RoomAsset,
  Service,
  Subscription,
  SubscriptionPlan,
  Tenant,
  UtilityReading,
  ISODate,
  ISODateTime,
  UUID,
} from "./database";
import type { AppRole, ExpenseCategory, InvoiceStatus, RoomStatus, UtilityType, WebhookMatchStatus } from "./enums";

/** One landlord an employee works for (public.my_workplaces()). */
export interface Workplace {
  ownerId: UUID;
  ownerName: string;
  role: AppRole;
  /** the landlord's account is locked by a platform admin: cannot be opened */
  locked: boolean;
}

export interface SessionUser {
  id: UUID;
  email: string | null;
  fullName: string;
  roles: AppRole[];
  /** For OWNER: own id. For MANAGER/STAFF: employer's owner id. Null for TENANT / SUPER_ADMIN. */
  ownerId: UUID | null;
  /**
   * True when the owner context (own OWNER account or employer) was locked by a platform admin. The session then carries
   * no owner-side roles and ownerId = null; owner-side pages show the "account locked" screen.
   */
  accountLocked?: boolean;
  /** Set only for an employee of two or more landlords: the choices, `ownerId` being the one in use. */
  workplaces?: Workplace[];
}

export interface KpiDelta {
  value: number;
  /** Change vs previous period, as a fraction (0.05 = +5%). Null when not comparable. */
  change: number | null;
}

export interface OwnerOverview {
  totalRooms: number;
  occupiedRooms: number;
  vacantRooms: number;
  maintenanceRooms: number;
  occupancyRate: number; // 0..1
  monthRevenue: KpiDelta; // collected payments in current month (VND)
  outstandingAmount: number; // sum(total - paid) of issued/partially_paid/overdue
  unpaidInvoices: number;
  overdueInvoices: number;
  expiringContracts: number; // ending within 30 days
  openMaintenance: number;
  revenueSeries: RevenuePoint[]; // last 6–12 months
  occupancySeries: OccupancyPoint[];
  recentActivity: ActivityItem[];
}

export interface RevenuePoint {
  period: ISODate; // first day of month
  invoicedAmount: number;
  collectedAmount: number;
}

export interface OccupancyPoint {
  period: ISODate;
  occupancyRate: number; // 0..1
}

export interface ActivityItem {
  id: string;
  type:
    | "payment_received"
    | "invoice_issued"
    | "contract_signed"
    | "contract_ended"
    | "maintenance_reported"
    | "maintenance_resolved"
    | "tenant_added";
  title: string;
  description: string;
  occurredAt: ISODateTime;
  amount?: number;
}

export interface PropertyWithStats extends Property {
  buildingCount: number;
  roomCount: number;
  occupiedCount: number;
}

export interface BuildingWithStats extends Building {
  propertyName: string;
  roomCount: number;
  occupiedCount: number;
  floors: Floor[];
}

export interface RoomListItem extends Room {
  propertyName: string;
  buildingName: string;
  floorName: string | null;
  currentTenantName: string | null;
  occupantCount: number;
  activeContractId: UUID | null;
  contractEndDate: ISODate | null;
  outstandingAmount: number;
}

/** One line of a room's handover list, without the money and notes (3D view). */
export type RoomEquipmentItem = Pick<RoomAsset, "room_id" | "name" | "category" | "quantity" | "condition">;

export interface RoomDetail extends RoomListItem {
  /** ownPriceAmount: price set for this room; null = follows the price list */
  services: Array<{ service: Service; unitPriceAmount: number; ownPriceAmount?: number | null; quantity: number }>;
  /** Thiết bị bàn giao, theo sort_order. */
  assets: RoomAsset[];
  /** false khi bảng room_assets chưa có trên cơ sở dữ liệu (migration chưa áp dụng) — UI hiện ghi chú thay vì lỗi. */
  assetsAvailable: boolean;
  activeContract: ContractListItem | null;
  recentInvoices: InvoiceListItem[];
  recentReadings: UtilityReading[];
}

export interface TenantListItem extends Tenant {
  roomCode: string | null;
  propertyName: string | null;
  activeContractId: UUID | null;
  outstandingAmount: number;
  /** Email of a pending, unexpired portal/app invitation (null if none). Account linked ⇔ `user_id` is set. */
  pendingInvitationEmail: string | null;
}

export interface ContractListItem extends RentalContract {
  roomCode: string;
  propertyName: string;
  buildingName: string;
  primaryTenantName: string;
  primaryTenantPhone: string;
  occupantCount: number;
  daysUntilEnd: number;
}

/** A contract as its renter sees it. `leftAt` = the day this renter moved out (a roommate can leave before the contract ends). */
export interface TenantContract extends ContractListItem {
  leftAt: ISODate | null;
}

export interface UtilityReadingListItem extends UtilityReading {
  roomCode: string;
  buildingName: string;
  consumption: number;
}

export interface InvoiceListItem extends Invoice {
  roomCode: string;
  propertyName: string;
  tenantName: string;
  outstandingAmount: number;
}

export interface InvoiceDetail extends InvoiceListItem {
  items: InvoiceItem[];
  payments: Payment[];
  tenantPhone: string;
  buildingName: string;
  bankAccount: BankAccount | null;
  /** Days to pay after issue, from the contract (rental_contracts.payment_due_days); null = contract not found. */
  paymentDueDays: number | null;
}

export interface PaymentListItem extends Payment {
  invoiceNo: string;
  roomCode: string;
  tenantName: string;
  ownerName?: string; // admin views
}

export interface MaintenanceListItem extends MaintenanceRequest {
  roomCode: string;
  propertyName: string;
  tenantName: string | null;
  assigneeName: string | null;
}

export interface EmployeeListItem extends Employee {
  assignments: Array<{ propertyId: UUID; propertyName: string; buildingName: string | null }>;
}

export interface SubscriptionWithPlan extends Subscription {
  plan: SubscriptionPlan;
  usage: { properties: number; rooms: number; employees: number; aiRequests: number };
}

export interface TenantHome {
  tenant: Tenant;
  room: RoomListItem | null;
  contract: ContractListItem | null;
  currentInvoice: InvoiceListItem | null;
  outstandingAmount: number;
  openMaintenance: number;
  unreadNotifications: number;
  latestReadings: Partial<Record<UtilityType, UtilityReading>>;
}

export interface PlatformOverview {
  totalOwners: number;
  activeOwners: number;
  pendingVerifications: number;
  totalProperties: number;
  totalRooms: number;
  totalTenants: number;
  monthGmvAmount: number; // payments processed this month across all owners
  activeSubscriptions: Record<string, number>; // plan code → count
  ownerGrowth: Array<{ period: ISODate; owners: number }>;
}

export interface OwnerAccountListItem {
  ownerId: UUID;
  fullName: string;
  email: string | null;
  phone: string | null;
  planCode: string | null;
  /** Live subscription: plan and end of the current period (null = none, free limits apply). */
  planId?: UUID | null;
  planEndsAt?: ISODateTime | null;
  verificationStatus: OwnerVerification["status"] | "none";
  propertyCount: number;
  roomCount: number;
  createdAt: ISODateTime;
  /** Set when a platform admin locked the account (admin_set_owner_lock). */
  lockedAt?: ISODateTime | null;
  lockedReason?: string | null;
}

export interface OwnerVerificationListItem extends OwnerVerification {
  ownerName: string;
  ownerEmail: string | null;
}

/** Platform admin's log: who, when, which kind of change, whose account — never the content of the record. */
export interface AuditLogListItem {
  id: number;
  createdAt: ISODateTime;
  action: string;
  actorKind: "system" | "admin" | "owner" | "employee" | "renter";
  /** never filled for a renter */
  actorName: string | null;
  ownerName: string | null;
  /** only for the platform's own actions (lock, plan, verification) */
  reason: string | null;
  planCode: string | null;
}
export interface AuditLogPage {
  items: AuditLogListItem[];
  /** pass as `before` for older rows; null = nothing older */
  nextBefore: number | null;
}

/** A manager or staff member of any landlord, for the platform admin. */
export interface EmployeeAccountListItem {
  id: UUID;
  fullName: string;
  email: string | null;
  role: Employee["role"];
  status: Employee["status"];
  ownerName: string;
  /** a manager works on every property of the landlord */
  propertyCount: number;
  createdAt: ISODateTime;
}

/** One line of the landlord's activity page: who did what, in words. */
export interface OwnerActivityItem {
  id: number;
  at: string;
  text: string;
  /** null = automatic (bank transfer matched, nightly job) */
  actorId: UUID | null;
  actorName: string;
}
export interface OwnerActivityPage {
  items: OwnerActivityItem[];
  /** pass as `before` for older rows; null = nothing older */
  nextBefore: number | null;
}

/** Common list filters */
export interface RoomFilters {
  propertyId?: UUID;
  buildingId?: UUID;
  status?: RoomStatus;
  search?: string;
  /** true = only "Ngừng sử dụng" rooms; default = only rooms in use (archived rooms are hidden everywhere). */
  archived?: boolean;
}
export interface InvoiceFilters {
  status?: InvoiceStatus;
  period?: ISODate;
  search?: string;
}

/** Renter request on a contract, with display fields for the owner side. */
export interface ContractRequestListItem extends ContractRequest {
  contractNo: string;
  roomCode: string;
  tenantName: string;
  contractEndDate: ISODate;
}

/**
 * Homi platform revenue = what landlords pay Homi for plans (NOT the rent that flows through Homi).
 * Formula (packages/shared/src/platform-revenue.ts): MRR = Σ monthly-equivalent price of every `active` subscription
 * (yearly billing → price_yearly_amount / 12, rounded); `trialing` is free; `past_due` is billed but unpaid (at risk).
 */
export interface PlatformRevenue {
  /** Monthly recurring revenue, VND. */
  mrrAmount: number;
  /** mrr × 12 */
  arrAmount: number;
  payingOwners: number;
  trialingOwners: number;
  /** monthly-equivalent amount of past_due subscriptions (billed, not paid) */
  atRiskAmount: number;
  pastDueOwners: number;
  byPlan: Array<{ code: string; name: string; owners: number; mrrAmount: number }>;
}

export interface WebhookProblemItem {
  id: UUID;
  providerEventId: string;
  amount: number;
  matchStatus: string;
  error: string | null;
  receivedAt: ISODateTime;
  transferType: "in" | "out";
  accountLast4: string;
  ownerName: string | null;
}

export interface SystemMonitoring {
  days: number;
  webhooks: { byStatus: Record<string, number>; withError: number; problems: WebhookProblemItem[] };
  ai: {
    conversations: number;
    userMessages: number;
    assistantMessages: number;
    tokensIn: number;
    tokensOut: number;
    activeOwners: number;
    byDay: Array<{ day: ISODate; messages: number; tokensIn: number; tokensOut: number }>;
    /** Estimated provider cost in VND (assumed unit prices — see estimateAiCostAmount in @smarthost/shared). */
    estimatedCostAmount: number;
  };
  cron: {
    latest: Array<Pick<CronRun, "status" | "error"> & { jobName: string; startedAt: ISODateTime; finishedAt: ISODateTime | null; rowsAffected: number | null }>;
    failures: Array<{ id: number; jobName: string; startedAt: ISODateTime; error: string | null }>;
    runs: number;
  };
}

export type {
  BankAccount,
  Notification,
  RoomAsset,
  Service,
  SubscriptionPlan,
  UtilityReading,
  MaintenanceRequest,
};

// ── owner operations (manual SePay matching, first-run setup) ──────────────────────────────────────────────
/** A bank transfer the webhook could not apply (no/unknown payment code, void invoice, …) — waits for manual matching. */
export interface PaymentMatchQueueItem {
  id: UUID;
  /** Part of the transfer NOT yet applied to any invoice (= bankAmount unless an overpaid transfer was split). */
  amount: number;
  /** The whole bank transfer. */
  bankAmount: number;
  content: string;
  referenceCode: string | null;
  transactionAt: ISODateTime;
  receivedAt: ISODateTime;
  matchStatus: WebhookMatchStatus;
  /** Why the webhook did not apply it: NO_PAYMENT_CODE, INVOICE_NOT_FOUND, INVOICE_NOT_PAYABLE, … (null = unknown) */
  reason: string | null;
  /** Last 4 digits of the receiving account (never the full number to the client). */
  accountLast4: string;
  /** invoices that already took part of this transfer (an overpaid one): whose money the rest is */
  appliedInvoiceIds: UUID[];
}

/** What an anonymous visitor sees on a vacancy link (get_public_listing). */
export interface PublicListing {
  name: string;
  address: string;
  ward: string | null;
  district: string | null;
  province: string;
  phone: string;
  intro: string | null;
  rooms: Array<{
    id: UUID;
    code: string;
    building: string;
    area: number | null;
    rent: number;
    deposit: number;
    maxOccupants: number;
    amenities: string[];
    /** storage paths in `room-photos` (missing before 20270104000200) */
    photos?: string[];
  }>;
}

/** One line of the landlord's costs: typed by hand, or the cost of a finished repair (read only here). */
export interface ExpenseListItem {
  id: UUID;
  source: "expense" | "repair";
  date: ISODate;
  propertyId: UUID | null;
  propertyName: string | null;
  roomCode: string | null;
  category: ExpenseCategory;
  amount: number;
  note: string | null;
}
