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
import type { ContractDocumentContent } from "./contract-document";
import type {
  AiMessageRole,
  AppRole,
  ContractDocumentKind,
  ContractRequestStatus,
  ContractRequestType,
  ContractStatus,
  DepositRefundMethod,
  HandoverKind,
  HandoverStatus,
  CronRunStatus,
  EmployeeRole,
  EmployeeStatus,
  Gender,
  InvoiceItemType,
  ExpenseCategory,
  InvoiceKind,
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
  RoomAssetCategory,
  RoomAssetCondition,
  RoomStatus,
  RentPaymentMethod,
  TerminationType,
  ViewingStatus,
  AmendmentStatus,
  ServicePricingType,
  SignatureMethod,
  SignatureParty,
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
  /** Địa chỉ của chủ nhà — in trên hợp đồng (Luật Nhà ở 2023 Đ.163 k1). 20261228000100 */
  address: string | null;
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
  /** PCCC checklist of the property (20261228000300): item key → done, plus `checkedOn` (YYYY-MM-DD). */
  fire_safety_checklist: FireSafetyChecklist;
}

export type FireSafetyChecklist = Partial<Record<string, boolean | string>>;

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
  /** bucket `room-photos`, first = cover (missing before 20270104000200) */
  photo_paths?: string[];
  /**
   * "Ngừng sử dụng" (20261225000100): null = đang dùng. Chỉ đổi qua archive_room()/restore_room().
   * Optional because rows read before that migration is applied simply lack the column — treat missing as null.
   */
  archived_at?: ISODateTime | null;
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
  /** Đăng ký tạm trú (Luật Cư trú Đ.27–28, 20261228000300) */
  residence_registered_on: ISODate | null;
  residence_expires_on: ISODate | null;
}

/** Bằng chứng đồng ý xử lý dữ liệu CCCD (Luật 91/2025 Đ.9, 20261228000300). Rút lại = `withdrawn_at`. */
export interface ConsentRecord {
  id: UUID;
  owner_id: UUID;
  tenant_id: UUID;
  purpose: "identity_contract";
  content_version: string;
  channel: "portal" | "paper";
  granted_at: ISODateTime;
  collected_by: UUID | null;
  withdrawn_at: ISODateTime | null;
  withdrawn_by: UUID | null;
  created_at: ISODateTime;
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
  /** Số ngày hoàn cọc sau khi trả phòng và quyết toán (20261228000100). */
  deposit_refund_days: number;
  /** Số ngày báo trước khi đơn phương chấm dứt (Luật Nhà ở 2023 Đ.172 k4: ít nhất 30 trừ khi thỏa thuận khác). */
  notice_days: number;
  payment_method: RentPaymentMethod;
  /** Set only when the owner and the primary renter have signed the contract document (no longer at creation). */
  signed_at: ISODateTime | null;
  /** the contract this one continues after a room change; its deposit moved here (20270105000100) */
  transferred_from?: UUID | null;
  terminated_at: ISODateTime | null;
  termination_reason: string | null;
  /** 20261228000200 — null on contracts ended before typed termination */
  termination_type: TerminationType | null;
  /** căn cứ đơn phương chấm dứt (OWNER_TERMINATION_GROUNDS / TENANT_TERMINATION_GROUNDS) */
  termination_ground: string | null;
  /** ngày đã báo cho bên kia (đơn phương) */
  termination_notice_on: ISODate | null;
  /** giá thuê mới theo phụ lục, áp dụng từ next_rent_from (hóa đơn chia tháng quanh mốc) */
  next_rent_amount: number | null;
  next_rent_from: ISODate | null;
  /** các mức giá trước đó, cũ nhất trước; until = ngày đầu của mức giá kế tiếp */
  prev_rents: Array<{ amount: number; until: ISODate }>;
}

/** Phụ lục gia hạn / đổi giá thuê (20261228000200): người thuê chính đồng ý trong cổng, hoặc chủ xác nhận bản giấy. */
export interface ContractAmendment {
  id: UUID;
  owner_id: UUID;
  contract_id: UUID;
  kind: "renewal";
  old_end_date: ISODate;
  new_end_date: ISODate;
  old_rent_amount: number;
  /** null = giá thuê không đổi */
  new_rent_amount: number | null;
  rent_from: ISODate | null;
  note: string | null;
  status: AmendmentStatus;
  accepted_method: "portal" | "paper" | null;
  proposed_by: UUID | null;
  responded_by: UUID | null;
  responded_at: ISODateTime | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Link công khai giới thiệu phòng trống của một khu trọ (20261229000100). Tắt cho tới khi chủ bật. */
export interface PropertyListing {
  id: UUID;
  owner_id: UUID;
  property_id: UUID;
  slug: string;
  is_active: boolean;
  contact_phone: string;
  intro: string | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Lịch hẹn xem phòng của khách vãng lai; dữ liệu cá nhân, tự xóa sau 180 ngày, không ghi audit log. */
export interface ViewingRequest {
  id: UUID;
  owner_id: UUID;
  listing_id: UUID;
  room_id: UUID;
  visitor_name: string;
  visitor_phone: string;
  preferred_at: ISODateTime;
  note: string | null;
  status: ViewingStatus;
  consent_at: ISODateTime;
  created_at: ISODateTime;
  updated_at: ISODateTime;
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

/**
 * Meter value read on a contract's move-out day (written only by terminate_rental_contract). Splits the month's single
 * reading between the leaving renter (start → reading_value) and the next one (reading_value → month-end reading).
 */
export interface MeterHandover {
  id: UUID;
  owner_id: UUID;
  contract_id: UUID;
  room_id: UUID;
  utility_type: UtilityType;
  /** 'move_in' = the value the renter starts from (20270105000100); absent on an older database = 'move_out' */
  kind?: HandoverKind;
  reading_value: number;
  read_on: ISODate;
  recorded_by: UUID | null;
  created_at: ISODateTime;
}

/** Văn bản hợp đồng / phụ lục / thông báo — bất biến, có phiên bản và mã băm (20261228000100). */
export interface ContractDocument {
  id: UUID;
  owner_id: UUID;
  contract_id: UUID;
  version: number;
  kind: ContractDocumentKind;
  content: ContractDocumentContent;
  /** sha256 hex of content::text, computed by the database */
  content_hash: string;
  created_by: UUID | null;
  created_at: ISODateTime;
}

/** Bằng chứng ký một văn bản: bên ký, phương thức, mã băm văn bản tại thời điểm ký (20261228000100). */
export interface ContractSignature {
  id: UUID;
  owner_id: UUID;
  contract_id: UUID;
  document_id: UUID;
  party: SignatureParty;
  tenant_id: UUID | null;
  method: SignatureMethod;
  signer_user_id: UUID | null;
  signer_name: string;
  document_hash: string;
  /** contract-files/{owner_id}/{contract_id}/{uuid}.{jpg|png|pdf} — scan of the signed paper copy (paper method only) */
  evidence_path: string | null;
  signed_at: ISODateTime;
}

/** Biên bản nhận / trả phòng (20261227000100). Nháp sửa được; ký xong (`completed`) thì khóa. */
export interface HandoverReport {
  id: UUID;
  owner_id: UUID;
  contract_id: UUID;
  room_id: UUID;
  kind: HandoverKind;
  status: HandoverStatus;
  note: string | null;
  tenant_signed_name: string | null;
  /** handover-files/{owner_id}/{report_id}/{uuid}.png */
  tenant_signature_path: string | null;
  owner_signature_path: string | null;
  /** starting meter values of a move-in report; written to meter_handovers when it is signed (20270105000100) */
  meter_values?: Array<{ utility_type: UtilityType; value: number }>;
  created_by: UUID | null;
  completed_by: UUID | null;
  completed_at: ISODateTime | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

/** Một thiết bị trong biên bản bàn giao. */
export interface HandoverItem {
  id: UUID;
  owner_id: UUID;
  report_id: UUID;
  asset_id: UUID | null;
  name: string;
  quantity: number;
  condition: RoomAssetCondition;
  /** giá đền bù mỗi cái, chụp lại lúc lập biên bản */
  unit_compensation_amount: number;
  damaged_quantity: number;
  /** tiền đền bù trừ vào cọc (chỉ biên bản trả phòng) */
  charge_amount: number;
  note: string | null;
  photo_paths: string[];
  sort_order: number;
  created_at: ISODateTime;
}

/** Quyết toán cọc: cọc = trừ nợ + trừ đền bù + hoàn lại. Mỗi hợp đồng một lần, không sửa/xóa. */
export interface DepositSettlement {
  id: UUID;
  owner_id: UUID;
  contract_id: UUID;
  room_id: UUID;
  move_out_report_id: UUID;
  deposit_amount: number;
  debt_offset_amount: number;
  damage_amount: number;
  damage_covered_amount: number;
  refund_amount: number;
  /** đền bù vượt quá cọc — khách còn nợ, thu ngoài app */
  damage_unpaid_amount: number;
  refund_method: DepositRefundMethod | null;
  note: string | null;
  settled_by: UUID | null;
  settled_at: ISODateTime;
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

/** Thiết bị bàn giao của phòng. `compensation_amount` = giá trị đền bù cho MỖI cái (tổng = quantity × compensation_amount). */
export interface RoomAsset extends OwnedRow {
  room_id: UUID;
  name: string;
  category: RoomAssetCategory;
  quantity: number;
  condition: RoomAssetCondition;
  compensation_amount: number;
  note: string | null;
  sort_order: number;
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
  /** missing on a database without 20270104000100 = monthly */
  kind?: InvoiceKind;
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

/** A landlord's own SePay webhook key (20270103000100). Only its SHA-256 is stored; the hash is not readable by clients. */
export interface SepayConnection {
  owner_id: UUID;
  key_last4: string;
  created_at: ISODateTime;
  /** SePay called the webhook with this key at least once */
  last_used_at: ISODateTime | null;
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
  /** Note from whoever handles the repair; the renter who reported it can read it. Missing before migration 20261230000100. */
  resolution_note?: string | null;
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

/** A browser / phone that turned push notifications on. The keys (p256dh, auth) are never readable by clients. */
export interface PushSubscriptionRow {
  id: UUID;
  user_id: UUID;
  endpoint: string;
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

/** A cost the landlord paid; never edited or deleted, only voided (20270104000300). */
export interface Expense extends OwnedRow {
  /** null = shared by every khu trọ */
  property_id: UUID | null;
  category: ExpenseCategory;
  amount: number;
  spent_on: ISODate;
  note: string | null;
  created_by: UUID | null;
  voided_at: ISODateTime | null;
  voided_by: UUID | null;
  void_reason: string | null;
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
  meter_handovers: MeterHandover;
  handover_reports: HandoverReport;
  contract_documents: ContractDocument;
  contract_signatures: ContractSignature;
  contract_amendments: ContractAmendment;
  property_listings: PropertyListing;
  viewing_requests: ViewingRequest;
  consent_records: ConsentRecord;
  handover_items: HandoverItem;
  deposit_settlements: DepositSettlement;
  services: Service;
  room_services: RoomService;
  room_assets: RoomAsset;
  bank_accounts: BankAccount;
  expenses: Expense;
  invoices: Invoice;
  invoice_items: InvoiceItem;
  payments: Payment;
  payment_webhook_events: PaymentWebhookEvent;
  sepay_connections: SepayConnection;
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
