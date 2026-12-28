import { z } from "zod";
import { amountSchema, emailSchema, nonEmpty, optionalText, uuidSchema, vnPhoneSchema } from "./common";

export const maintenanceRequestInputSchema = z.object({
  roomId: uuidSchema,
  title: nonEmpty("Tiêu đề", 120),
  description: nonEmpty("Mô tả", 2000),
  category: z.enum(["electric", "plumbing", "furniture", "appliance", "internet", "other"]),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  photoPaths: z.array(z.string().max(500)).max(5).default([]),
});
export type MaintenanceRequestInput = z.input<typeof maintenanceRequestInputSchema>;

export const maintenanceUpdateSchema = z.object({
  requestId: uuidSchema,
  /** Every field is optional: only what is sent is changed (absent = keep the stored value). */
  status: z.enum(["assigned", "in_progress", "resolved", "closed", "cancelled"]).optional(),
  assignedEmployeeId: uuidSchema.nullable().optional(),
  costAmount: amountSchema.nullable().optional(),
  /** null clears the note */
  note: z.string().trim().max(1000, "Ghi chú tối đa 1000 ký tự").nullable().optional(),
});

const employeeFields = z.object({
  fullName: nonEmpty("Họ tên", 120),
  phone: vnPhoneSchema.optional(),
  role: z.enum(["MANAGER", "STAFF"]),
  /** STAFF only sees these properties; a MANAGER works on all of them, so the list may be empty */
  propertyIds: z.array(uuidSchema),
});
const staffNeedsProperty = (v: { role: string; propertyIds: string[] }) => v.role === "MANAGER" || v.propertyIds.length > 0;
const NEEDS_PROPERTY = { path: ["propertyIds"], message: "Chọn ít nhất một khu trọ" };

export const employeeInviteSchema = employeeFields.extend({ email: emailSchema }).refine(staffNeedsProperty, NEEDS_PROPERTY);
export const employeeUpdateSchema = employeeFields.extend({ employeeId: uuidSchema }).refine(staffNeedsProperty, NEEDS_PROPERTY);
export type EmployeeUpdateInput = z.input<typeof employeeUpdateSchema>;
export const employeeIdSchema = z.object({ employeeId: uuidSchema });
export const invitedEmailSchema = z.object({ employeeId: uuidSchema, email: emailSchema });
export type InvitedEmailInput = z.input<typeof invitedEmailSchema>;
export type EmployeeInviteInput = z.input<typeof employeeInviteSchema>;

export const ownerVerificationSchema = z.object({
  businessName: optionalText(200),
  taxCode: z.string().trim().regex(/^\d{10}(\d{3})?$/, "Mã số thuế gồm 10 hoặc 13 chữ số").optional(),
  documentPaths: z.array(z.string().max(500)).min(1, "Tải lên ít nhất một giấy tờ").max(6),
});

export const reviewVerificationSchema = z
  .object({
    verificationId: uuidSchema,
    decision: z.enum(["approved", "rejected"]),
    rejectionReason: optionalText(500),
  })
  .refine((v) => v.decision === "approved" || !!v.rejectionReason, {
    path: ["rejectionReason"],
    message: "Nhập lý do từ chối",
  });

export const aiChatMessageSchema = z.object({
  conversationId: uuidSchema.optional(),
  message: nonEmpty("Tin nhắn", 4000),
});

/** Upload limits shared by web + mobile; server re-checks magic bytes. */
export const UPLOAD_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  imageMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/heic"],
  documentMimeTypes: ["image/jpeg", "image/png", "application/pdf"],
} as const;
