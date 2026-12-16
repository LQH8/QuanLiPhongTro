/**
 * Row types for every table in `public`. Hand-written contract that the migrations in
 * backend/supabase/migrations MUST match. When the Supabase CLI is available, compare against
 * `supabase gen types typescript` output and reconcile.
 *
 * Conventions:
 * - uuid → string, timestamptz → ISO string, date → "YYYY-MM-DD" string
 * - money: bigint VND stored, surfaced as `number` (safe below 2^53) — suffix `_amount`
 * - `owner_id` = isolation key (the OWNER's profile id). Never trust it from the client.
 */
import type {
  AiMessageRole,
  AppRole,
  ContractRequestStatus,
  ContractRequestType,
  ContractStatus,
  CronRunStatus,
  EmployeeRole,
  EmployeeStatus,
  Gender,
  InvoiceItemType,
  InvoiceStatus,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  NotificationChannel,
  NotificationStatus,
  PaymentMethod,
  PaymentStatus,
  PropertyStatus,
  QrPurpose,
  ReadingSource,
  RoomStatus,
  ServicePricingType,
  SubscriptionStatus,
  TenantStatus,
  UtilityPricingModel,
  UtilityType,
  VerificationStatus,
  WebhookMatchStatus,
} from "./enums";

export type UUID = string;
export type ISODateTime = string;
export type ISODate = string;
export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

interface Timestamps {
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

interface OwnedRow extends Timestamps {
  id: UUID;
  owner_id: UUID;
}

export interface Profile extends Timestamps {
  id: UUID; // = auth.users.id
  full_name: string;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  /** Set by a platform admin (admin_set_owner_lock): the owner and their employees lose access; renters keep theirs. */
  locked_at: ISODateTime | null;
  locked_reason: string | null;
  locked_by: UUID | null;
}

export interface UserRole {
  id: UUID;
  user_id: UUID;
  role: AppRole;
  created_at: ISODateTime;
}

/** Khu nhà trọ */
export interface Property extends OwnedRow {
  name: string;
  address: string;
  ward: string | null;
  district: string | null;
  province: string;
  description: string | null;
  status: PropertyStatus;
}

/** Tòa nhà */
export interface Building extends OwnedRow {
  property_id: UUID;
  name: string;
  code: string;
  floors_count: number;
  status: PropertyStatus;
}

/** Tầng */
export interface Floor extends OwnedRow {
  building_id: UUID;
  name: string;
  level: number;
}

export interface Room extends OwnedRow {
  property_id: UUID;
  building_id: UUID;
  floor_id: UUID | null;
  code: string;
  area_m2: number | null;
  base_rent_amount: number;
  deposit_amount: number;
  max_occupants: number;
  status: RoomStatus;
  amenities: string[];
  description: string | null;
}

export interface RoomQrCode extends OwnedRow {
  room_id: UUID;
  /** sha256 of the random token; raw token only shown once at creation. */
  token_hash: string;
  purpose: QrPurpose;
  expires_at: ISODateTime | null;
  revoked_at: ISODateTime | null;
  created_by: UUID | null;
}

/** Người thuê phòng */
export interface Tenant extends OwnedRow {
  user_id: UUID | null;
  full_name: string;
  phone: string;
  email: string | null;
  date_of_birth: ISODate | null;
  gender: Gender | null;
  /** HMAC-SHA256 of CCCD number — the full number is never stored. */
  id_number_hash: string | null;
  id_number_last4: string | null;
  id_consent_at: ISODateTime | null;
  permanent_address: string | null;
  occupation: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  status: TenantStatus;
  notes: string | null;
}

export interface RentalContract extends OwnedRow {
  room_id: UUID;
  primary_tenant_id: UUID;
  contract_no: string;
  start_date: ISODate;
  end_date: ISODate;
  rent_amount: number;
  deposit_amount: number;
  /** Day of month invoices are generated (1–28). */
  billing_day: number;
  /** Days after issue until due. */
  payment_due_days: number;
  status: ContractStatus;
  terms: string | null;
  signed_at: ISODateTime | null;
  terminated_at: ISODateTime | null;
  termination_reason: string | null;
}

/** Invitation for a renter to link their own account to a tenants row (accepted by the renter — SEC-002). */
export interface TenantInvitation {
  id: UUID;
  owner_id: UUID;
  tenant_id: UUID;
  /** lower-cased email the invitation is addressed to */
  email: string;
  status: "pending" | "accepted" | "revoked";
  created_by: UUID | null;
  created_at: ISODateTime;
  expires_at: ISODateTime;
  accepted_at: ISODateTime | null;
}

export interface ContractTenant {
  owner_id: UUID;
  contract_id: UUID;
  tenant_id: UUID;
  is_primary: boolean;
  joined_at: ISODate;
  left_at: ISODate | null;
  created_at: ISODateTime;
}

export interface UtilityTier {
  /** inclusive lower bound (units) */
  from: number;
  /** exclusive upper bound; null = unbounded */
  to: number | null;
  unit_price_amount: number;
}

export interface UtilityRate extends OwnedRow {
  property_id: UUID | null; // null = default for all properties of the owner
  utility_type: UtilityType;
  pricing_model: UtilityPricingModel;
  unit_price_amount: number | null; // flat
  tiers: UtilityTier[] | null; // tiered
  effective_from: ISODate;
  effective_to: ISODate | null;
}

export interface UtilityReading extends OwnedRow {
  room_id: UUID;
  utility_type: UtilityType;
  /** First day of the billing month. */
  period: ISODate;
  previous_value: number;
  current_value: number;
  meter_reset: boolean;
  photo_path: string | null;
  source: ReadingSource;
  ocr_confidence: number | null;
  recorded_by: UUID | null;
  confirmed_by: UUID | null;
  confirmed_at: ISODateTime | null;
}

/** Wi-Fi, rác, gửi xe, ... (điện/nước dùng utility_rates) */
export interface Service extends OwnedRow {
  name: string;
  code: string;
  unit: string;
  pricing_type: ServicePricingType;
  unit_price_amount: number;
  is_active: boolean;
}

export interface RoomService extends OwnedRow {
  room_id: UUID;
  service_id: UUID;
  unit_price_amount: number | null; // override
  quantity: number;
  is_active: boolean;
}

export interface BankAccount extends OwnedRow {
  bank_bin: string; // 6-digit Napas BIN
  bank_code: string; // e.g. VCB, MB, TCB
  bank_name: string;
  account_number: string;
  account_name: string;
  is_default: boolean;
}

export interface Invoice extends OwnedRow {
  contract_id: UUID;
  room_id: UUID;
  tenant_id: UUID;
  invoice_no: string;
  period: ISODate;
  issue_date: ISODate | null;
  due_date: ISODate | null;
  status: InvoiceStatus;
  subtotal_amount: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  /** "SH" + 8 Crockford base32 chars — goes in the bank transfer content. */
  payment_code: string;
  notes: string | null;
  issued_at: ISODateTime | null;
  voided_at: ISODateTime | null;
  void_reason: string | null;
}

export interface InvoiceItem extends OwnedRow {
  invoice_id: UUID;
  item_type: InvoiceItemType;
  description: string;
  quantity: number;
  unit_price_amount: number;
  amount: number;
  service_id: UUID | null;
  utility_reading_id: UUID | null;
  sort_order: number;
}

export interface Payment extends OwnedRow {
  invoice_id: UUID;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  paid_at: ISODateTime;
  webhook_event_id: UUID | null;
  reference: string | null;
  idempotency_key: string | null;
  recorded_by: UUID | null;
  notes: string | null;
  reversed_at: ISODateTime | null;
  reverse_reason: string | null;
}

export interface PaymentWebhookEvent {
  id: UUID;
  owner_id: UUID | null; // resolved from account_number
  provider: "sepay";
  provider_event_id: string;
  account_number: string;
  amount: number;
  content: string;
  reference_code: string | null;
  transfer_type: "in" | "out";
  transaction_at: ISODateTime;
  payload: Json;
  match_status: WebhookMatchStatus;
  matched_invoice_id: UUID | null;
  processed_at: ISODateTime | null;
  error: string | null;
  received_at: ISODateTime;
}

export interface MaintenanceRequest extends OwnedRow {
  room_id: UUID;
  tenant_id: UUID | null;
  reported_by: UUID | null;
  title: string;
  description: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  assigned_employee_id: UUID | null;
  photo_paths: string[];
  cost_amount: number | null;
  resolved_at: ISODateTime | null;
  /** 1–5 stars from the renter once the repair is resolved/closed (rate_maintenance_request, once). */
  rating: number | null;
  rating_comment: string | null;
  rated_at: ISODateTime | null;
  rated_by: UUID | null;
}

/** Renter's request on a contract: renew (desired = new end date) or move out (desired = hand-back day). */
export interface ContractRequest extends OwnedRow {
  contract_id: UUID;
  tenant_id: UUID;
  requested_by: UUID | null;
  type: ContractRequestType;
  desired_date: ISODate;
  note: string | null;
  status: ContractRequestStatus;
  response_note: string | null;
  responded_by: UUID | null;
  responded_at: ISODateTime | null;
}

export interface Employee extends OwnedRow {
  user_id: UUID | null;
  full_name: string;
  phone: string | null;
  email: string;
  role: EmployeeRole;
  status: EmployeeStatus;
  invited_at: ISODateTime;
  joined_at: ISODateTime | null;
  /** Set while locked (status 'disabled') by set_employee_locked(); cleared on unlock. */
  disabled_at: ISODateTime | null;
  disabled_reason: string | null;
}

export interface EmployeeAssignment {
  id: UUID;
  owner_id: UUID;
  employee_id: UUID;
  property_id: UUID;
  building_id: UUID | null; // null = whole property
  created_at: ISODateTime;
}

export interface Notification {
  id: UUID;
  owner_id: UUID | null;
  recipient_user_id: UUID;
  type: string;
  title: string;
  body: string;
  data: Json;
  channel: NotificationChannel;
  status: NotificationStatus;
  attempts: number;
  sent_at: ISODateTime | null;
  read_at: ISODateTime | null;
  created_at: ISODateTime;
}

export interface OwnerVerification extends OwnedRow {
  status: VerificationStatus;
  business_name: string | null;
  tax_code: string | null;
  id_number_last4: string | null;
  document_paths: string[];
  submitted_at: ISODateTime;
  reviewed_by: UUID | null;
  reviewed_at: ISODateTime | null;
  rejection_reason: string | null;
}

export interface SubscriptionPlan extends Timestamps {
  id: UUID;
  code: string; // free | pro | business
  name: string;
  description: string | null;
  price_monthly_amount: number;
  price_yearly_amount: number;
  max_properties: number | null; // null = unlimited
  max_rooms: number | null;
  max_employees: number | null;
  ai_monthly_quota: number | null;
  features: string[];
  is_active: boolean;
  sort_order: number;
}

export interface Subscription extends OwnedRow {
  plan_id: UUID;
  status: SubscriptionStatus;
  current_period_start: ISODateTime;
  current_period_end: ISODateTime;
  cancel_at: ISODateTime | null;
}

export interface AuditLog {
  id: number;
  owner_id: UUID | null;
  actor_id: UUID | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before: Json | null;
  after: Json | null;
  ip: string | null;
  user_agent: string | null;
  /** Stable external id of the event (idempotency / references). */
  event_id: UUID;
  /** Trace id of the HTTP request that caused the change (x-request-id). */
  request_id: string | null;
  metadata: Json;
  created_at: ISODateTime;
}

export const AUTH_EVENT_TYPES = [
  "login_success",
  "login_failure",
  "logout",
  "signup",
  "password_reset_requested",
  "password_changed",
  "rate_limited",
  "suspicious",
] as const;
export type AuthEventType = (typeof AUTH_EVENT_TYPES)[number];

/** Authentication log — written only by the backend (service role). */
export interface AuthEvent {
  id: number;
  event_id: UUID;
  event_type: AuthEventType;
  user_id: UUID | null;
  /** HMAC of the lower-cased email; the raw email is never stored. */
  email_hmac: string | null;
  ip: string | null;
  user_agent: string | null;
  request_id: string | null;
  metadata: Json;
  created_at: ISODateTime;
}

/** Application telemetry — best effort, batched, deduplicated by event_id, short retention. */
export interface TelemetryEvent {
  id: number;
  event_id: UUID;
  event_type: string;
  user_id: UUID | null;
  occurred_at: ISODateTime;
  received_at: ISODateTime;
  request_id: string | null;
  props: Json;
}

export interface AiConversation extends OwnedRow {
  user_id: UUID;
  title: string;
}

export interface AiMessage {
  id: UUID;
  owner_id: UUID;
  conversation_id: UUID;
  role: AiMessageRole;
  content: string;
  tool_calls: Json | null;
  tokens_in: number | null;
  tokens_out: number | null;
  created_at: ISODateTime;
}

/** Scheduled job run (written by the cron Route Handlers with the service role; SUPER_ADMIN reads). */
export interface CronRun {
  id: number;
  job_name: string;
  status: CronRunStatus;
  started_at: ISODateTime;
  finished_at: ISODateTime | null;
  rows_affected: number | null;
  error: string | null;
  request_id: string | null;
}

/** Table name → row type, for generic helpers. */
export interface Tables {
  profiles: Profile;
  user_roles: UserRole;
  properties: Property;
  buildings: Building;
  floors: Floor;
  rooms: Room;
  room_qr_codes: RoomQrCode;
  tenants: Tenant;
  rental_contracts: RentalContract;
  contract_tenants: ContractTenant;
  tenant_invitations: TenantInvitation;
  utility_rates: UtilityRate;
  utility_readings: UtilityReading;
  services: Service;
  room_services: RoomService;
  bank_accounts: BankAccount;
  invoices: Invoice;
  invoice_items: InvoiceItem;
  payments: Payment;
  payment_webhook_events: PaymentWebhookEvent;
  maintenance_requests: MaintenanceRequest;
  employees: Employee;
  employee_assignments: EmployeeAssignment;
  notifications: Notification;
  owner_verifications: OwnerVerification;
  subscription_plans: SubscriptionPlan;
  subscriptions: Subscription;
  audit_logs: AuditLog;
  auth_events: AuthEvent;
  telemetry_events: TelemetryEvent;
  ai_conversations: AiConversation;
  ai_messages: AiMessage;
  contract_requests: ContractRequest;
  cron_runs: CronRun;
}
export type TableName = keyof Tables;
