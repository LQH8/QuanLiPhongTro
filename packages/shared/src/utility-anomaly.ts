/**
 * Meter-reading sanity check (điện / nước). Pure, shared by web and mobile: it only flags a reading for a
 * second look, it never blocks saving (a burst pipe or a new air-conditioner is real).
 *
 * Rules, in order:
 *  1. new < old (and not a meter replacement)      → "below_previous" (typo or meter reset)
 *     Usage is what will be BILLED (calcConsumption): after a meter replacement that is the new meter's value.
 *  2. zero usage on an occupied room                → "zero"
 *  3. usage ≥ SPIKE_RATIO × last period's usage     → "spike"  (and at least MIN_DELTA more)
 *  4. usage ≤ DROP_RATIO × last period's usage      → "drop"   (and at least MIN_DELTA less)
 * Ratios need last period's usage > 0; MIN_DELTA keeps tiny meters (2 → 5 m³) from crying wolf.
 */
import type { UtilityType } from "@smarthost/types";
import { calcConsumption } from "./billing";

export const USAGE_SPIKE_RATIO = 2;
export const USAGE_DROP_RATIO = 0.3;
export const USAGE_MIN_DELTA: Record<UtilityType, number> = { electricity: 30, water: 3 };

export type UsageAnomalyKind = "below_previous" | "zero" | "spike" | "drop";

export interface UsageAnomaly {
  kind: UsageAnomalyKind;
  /** usage / last period's usage, for spike & drop */
  ratio?: number;
  /** short Vietnamese explanation shown next to the warning icon */
  message: string;
}

export interface UsageAnomalyInput {
  utilityType: UtilityType;
  previousValue: number;
  currentValue: number;
  /** last period's consumption for the same meter, when known */
  previousUsage?: number | null | undefined;
  /** room currently has tenants (zero usage is then suspicious) */
  occupied?: boolean;
  /** meter replaced this period: new < old is expected */
  meterReset?: boolean;
}

const ratioText = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

export function detectUsageAnomaly(i: UsageAnomalyInput): UsageAnomaly | null {
  if (!Number.isFinite(i.currentValue) || !Number.isFinite(i.previousValue)) return null;
  if (!i.meterReset && i.currentValue < i.previousValue) {
    return { kind: "below_previous", message: "Thấp hơn chỉ số cũ — kiểm tra lại số" };
  }
  // judge exactly the usage that will be billed (calcConsumption): a replaced meter starts at 0
  const usage = calcConsumption({ previous_value: i.previousValue, current_value: i.currentValue, meter_reset: !!i.meterReset });
  if (usage === 0) return i.occupied ? { kind: "zero", message: "Không dùng — phòng đang có người ở" } : null;

  const prev = i.previousUsage;
  if (prev === null || prev === undefined || !(prev > 0)) return null;
  const ratio = usage / prev;
  const minDelta = USAGE_MIN_DELTA[i.utilityType];
  if (ratio >= USAGE_SPIKE_RATIO && usage - prev >= minDelta) {
    return { kind: "spike", ratio, message: `Tăng ${ratioText(ratio)}× so với tháng trước` };
  }
  if (ratio <= USAGE_DROP_RATIO && prev - usage >= minDelta) {
    return { kind: "drop", ratio, message: `Chỉ bằng ${Math.round(ratio * 100)}% tháng trước` };
  }
  return null;
}
