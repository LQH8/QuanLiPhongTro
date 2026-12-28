import { z } from "zod";

export const uuidSchema = z.string().uuid({ message: "ID không hợp lệ" });
export const nonEmpty = (label: string, max = 200) =>
  z.string().trim().min(1, `${label} không được để trống`).max(max, `${label} tối đa ${max} ký tự`);
export const optionalText = (max = 2000) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : null));

/** Integer VND, >= 0. */
export const amountSchema = z
  .number({ message: "Số tiền phải là số" })
  .int("Số tiền phải là số nguyên (đồng)")
  .min(0, "Số tiền không được âm")
  .max(10_000_000_000, "Số tiền quá lớn");
export const positiveAmountSchema = amountSchema.refine((v) => v > 0, "Số tiền phải lớn hơn 0");

/** Typed any usual way ("+84 912 345 678", "0912.345.678") and stored one way, so the same number is found again. */
export const vnPhoneSchema = z
  .string()
  .transform((v) => v.replace(/[\s.()-]/g, "").replace(/^(\+|00)?84(?=\d{9}$)/, "0"))
  .pipe(z.string().regex(/^0(3|5|7|8|9)\d{8}$/, "Số điện thoại không hợp lệ (VD: 0912345678)"));

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ (YYYY-MM-DD)");
export const periodSchema = z.string().regex(/^\d{4}-\d{2}-01$/, "Kỳ phải là ngày 1 của tháng");

export const emailSchema = z.string().trim().toLowerCase().email("Email không hợp lệ");

/** CCCD: 12 digits. The raw number is only accepted to hash server-side — never stored. */
export const cccdSchema = z.string().trim().regex(/^\d{12}$/, "Số CCCD gồm 12 chữ số");
