/**
 * Domain enums. Values are stored as `text` + CHECK constraints in Postgres
 * (see backend/supabase/migrations) — keep both in sync.
 */

export const APP_ROLES = ["SUPER_ADMIN", "OWNER", "MANAGER", "STAFF", "TENANT"] as const;
export type AppRole = (typeof APP_ROLES)[number];

/** Roles that act on an owner's business data (not tenants, not platform admin). */
export const OWNER_SIDE_ROLES = ["OWNER", "MANAGER", "STAFF"] as const;
export type OwnerSideRole = (typeof OWNER_SIDE_ROLES)[number];

export const EMPLOYEE_ROLES = ["MANAGER", "STAFF"] as const;
export type EmployeeRole = (typeof EMPLOYEE_ROLES)[number];

export const EMPLOYEE_STATUSES = ["invited", "active", "disabled"] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const PROPERTY_STATUSES = ["active", "archived"] as const;
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];

export const ROOM_STATUSES = ["vacant", "occupied", "reserved", "maintenance"] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];

export const TENANT_STATUSES = ["active", "inactive"] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const GENDERS = ["male", "female", "other"] as const;
export type Gender = (typeof GENDERS)[number];

export const CONTRACT_STATUSES = ["draft", "active", "expired", "terminated"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const UTILITY_TYPES = ["electricity", "water"] as const;
export type UtilityType = (typeof UTILITY_TYPES)[number];

export const UTILITY_PRICING_MODELS = ["flat", "tiered"] as const;
export type UtilityPricingModel = (typeof UTILITY_PRICING_MODELS)[number];

export const READING_SOURCES = ["manual", "ocr"] as const;
export type ReadingSource = (typeof READING_SOURCES)[number];

export const SERVICE_PRICING_TYPES = ["fixed", "per_person", "metered"] as const;
export type ServicePricingType = (typeof SERVICE_PRICING_TYPES)[number];

/** Thiết bị bàn giao (room_assets) — tình trạng khi bàn giao / kiểm tra, dùng để đối chiếu lúc trả phòng. */
export const ROOM_ASSET_CONDITIONS = ["good", "needs_maintenance", "broken"] as const;
export type RoomAssetCondition = (typeof ROOM_ASSET_CONDITIONS)[number];

/** Biên bản bàn giao (handover_reports). */
export const HANDOVER_KINDS = ["move_in", "move_out"] as const;
export type HandoverKind = (typeof HANDOVER_KINDS)[number];
export const HANDOVER_STATUSES = ["draft", "completed"] as const;
export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];
export const DEPOSIT_REFUND_METHODS = ["cash", "bank_transfer"] as const;
export type DepositRefundMethod = (typeof DEPOSIT_REFUND_METHODS)[number];

export const ROOM_ASSET_CATEGORIES = ["cooling", "water_heater", "furniture", "appliance", "kitchen", "electrical", "other"] as const;
export type RoomAssetCategory = (typeof ROOM_ASSET_CATEGORIES)[number];

export const INVOICE_STATUSES = [
  "draft",
  "issued",
  "partially_paid",
  "paid",
  "overdue",
  "void",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** `supplementary` = hóa đơn bổ sung sau khi hóa đơn tháng đã phát hành (20270104000100). */
export const INVOICE_KINDS = ["monthly", "supplementary"] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

export const INVOICE_ITEM_TYPES = [
  "rent",
  "electricity",
  "water",
  "service",
  "other",
  "discount",
] as const;
export type InvoiceItemType = (typeof INVOICE_ITEM_TYPES)[number];

/** `deposit` = trừ vào tiền cọc khi quyết toán trả phòng — chỉ settle_deposit() tạo được. */
export const PAYMENT_METHODS = ["bank_transfer", "cash", "other", "deposit"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ["confirmed", "reversed"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const WEBHOOK_MATCH_STATUSES = [
  "unmatched",
  "matched",
  "partial",
  "overpaid",
  "ignored",
  "manual",
] as const;
export type WebhookMatchStatus = (typeof WEBHOOK_MATCH_STATUSES)[number];

/** Chi phí của chủ nhà (20270104000300). */
export const EXPENSE_CATEGORIES = ["utilities", "internet", "repair", "cleaning", "salary", "lease", "tax", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const MAINTENANCE_CATEGORIES = [
  "electric",
  "plumbing",
  "furniture",
  "appliance",
  "internet",
  "other",
] as const;
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];

export const MAINTENANCE_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type MaintenancePriority = (typeof MAINTENANCE_PRIORITIES)[number];

export const MAINTENANCE_STATUSES = [
  "open",
  "assigned",
  "in_progress",
  "resolved",
  "closed",
  "cancelled",
] as const;
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];

export const QR_PURPOSES = ["room_info", "tenant_onboarding", "maintenance_report"] as const;
export type QrPurpose = (typeof QR_PURPOSES)[number];

export const NOTIFICATION_CHANNELS = ["in_app", "email", "push", "zalo"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = ["pending", "sent", "failed", "read"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const VERIFICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "cancelled",
  "expired",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const AI_MESSAGE_ROLES = ["user", "assistant", "tool"] as const;
export type AiMessageRole = (typeof AI_MESSAGE_ROLES)[number];

export const CONTRACT_REQUEST_TYPES = ["renewal", "move_out"] as const;
export type ContractRequestType = (typeof CONTRACT_REQUEST_TYPES)[number];

export const CONTRACT_REQUEST_STATUSES = ["pending", "accepted", "declined"] as const;
export type ContractRequestStatus = (typeof CONTRACT_REQUEST_STATUSES)[number];

export const CRON_RUN_STATUSES = ["running", "succeeded", "failed"] as const;
export type CronRunStatus = (typeof CRON_RUN_STATUSES)[number];

/** Văn bản pháp lý của một hợp đồng (20261228000100): bản hợp đồng, phụ lục gia hạn, thông báo chấm dứt. */
export const CONTRACT_DOCUMENT_KINDS = ["contract", "renewal_annex", "termination_notice"] as const;
export type ContractDocumentKind = (typeof CONTRACT_DOCUMENT_KINDS)[number];

export const SIGNATURE_PARTIES = ["owner", "tenant"] as const;
export type SignatureParty = (typeof SIGNATURE_PARTIES)[number];

/** in_app = chủ/quản lý xác nhận bằng tài khoản; portal = người thuê chấp nhận trong cổng; paper = ký tay trên bản in. */
export const SIGNATURE_METHODS = ["in_app", "portal", "paper"] as const;
export type SignatureMethod = (typeof SIGNATURE_METHODS)[number];

export const RENT_PAYMENT_METHODS = ["bank_transfer", "cash", "both"] as const;
export type RentPaymentMethod = (typeof RENT_PAYMENT_METHODS)[number];

/** Loại chấm dứt hợp đồng (Luật Nhà ở 2023 Đ.171–172, 20261228000200). */
export const TERMINATION_TYPES = ["expired", "mutual", "tenant_unilateral", "owner_unilateral"] as const;
export type TerminationType = (typeof TERMINATION_TYPES)[number];

export const VIEWING_STATUSES = ["new", "confirmed", "done", "cancelled"] as const;
export type ViewingStatus = (typeof VIEWING_STATUSES)[number];

export const AMENDMENT_STATUSES = ["proposed", "accepted", "declined", "cancelled"] as const;
export type AmendmentStatus = (typeof AMENDMENT_STATUSES)[number];
