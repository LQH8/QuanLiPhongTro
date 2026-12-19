import { z } from "zod";
import { amountSchema, cccdSchema, emailSchema, isoDateSchema, nonEmpty, optionalText, uuidSchema, vnPhoneSchema } from "./common";

export const tenantInputSchema = z.object({
  fullName: nonEmpty("Họ tên", 120),
  phone: vnPhoneSchema,
  email: emailSchema.optional().or(z.literal("").transform(() => undefined)),
  dateOfBirth: isoDateSchema.optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  /** Raw CCCD — hashed server-side (HMAC) and discarded; requires consent. */
  idNumber: cccdSchema.optional(),
  idConsent: z.boolean().default(false),
  permanentAddress: optionalText(255),
  occupation: optionalText(120),
  emergencyContactName: optionalText(120),
  emergencyContactPhone: vnPhoneSchema.optional().or(z.literal("").transform(() => undefined)),
  notes: optionalText(2000),
}).refine((v) => !v.idNumber || v.idConsent, {
  path: ["idConsent"],
  message: "Cần người thuê đồng ý trước khi lưu thông tin CCCD",
});
export type TenantInput = z.input<typeof tenantInputSchema>;

/** Edit form. Leaving `idNumber` empty keeps the stored CCCD hash/last4 (never cleared by an edit). */
export const tenantUpdateSchema = z.object({ tenantId: uuidSchema, data: tenantInputSchema });
export type TenantUpdateInput = z.input<typeof tenantUpdateSchema>;

/** Owner/manager invites a renter to create (or link) an app account with this email. */
export const tenantInviteSchema = z.object({ tenantId: uuidSchema, email: emailSchema });
export type TenantInviteInput = z.input<typeof tenantInviteSchema>;

/** The signed-in invitee accepts ONE invitation addressed to their confirmed email. */
export const invitationAcceptSchema = z.object({ kind: z.enum(["tenant", "employee"]), invitationId: uuidSchema });
export type InvitationAcceptInput = z.input<typeof invitationAcceptSchema>;

export const contractInputSchema = z
  .object({
    roomId: uuidSchema,
    primaryTenantId: uuidSchema,
    coTenantIds: z.array(uuidSchema).max(10).default([]),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    rentAmount: amountSchema,
    depositAmount: amountSchema,
    billingDay: z.number().int().min(1).max(28),
    paymentDueDays: z.number().int().min(0).max(30).default(5),
    terms: optionalText(10000),
  })
  .refine((v) => v.endDate > v.startDate, { path: ["endDate"], message: "Ngày kết thúc phải sau ngày bắt đầu" });
export type ContractInput = z.input<typeof contractInputSchema>;

export const terminateContractSchema = z.object({
  contractId: uuidSchema,
  terminatedOn: isoDateSchema,
  reason: nonEmpty("Lý do thanh lý", 500),
});
