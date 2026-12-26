import { z } from "zod";
import { amountSchema, isoDateSchema, nonEmpty, optionalText, uuidSchema } from "./common";

/** Renter → owner: "Yêu cầu gia hạn" (desiredDate = new end date) or "Báo chuyển đi" (desiredDate = hand-back day). */
export const contractRequestInputSchema = z.object({
  contractId: uuidSchema,
  type: z.enum(["renewal", "move_out"], { message: "Chọn loại yêu cầu" }),
  desiredDate: isoDateSchema,
  note: optionalText(1000),
});
export type ContractRequestInput = z.input<typeof contractRequestInputSchema>;

export const contractRequestResponseSchema = z.object({
  requestId: uuidSchema,
  decision: z.enum(["accepted", "declined"]),
  note: optionalText(1000),
});
export type ContractRequestResponseInput = z.input<typeof contractRequestResponseSchema>;

/** Renter rates a finished repair once: 1–5 stars + optional short comment. */
export const maintenanceRatingSchema = z.object({
  requestId: uuidSchema,
  rating: z
    .number({ message: "Chọn số sao" })
    .int("Chọn số sao")
    .min(1, "Chọn từ 1 đến 5 sao")
    .max(5, "Chọn từ 1 đến 5 sao"),
  comment: optionalText(500),
});
export type MaintenanceRatingInput = z.input<typeof maintenanceRatingSchema>;

/** SUPER_ADMIN locks / unlocks a landlord account. The reason is stored and audit-logged. */
export const ownerLockSchema = z.object({
  ownerId: uuidSchema,
  locked: z.boolean(),
  reason: z.string().trim().min(5, "Lý do tối thiểu 5 ký tự").max(500, "Lý do tối đa 500 ký tự"),
});
export type OwnerLockInput = z.input<typeof ownerLockSchema>;

/** SUPER_ADMIN assigns a plan by hand; the period runs `months` months from today. */
export const ownerPlanSchema = z.object({
  ownerId: uuidSchema,
  planId: z.string({ message: "Chọn gói" }).uuid("Chọn gói"),
  months: z.number({ message: "Nhập số tháng" }).int("Phải là số nguyên").min(1, "Tối thiểu 1 tháng").max(36, "Tối đa 36 tháng"),
  reason: z.string({ message: "Nhập lý do" }).trim().min(5, "Lý do tối thiểu 5 ký tự").max(500, "Lý do tối đa 500 ký tự"),
});
export type OwnerPlanInput = z.input<typeof ownerPlanSchema>;

const limitSchema = z
  .number({ message: "Phải là số" })
  .int("Phải là số nguyên")
  .min(0, "Không được âm")
  .max(1_000_000, "Quá lớn")
  .nullable();

/** Subscription plan (null limit = không giới hạn). */
export const subscriptionPlanInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{2,32}$/, "Mã gói: 2–32 ký tự a–z, 0–9, dấu gạch dưới"),
  name: nonEmpty("Tên gói", 60),
  description: optionalText(300),
  priceMonthlyAmount: amountSchema,
  priceYearlyAmount: amountSchema,
  maxProperties: limitSchema,
  maxRooms: limitSchema,
  maxEmployees: limitSchema,
  aiMonthlyQuota: limitSchema,
  features: z.array(z.string().trim().min(1).max(120)).max(20, "Tối đa 20 tính năng").default([]),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export type SubscriptionPlanInput = z.input<typeof subscriptionPlanInputSchema>;

/** Edit: the code is the plan's stable identity (subscriptions and the public pricing page use it) — not editable. */
export const subscriptionPlanUpdateSchema = z.object({
  planId: uuidSchema,
  data: subscriptionPlanInputSchema.omit({ code: true }),
});
export type SubscriptionPlanUpdateInput = z.input<typeof subscriptionPlanUpdateSchema>;
