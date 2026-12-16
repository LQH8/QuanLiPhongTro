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

export const INVOICE_STATUSES = [
  "draft",
  "issued",
  "partially_paid",
  "paid",
  "overdue",
  "void",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_ITEM_TYPES = [
  "rent",
  "electricity",
  "water",
  "service",
  "other",
  "discount",
] as const;
export type InvoiceItemType = (typeof INVOICE_ITEM_TYPES)[number];

export const PAYMENT_METHODS = ["bank_transfer", "cash", "other"] as const;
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
