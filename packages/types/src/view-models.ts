/**
 * Read models returned by SmartHostDataSource. Screens render these; they never query tables directly.
 */
import type {
  AuditLog,
  BankAccount,
  Building,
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
  Service,
  Subscription,
  SubscriptionPlan,
  Tenant,
  UtilityReading,
  ISODate,
  ISODateTime,
  UUID,
} from "./database";
import type { AppRole, InvoiceStatus, RoomStatus, UtilityType } from "./enums";

export interface SessionUser {
  id: UUID;
  email: string | null;
  fullName: string;
  roles: AppRole[];
  /** For OWNER: own id. For MANAGER/STAFF: employer's owner id. Null for TENANT / SUPER_ADMIN. */
  ownerId: UUID | null;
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

export interface RoomDetail extends RoomListItem {
  services: Array<{ service: Service; unitPriceAmount: number; quantity: number }>;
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
  verificationStatus: OwnerVerification["status"] | "none";
  propertyCount: number;
  roomCount: number;
  createdAt: ISODateTime;
}

export interface OwnerVerificationListItem extends OwnerVerification {
  ownerName: string;
  ownerEmail: string | null;
}

export interface AuditLogListItem extends AuditLog {
  actorName: string | null;
}

/** Common list filters */
export interface RoomFilters {
  propertyId?: UUID;
  buildingId?: UUID;
  status?: RoomStatus;
  search?: string;
}
export interface InvoiceFilters {
  status?: InvoiceStatus;
  period?: ISODate;
  search?: string;
}

export type {
  BankAccount,
  Notification,
  Service,
  SubscriptionPlan,
  UtilityReading,
  MaintenanceRequest,
};
