import { z } from "zod";
import { EXPENSE_CATEGORIES } from "@smarthost/types";
import { amountSchema, isoDateSchema, nonEmpty, optionalText, periodSchema, positiveAmountSchema, uuidSchema } from "./common";

export const utilityReadingInputSchema = z
  .object({
    roomId: uuidSchema,
    utilityType: z.enum(["electricity", "water"]),
    period: periodSchema,
    previousValue: z.number().min(0),
    currentValue: z.number().min(0),
    meterReset: z.boolean().default(false),
    photoPath: z.string().max(500).nullable().optional(),
    source: z.enum(["manual", "ocr"]).default("manual"),
    ocrConfidence: z.number().min(0).max(1).nullable().optional(),
  })
  .refine((v) => v.meterReset || v.currentValue >= v.previousValue, {
    path: ["currentValue"],
    message: "Chỉ số mới phải lớn hơn hoặc bằng chỉ số cũ",
  });
export type UtilityReadingInput = z.input<typeof utilityReadingInputSchema>;

export const utilityRateInputSchema = z.object({
  propertyId: uuidSchema.nullable().optional(),
  utilityType: z.enum(["electricity", "water"]),
  pricingModel: z.enum(["flat", "tiered"]),
  unitPriceAmount: amountSchema.nullable().optional(),
  tiers: z
    .array(z.object({ from: z.number().min(0), to: z.number().positive().nullable(), unit_price_amount: amountSchema }))
    .nullable()
    .optional(),
  effectiveFrom: isoDateSchema,
});

export const serviceInputSchema = z.object({
  name: nonEmpty("Tên dịch vụ", 80),
  code: z.string().trim().min(1).max(30).regex(/^[a-z0-9_]+$/, "Mã dùng chữ thường, số, gạch dưới"),
  unit: nonEmpty("Đơn vị", 20),
  pricingType: z.enum(["fixed", "per_person", "metered"]),
  unitPriceAmount: amountSchema,
});

/** Approve staff readings. `seenAt` = newest updated_at on the approver's screen: a value changed since then is left out. */
export const confirmReadingsSchema = z.object({
  readingIds: z.array(uuidSchema).min(1).max(500),
  seenAt: z.string().datetime({ offset: true }),
});

export const generateInvoicesSchema = z.object({
  period: periodSchema,
  propertyId: uuidSchema.optional(),
  /** only this contract (final invoice on move-out) */
  contractId: uuidSchema.optional(),
  /** false (default): a room whose meter has no reading for the period is left out and reported, not billed without it */
  includeMissingReadings: z.boolean().optional(),
});

export const issueInvoiceSchema = z.object({ invoiceId: uuidSchema, dueDate: isoDateSchema });
/** Issue many drafts at once; each due date comes from its own contract. */
export const issueInvoicesSchema = z.object({ invoiceIds: z.array(uuidSchema).min(1).max(200) });
/** Lines a person adds to a draft; rent, meters and services stay as generated. Totals are recomputed in the database. */
const extraChargesSchema = z
  .array(z.object({ description: nonEmpty("Nội dung khoản thu", 255), amount: positiveAmountSchema.refine((v) => v <= 1_000_000_000, "Số tiền quá lớn") }))
  .max(10, "Tối đa 10 khoản thu thêm");

export const draftInvoiceEditSchema = z.object({
  invoiceId: uuidSchema,
  extras: extraChargesSchema,
  discountAmount: amountSchema.default(0),
  discountReason: optionalText(255),
});
export type DraftInvoiceEditInput = z.input<typeof draftInvoiceEditSchema>;

export const moveOutExtraSchema = z.object({ contractId: uuidSchema, period: periodSchema });
/** Money that came up after the month's invoice was sent. `includeMeters`: electricity / water used until the move-out day. */
export const supplementaryInvoiceSchema = z
  .object({ contractId: uuidSchema, period: periodSchema, extras: extraChargesSchema.default([]), includeMeters: z.boolean().default(false) })
  .refine((v) => v.includeMeters || v.extras.length > 0, { path: ["extras"], message: "Thêm ít nhất một khoản thu" });
export type SupplementaryInvoiceInput = z.input<typeof supplementaryInvoiceSchema>;

export const expenseInputSchema = z.object({
  /** made by the form: a double submit records the cost once */
  id: uuidSchema,
  propertyId: uuidSchema.nullable(),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: positiveAmountSchema.refine((v) => v <= 100_000_000_000, "Số tiền quá lớn"),
  // compared with today in Vietnam
  spentOn: isoDateSchema.refine((d) => d <= new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10), "Ngày chi không được sau hôm nay"),
  note: optionalText(300),
});
export type ExpenseInput = z.input<typeof expenseInputSchema>;
export const voidExpenseSchema = z.object({ expenseId: uuidSchema, reason: nonEmpty("Lý do xóa", 500) });

export const planChangeSchema = z.object({ planCode: z.string().trim().min(1).max(50) });

export const voidInvoiceSchema = z.object({ invoiceId: uuidSchema, reason: nonEmpty("Lý do hủy", 500) });

/** Reversal = a compensating entry via reverse_payment(); the payment row is never deleted. */
export const reversePaymentSchema = z.object({ paymentId: uuidSchema, reason: nonEmpty("Lý do đảo", 500) });

export const cashPaymentSchema = z.object({
  invoiceId: uuidSchema,
  amount: positiveAmountSchema,
  /** typed by a person: a transfer recorded here is never shown as matched by the bank */
  method: z.enum(["cash", "bank_transfer"]).default("cash"),
  paidAt: z.string().datetime({ offset: true }),
  notes: optionalText(500),
  /** Client-generated UUID so a double-submit cannot record the payment twice. */
  idempotencyKey: uuidSchema,
});
export type CashPaymentInput = z.input<typeof cashPaymentSchema>;

export const bankAccountInputSchema = z.object({
  bankBin: z.string().regex(/^\d{6}$/, "BIN ngân hàng gồm 6 chữ số"),
  bankCode: nonEmpty("Mã ngân hàng", 20),
  bankName: nonEmpty("Tên ngân hàng", 120),
  accountNumber: z.string().regex(/^\d{4,19}$/, "Số tài khoản chỉ gồm chữ số"),
  accountName: nonEmpty("Tên chủ tài khoản", 120),
  isDefault: z.boolean().default(false),
});

/** SePay webhook body (xác minh với tài liệu SePay). Unknown keys are kept in `payload`. */
export const sepayWebhookSchema = z
  .object({
    id: z.union([z.number(), z.string()]),
    gateway: z.string(),
    transactionDate: z.string(),
    accountNumber: z.string(),
    code: z.string().nullable().optional(),
    content: z.string().default(""),
    transferType: z.enum(["in", "out"]),
    transferAmount: z.number().int().nonnegative(),
    accumulated: z.number().optional(),
    subAccount: z.string().nullable().optional(),
    referenceCode: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
  })
  .passthrough();
export type SepayWebhookBody = z.infer<typeof sepayWebhookSchema>;
