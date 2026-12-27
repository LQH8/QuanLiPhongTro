/**
 * Biên bản bàn giao (nhận / trả phòng) + quyết toán cọc — migration 20261227000100.
 * The server re-validates with these schemas; the DB functions re-check permissions, state and file paths.
 */
import { z } from "zod";
import { DEPOSIT_REFUND_METHODS, HANDOVER_KINDS, ROOM_ASSET_CONDITIONS } from "@smarthost/types";
import { amountSchema, nonEmpty, optionalText, uuidSchema } from "./common";
import { meterValuesSchema } from "./tenant";

/** handover-files/{owner_id}/{report_id}/{uuid}.{ext} — the DB checks the owner and report segments too. */
export const handoverPathSchema = z
  .string()
  .regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|heic)$/, "Đường dẫn ảnh không hợp lệ");
const signaturePathSchema = handoverPathSchema.refine((p) => p.endsWith(".png"), "Chữ ký phải là ảnh PNG");

export const handoverItemSchema = z
  .object({
    assetId: uuidSchema.optional().nullable(),
    name: nonEmpty("Tên thiết bị", 120),
    quantity: z.number().int().min(1, "Số lượng ít nhất 1").max(999, "Số lượng tối đa 999"),
    condition: z.enum(ROOM_ASSET_CONDITIONS),
    unitCompensationAmount: amountSchema.max(1_000_000_000, "Giá đền bù quá lớn").default(0),
    damagedQuantity: z.number().int().min(0).default(0),
    chargeAmount: amountSchema.default(0),
    note: optionalText(500),
    photoPaths: z.array(handoverPathSchema).max(3, "Tối đa 3 ảnh mỗi thiết bị").default([]),
  })
  .refine((i) => i.damagedQuantity <= i.quantity, { message: "Số hỏng/thiếu không vượt quá số lượng", path: ["damagedQuantity"] });

export const saveHandoverSchema = z.object({
  contractId: uuidSchema,
  kind: z.enum(HANDOVER_KINDS),
  items: z.array(handoverItemSchema).max(200, "Tối đa 200 thiết bị"),
  note: optionalText(2000),
  /** starting meter values (move-in only); left out = keep what the draft has */
  meters: meterValuesSchema.optional(),
});
export type SaveHandoverInput = z.input<typeof saveHandoverSchema>;

export const completeHandoverSchema = z
  .object({
    reportId: uuidSchema,
    tenantSignedName: z.string().trim().min(2, "Nhập họ tên người thuê").max(120, "Họ tên tối đa 120 ký tự"),
    tenantSignaturePath: signaturePathSchema,
    ownerSignaturePath: signaturePathSchema,
  })
  .refine((v) => v.tenantSignaturePath !== v.ownerSignaturePath, { message: "Cần hai chữ ký khác nhau", path: ["ownerSignaturePath"] });
export type CompleteHandoverInput = z.input<typeof completeHandoverSchema>;

export const settleDepositSchema = z.object({
  contractId: uuidSchema,
  refundMethod: z.enum(DEPOSIT_REFUND_METHODS).optional().nullable(),
  note: optionalText(1000),
});
export type SettleDepositInput = z.input<typeof settleDepositSchema>;
