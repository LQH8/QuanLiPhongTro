/**
 * Legal rules the product enforces or prints, in ONE place (Vietnamese law as researched on 2026-12-25 — see
 * docs/LEGAL_COMPLIANCE.md). Luật Nhà ở 56/2026/QH16 replaces Luật Nhà ở 2023 on 2027-07-01 and leaves the unilateral
 * termination cases to a government decree: re-check every value here before that date (`validUntil`).
 * Research support, not legal advice.
 */
import type { UtilityTier } from "@smarthost/types";
import { daysBetween } from "./dates";

export const LEGAL_RULES = {
  housingLaw: "Luật Nhà ở số 27/2023/QH15",
  civilCode: "Bộ luật Dân sự số 91/2015/QH13",
  residenceLaw: "Luật Cư trú số 68/2020/QH14",
  fireLaw: "Luật Phòng cháy, chữa cháy và cứu nạn, cứu hộ số 55/2024/QH15",
  dataLaw: "Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15",
  eTransactionLaw: "Luật Giao dịch điện tử số 20/2023/QH15",
  /** last day these rules were checked to hold */
  validUntil: "2027-06-30",
  /** Luật Nhà ở 2023 Đ.172 k4 — at least 30 days unless the parties agree otherwise */
  noticeDaysDefault: 30,
  /** Luật Nhà ở 2023 Đ.172 k2 — rent unpaid for 3 months or more */
  rentArrearsMonths: 3,
  depositRefundDaysDefault: 30,
  /** Luật Cư trú Đ.27 — staying 30 days or more needs a temporary residence registration */
  residenceAfterDays: 30,
  /** Luật Cư trú Đ.28 — extend within 15 days before it expires */
  residenceReminderDays: 15,
  /** NĐ 68/2026 as amended by NĐ 141/2026: annual rental revenue at or below this is not taxed (from 2026-01-01) */
  taxFreeAnnualRevenue: 1_000_000_000,
  rentalVatRate: 0.05,
  rentalPitRate: 0.05,
} as const;

export const LEGAL_DISCLAIMER =
  "Mẫu do Homi soạn theo pháp luật Việt Nam có hiệu lực đến ngày 25/12/2026; không thay thế tư vấn pháp lý. " +
  "Từ ngày 01/7/2027 áp dụng Luật Nhà ở số 56/2026/QH16 — hai bên nên rà soát lại các điều khoản.";

/** Luật Nhà ở 2023 Đ.172 k2: the only grounds on which the landlord may end the contract early on their own. */
export const OWNER_TERMINATION_GROUNDS = [
  { code: "rent_arrears", label: "Bên thuê không trả tiền thuê từ 03 tháng trở lên mà không có lý do chính đáng" },
  { code: "wrong_use", label: "Bên thuê sử dụng phòng không đúng mục đích đã thỏa thuận" },
  { code: "alteration", label: "Bên thuê tự ý đục phá, cơi nới, cải tạo phòng đang thuê" },
  { code: "sublet", label: "Bên thuê cho thuê lại, cho mượn phòng khi chưa được bên cho thuê đồng ý" },
  { code: "disorder", label: "Bên thuê làm mất trật tự, vệ sinh môi trường, đã bị lập biên bản đến lần thứ ba mà không khắc phục" },
] as const;
/** Luật Nhà ở 2023 Đ.172 k3: grounds on which the renter may end the contract unilaterally (notice per k4 still applies). */
export const TENANT_TERMINATION_GROUNDS = [
  { code: "no_repair", label: "Bên cho thuê không sửa chữa khi phòng hư hỏng nặng" },
  { code: "rent_increase", label: "Bên cho thuê tăng giá thuê bất hợp lý hoặc không thông báo trước theo thỏa thuận" },
  { code: "third_party", label: "Quyền sử dụng phòng bị hạn chế do lợi ích của bên thứ ba" },
] as const;
export type OwnerTerminationGround = (typeof OWNER_TERMINATION_GROUNDS)[number]["code"];
export type TenantTerminationGround = (typeof TENANT_TERMINATION_GROUNDS)[number]["code"];

/** Termination types offered when ending a contract (Luật Nhà ở 2023 Đ.171–172). */
export const TERMINATION_TYPE_LABEL = {
  expired: "Hết hạn hợp đồng",
  mutual: "Hai bên thỏa thuận chấm dứt",
  tenant_unilateral: "Bên thuê đơn phương chấm dứt",
  owner_unilateral: "Bên cho thuê đơn phương chấm dứt",
} as const;

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const SCALES = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const out: string[] = [];
  if (full || h > 0) out.push(`${DIGITS[h]} trăm`);
  if (t === 0) {
    if (u > 0) out.push(full || h > 0 ? `linh ${DIGITS[u]}` : DIGITS[u]!);
  } else if (t === 1) {
    out.push(u === 0 ? "mười" : u === 5 ? "mười lăm" : `mười ${DIGITS[u]}`);
  } else {
    const tail = u === 0 ? "" : u === 1 ? " mốt" : u === 4 ? " tư" : u === 5 ? " lăm" : ` ${DIGITS[u]}`;
    out.push(`${DIGITS[t]} mươi${tail}`);
  }
  return out.join(" ");
}

/** 3200000 → "Ba triệu hai trăm nghìn đồng" (the "bằng chữ" line every Vietnamese contract carries). */
export function vndInWords(amount: number): string {
  let n = Math.max(0, Math.round(amount));
  if (n === 0) return "Không đồng";
  const groups: number[] = [];
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]!;
    if (g === 0) continue;
    const words = readTriple(g, i < groups.length - 1);
    parts.push(SCALES[i] ? `${words} ${SCALES[i]}` : words);
  }
  const text = `${parts.join(" ")} đồng`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Giá bán lẻ điện sinh hoạt (đ/kWh, chưa VAT) — Quyết định 1279/QĐ-BCT (09/5/2025). CẦN ĐỐI CHIẾU khi EVN điều chỉnh
 * giá. A landlord re-selling electricity to renters may not charge above tier 3 including VAT (NĐ 133/2026 Đ.13 k7,
 * as researched — see docs/LEGAL_COMPLIANCE.md); Homi warns and asks for an acknowledgement, it does not block.
 */
export const ELECTRICITY_RETAIL = {
  source: "Quyết định 1279/QĐ-BCT ngày 09/5/2025",
  tiers: [1984, 2050, 2380, 2998, 3350, 3460],
  vatRate: 0.1,
} as const;

/** Highest price per kWh a landlord should charge: tier 3 × (1 + VAT), rounded to whole đồng. */
export function electricityCapPerKwh(): number {
  return Math.round(ELECTRICITY_RETAIL.tiers[2] * (1 + ELECTRICITY_RETAIL.vatRate));
}

/** True when a flat price, or any tier of a tiered price, is above the cap. */
export function electricityRateAboveCap(rate: {
  pricing_model: "flat" | "tiered";
  unit_price_amount: number | null;
  tiers: ReadonlyArray<UtilityTier> | null;
}): boolean {
  const cap = electricityCapPerKwh();
  if (rate.pricing_model === "flat") return Number(rate.unit_price_amount ?? 0) > cap;
  return (rate.tiers ?? []).some((t) => Number(t.unit_price_amount) > cap);
}

/** Fixed purpose of the CCCD consent (consent_records.purpose = 'identity_contract', version v1). */
export const CONSENT_PURPOSE_TEXT =
  "Cho phép chủ nhà lưu mã đối chiếu và 4 số cuối CCCD để đối chiếu danh tính và lập hợp đồng thuê. Có thể rút lại bất cứ lúc nào trong cổng người thuê; khi rút, Homi xóa các thông tin này.";

/**
 * Dashboard reminders for temporary residence: renters on an active contract for `residenceAfterDays`+ days without a
 * registration date, and registrations expiring within `residenceReminderDays`.
 */
export function residenceTasks(args: {
  tenants: ReadonlyArray<{ id: string; residence_registered_on: string | null; residence_expires_on: string | null }>;
  contracts: ReadonlyArray<{ start_date: string; status: string; tenantIds: readonly string[] }>;
  today: string;
}): { unregistered: string[]; expiring: string[] } {
  const startOf = new Map<string, string>();
  for (const c of args.contracts) {
    if (c.status !== "active") continue;
    for (const id of c.tenantIds) {
      const prev = startOf.get(id);
      if (!prev || c.start_date < prev) startOf.set(id, c.start_date);
    }
  }
  const unregistered: string[] = [];
  const expiring: string[] = [];
  for (const t of args.tenants) {
    const start = startOf.get(t.id);
    if (!start) continue;
    if (!t.residence_registered_on) {
      if (daysBetween(start, args.today) >= LEGAL_RULES.residenceAfterDays) unregistered.push(t.id);
    } else if (t.residence_expires_on && daysBetween(args.today, t.residence_expires_on) <= LEGAL_RULES.residenceReminderDays) {
      expiring.push(t.id);
    }
  }
  return { unregistered, expiring };
}

/**
 * PCCC checklist per khu trọ (Luật PCCC&CNCH 55/2024; QCVN 06:2022/BXD + Sửa đổi 1:2023 for nhà ở kết hợp cho thuê).
 * A self-check aid for the landlord, not a certificate: the fire police inspection stays the authority.
 */
export const FIRE_SAFETY_ITEMS = [
  { key: "extinguisher", label: "Bình chữa cháy còn hạn, đặt ở lối đi chung mỗi tầng" },
  { key: "escape_route", label: "Lối thoát nạn thông thoáng, không khóa trong giờ ở" },
  { key: "alarm", label: "Đầu báo cháy / chuông báo cháy hoạt động" },
  { key: "emergency_light", label: "Đèn chiếu sáng sự cố và biển chỉ dẫn thoát nạn" },
  { key: "secondary_exit", label: "Lối thoát thứ hai: thang, dây hoặc ô thoát hiểm trên mái / ban công" },
  { key: "electric_check", label: "Hệ thống điện được kiểm tra, không câu móc, có aptomat từng phòng" },
] as const;
export type FireSafetyItemKey = (typeof FIRE_SAFETY_ITEMS)[number]["key"];
export const FIRE_SAFETY_KEYS = FIRE_SAFETY_ITEMS.map((i) => i.key) as unknown as readonly [FireSafetyItemKey, ...FireSafetyItemKey[]];
/** a self-check older than this is shown as "cần kiểm tra lại" */
export const FIRE_SAFETY_RECHECK_DAYS = 365;

export function fireSafetyProgress(checklist: Partial<Record<string, boolean | string>> | null | undefined, today: string) {
  const c = checklist ?? {};
  const done = FIRE_SAFETY_ITEMS.filter((i) => c[i.key] === true).length;
  const checkedOn = typeof c.checkedOn === "string" ? c.checkedOn : null;
  return { done, total: FIRE_SAFETY_ITEMS.length, checkedOn, stale: !checkedOn || daysBetween(checkedOn, today) > FIRE_SAFETY_RECHECK_DAYS };
}

/**
 * Reference estimate for an individual landlord (NĐ 68/2026 as amended by NĐ 141/2026, from 2026-01-01): nothing up to
 * 1 tỷ a year; above it VAT 5% on ALL revenue + PIT 5% on the part over the threshold. Display only, never booked.
 */
export function rentalTaxEstimate(annualRevenue: number) {
  const revenue = Math.max(0, annualRevenue);
  const limit = LEGAL_RULES.taxFreeAnnualRevenue;
  if (revenue <= limit) return { taxable: false, vat: 0, pit: 0, total: 0, remaining: limit - revenue };
  const vat = Math.round(revenue * LEGAL_RULES.rentalVatRate);
  const pit = Math.round((revenue - limit) * LEGAL_RULES.rentalPitRate);
  return { taxable: true, vat, pit, total: vat + pit, remaining: 0 };
}
