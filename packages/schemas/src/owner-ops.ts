/**
 * Owner operations: manual SePay matching, contract renewal, employee lock, first-run setup, report export.
 * The server re-validates with these schemas; the DB functions re-check permissions and state.
 */
import { z } from "zod";
import { amountSchema, isoDateSchema, nonEmpty, optionalText, periodSchema, uuidSchema } from "./common";

// ── manual matching ────────────────────────────────────────────────────────
export const matchWebhookEventSchema = z.object({
  eventId: uuidSchema,
  invoiceId: uuidSchema,
  note: optionalText(300),
});
export type MatchWebhookEventInput = z.input<typeof matchWebhookEventSchema>;

export const dismissWebhookEventSchema = z.object({
  eventId: uuidSchema,
  reason: z.string().trim().min(3, "Nhập lý do (ít nhất 3 ký tự)").max(300, "Lý do tối đa 300 ký tự"),
});

// ── contract renewal ───────────────────────────────────────────────────────
export const renewContractSchema = z.object({
  contractId: uuidSchema,
  newEndDate: isoDateSchema,
  /** null / omitted = keep the current amount */
  rentAmount: amountSchema.nullable().optional(),
  depositAmount: amountSchema.nullable().optional(),
  note: optionalText(300),
});
export type RenewContractInput = z.input<typeof renewContractSchema>;

// ── employee lock ──────────────────────────────────────────────────────────
export const employeeLockSchema = z
  .object({
    employeeId: uuidSchema,
    locked: z.boolean(),
    reason: z.string().trim().max(300, "Lý do tối đa 300 ký tự").optional(),
  })
  .refine((v) => !v.locked || (v.reason?.length ?? 0) >= 3, { path: ["reason"], message: "Nhập lý do khóa (ít nhất 3 ký tự)" });

// ── first-run setup: utility rates ─────────────────────────────────────────
export const utilityTierSchema = z.object({
  from: z.number().int("Bậc là số nguyên").min(0),
  to: z.number().int("Bậc là số nguyên").positive().nullable(),
  unit_price_amount: amountSchema,
});
export type UtilityTierInput = z.infer<typeof utilityTierSchema>;

/** Same rule as the DB (private.valid_utility_tiers): contiguous from 0, only the last tier open-ended. */
export function tiersProblem(tiers: ReadonlyArray<{ from: number; to: number | null }>): string | null {
  if (tiers.length < 1) return "Cần ít nhất một bậc";
  if (tiers.length > 10) return "Tối đa 10 bậc";
  let prev = 0;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i]!;
    if (t.from !== prev) return `Bậc ${i + 1} phải bắt đầu từ ${prev}`;
    const last = i === tiers.length - 1;
    if (last && t.to !== null) return "Bậc cuối không có giới hạn trên";
    if (!last) {
      if (t.to === null || t.to <= t.from) return `Bậc ${i + 1}: “đến” phải lớn hơn “từ”`;
      prev = t.to;
    }
  }
  return null;
}

const rateBodySchema = z
  .object({
    pricingModel: z.enum(["flat", "tiered"]),
    unitPriceAmount: amountSchema.nullable().optional(),
    tiers: z.array(utilityTierSchema).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.pricingModel === "flat" && (v.unitPriceAmount === null || v.unitPriceAmount === undefined)) {
      ctx.addIssue({ code: "custom", path: ["unitPriceAmount"], message: "Nhập đơn giá" });
    }
    if (v.pricingModel === "tiered") {
      const problem = tiersProblem(v.tiers ?? []);
      if (problem) ctx.addIssue({ code: "custom", path: ["tiers"], message: problem });
    }
  });

export const setupRatesSchema = z.object({
  /** null = áp dụng cho mọi khu trọ */
  propertyId: uuidSchema.nullable().optional(),
  /** first day of the month the rates apply from (invoices of that period use them) */
  effectiveFrom: periodSchema,
  electricity: rateBodySchema,
  water: rateBodySchema,
});
export type SetupRatesInput = z.input<typeof setupRatesSchema>;

// ── first-run setup: services ──────────────────────────────────────────────
export const setupServiceItemSchema = z.object({
  code: z.string().trim().min(1).max(30).regex(/^[a-z0-9_]+$/, "Mã dùng chữ thường, số, gạch dưới"),
  name: nonEmpty("Tên dịch vụ", 80),
  unit: nonEmpty("Đơn vị", 20),
  pricingType: z.enum(["fixed", "per_person"]),
  unitPriceAmount: amountSchema,
  enabled: z.boolean(),
});

export const setupServicesSchema = z.object({
  services: z
    .array(setupServiceItemSchema)
    .min(1, "Chọn ít nhất một dịch vụ")
    .max(20, "Tối đa 20 dịch vụ")
    .refine((xs) => new Set(xs.map((x) => x.code)).size === xs.length, "Mã dịch vụ bị trùng"),
  applyToAllRooms: z.boolean().default(true),
});
export type SetupServicesInput = z.input<typeof setupServicesSchema>;

// ── reports export ─────────────────────────────────────────────────────────
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Tháng không hợp lệ (YYYY-MM)");
export const reportExportSchema = z
  .object({
    from: monthSchema,
    to: monthSchema,
    propertyId: uuidSchema.optional(),
  })
  .refine((v) => v.from <= v.to, { path: ["to"], message: "“Đến tháng” phải sau “Từ tháng”" })
  .refine(
    (v) => {
      const [fy, fm] = v.from.split("-").map(Number) as [number, number];
      const [ty, tm] = v.to.split("-").map(Number) as [number, number];
      return (ty - fy) * 12 + (tm - fm) < 24;
    },
    { path: ["to"], message: "Xuất tối đa 24 tháng mỗi lần" },
  );
export type ReportExportInput = z.input<typeof reportExportSchema>;
