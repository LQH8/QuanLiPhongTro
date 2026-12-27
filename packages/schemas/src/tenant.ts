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
  /** The person confirmed that another renter really shares this phone number (create only). */
  allowSamePhone: z.boolean().default(false),
  /** Đăng ký tạm trú (Luật Cư trú Đ.27–28): ngày đăng ký và ngày hết hạn */
  residenceRegisteredOn: isoDateSchema.nullish().or(z.literal("").transform(() => null)),
  residenceExpiresOn: isoDateSchema.nullish().or(z.literal("").transform(() => null)),
})
  .refine((v) => !v.idNumber || v.idConsent, {
    path: ["idConsent"],
    message: "Cần người thuê ký đồng ý trước khi lưu thông tin CCCD",
  })
  .refine((v) => !v.residenceExpiresOn || !v.residenceRegisteredOn || v.residenceExpiresOn > v.residenceRegisteredOn, {
    path: ["residenceExpiresOn"],
    message: "Ngày hết hạn phải sau ngày đăng ký",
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
    roomId: z.uuid("Chọn phòng"),
    primaryTenantId: z.uuid("Chọn người thuê"),
    coTenantIds: z.array(uuidSchema).max(10).default([]),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    rentAmount: amountSchema,
    depositAmount: amountSchema,
    billingDay: z.number().int().min(1).max(28),
    paymentDueDays: z.number().int().min(0).max(30).default(5),
    terms: optionalText(10000),
    /** Hoàn cọc trong N ngày sau khi trả phòng (in trên hợp đồng). */
    depositRefundDays: z.number().int().min(0).max(90).default(30),
    /** Báo trước N ngày khi đơn phương chấm dứt — Luật Nhà ở 2023 Đ.172 k4: ít nhất 30 trừ khi hai bên thỏa thuận khác. */
    noticeDays: z.number().int().min(0).max(180).default(30),
    paymentMethod: z.enum(["bank_transfer", "cash", "both"]).default("bank_transfer"),
  })
  .refine((v) => v.endDate > v.startDate, { path: ["endDate"], message: "Ngày kết thúc phải sau ngày bắt đầu" });
export type ContractInput = z.input<typeof contractInputSchema>;

/** Meter value read on the move-out day; optional per utility (empty = settle from the month-end reading). */
export const finalReadingSchema = z.object({
  utilityType: z.enum(["electricity", "water"]),
  value: z.number({ error: "Nhập chỉ số" }).min(0, "Chỉ số không âm").max(9_999_999_999),
});

export const meterValuesSchema = z
  .array(finalReadingSchema)
  .max(2)
  .refine((xs) => new Set(xs.map((x) => x.utilityType)).size === xs.length, { message: "Mỗi loại đồng hồ chỉ nhập một lần" });

/** Căn cứ đơn phương chấm dứt — Luật Nhà ở 2023 Đ.172 k2 (bên cho thuê) / k3 (bên thuê). Same keys as @smarthost/shared legal.ts. */
export const OWNER_TERMINATION_GROUND_KEYS = ["rent_arrears", "wrong_use", "alteration", "sublet", "disorder"] as const;
export const TENANT_TERMINATION_GROUND_KEYS = ["no_repair", "rent_increase", "third_party"] as const;

export const terminateContractSchema = z
  .object({
    contractId: uuidSchema,
    terminatedOn: isoDateSchema,
    reason: nonEmpty("Lý do thanh lý", 500),
    finalReadings: meterValuesSchema.default([]),
    terminationType: z.enum(["expired", "mutual", "tenant_unilateral", "owner_unilateral"]).default("mutual"),
    ground: z.string().max(40).optional(),
    noticeOn: isoDateSchema.optional(),
  })
  .superRefine((v, ctx) => {
    const unilateral = v.terminationType === "owner_unilateral" || v.terminationType === "tenant_unilateral";
    if (!unilateral) {
      if (v.ground) ctx.addIssue({ code: "custom", path: ["ground"], message: "Chỉ chọn căn cứ khi đơn phương chấm dứt" });
      return;
    }
    const allowed: readonly string[] = v.terminationType === "owner_unilateral" ? OWNER_TERMINATION_GROUND_KEYS : TENANT_TERMINATION_GROUND_KEYS;
    if (!v.ground || !allowed.includes(v.ground)) ctx.addIssue({ code: "custom", path: ["ground"], message: "Chọn căn cứ chấm dứt theo Điều 172" });
    if (!v.noticeOn) ctx.addIssue({ code: "custom", path: ["noticeOn"], message: "Nhập ngày đã báo cho bên kia" });
    else if (v.noticeOn > v.terminatedOn) ctx.addIssue({ code: "custom", path: ["noticeOn"], message: "Ngày báo phải trước ngày chấm dứt" });
  });
export type TerminateContractInput = z.input<typeof terminateContractSchema>;

/** Chuyển phòng: the old contract ends the day before `movedOn`; the new one takes over people, terms and deposit. */
export const transferContractSchema = z
  .object({
    contractId: uuidSchema,
    newRoomId: z.uuid("Chọn phòng chuyển đến"),
    movedOn: isoDateSchema,
    endDate: isoDateSchema,
    rentAmount: amountSchema.positive("Nhập tiền thuê"),
    depositAmount: amountSchema,
    /** the old room's meters on the moving day */
    finalReadings: meterValuesSchema.default([]),
    /** the new room's meters on the moving day */
    startReadings: meterValuesSchema.default([]),
  })
  .refine((v) => v.endDate > v.movedOn, { path: ["endDate"], message: "Ngày kết thúc phải sau ngày chuyển" });
export type TransferContractInput = z.input<typeof transferContractSchema>;

/** A roommate moves in (joinedOn) or out (leftOn) of an active contract. */
export const contractTenantChangeSchema = z.object({
  contractId: uuidSchema,
  tenantId: uuidSchema,
  date: isoDateSchema,
});
export type ContractTenantChangeInput = z.input<typeof contractTenantChangeSchema>;
