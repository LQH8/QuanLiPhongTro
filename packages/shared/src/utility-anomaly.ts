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
 * Ratios need a reference usage > 0; MIN_DELTA keeps tiny meters (2 → 5 m³) from crying wolf.
 *
 * Reference ("so với …"): the meter's USUAL level when known — the median usage of up to BASELINE_MONTHS periods
 * before the one being checked, skipping a meter replacement and a vacant (0) month, needing BASELINE_MIN_SAMPLES —
 * else last period's usage (the original rule). Computed on read; nothing is stored.
 */
import type { UtilityReading, UtilityType } from "@smarthost/types";
import { calcConsumption } from "./billing";
import { addMonthsToPeriod } from "./dates";

export const USAGE_SPIKE_RATIO = 2;
export const USAGE_DROP_RATIO = 0.3;
export const USAGE_MIN_DELTA: Record<UtilityType, number> = { electricity: 30, water: 3 };
export const BASELINE_MONTHS = 6;
export const BASELINE_MIN_SAMPLES = 3;

export type UsageAnomalyKind = "below_previous" | "zero" | "spike" | "drop";

export interface UsageAnomaly {
  kind: UsageAnomalyKind;
  /** usage / reference usage, for spike & drop */
  ratio?: number;
  /** what the ratio compares against: the meter's usual level, or last period */
  basis?: "baseline" | "previous";
  /** the reference usage itself (kWh / m³) */
  reference?: number;
  /** short Vietnamese explanation shown next to the warning icon */
  message: string;
}

export interface UsageAnomalyInput {
  utilityType: UtilityType;
  previousValue: number;
  currentValue: number;
  /** last period's consumption for the same meter, when known */
  previousUsage?: number | null | undefined;
  /** the meter's usual usage (usageBaselines); preferred over previousUsage when > 0 */
  baselineUsage?: number | null | undefined;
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

  const usual = i.baselineUsage;
  const basis: "baseline" | "previous" = usual !== null && usual !== undefined && usual > 0 ? "baseline" : "previous";
  const prev = basis === "baseline" ? usual! : i.previousUsage;
  if (prev === null || prev === undefined || !(prev > 0)) return null;
  const ratio = usage / prev;
  const minDelta = USAGE_MIN_DELTA[i.utilityType];
  const against = basis === "baseline" ? "mức thường" : "tháng trước";
  if (ratio >= USAGE_SPIKE_RATIO && usage - prev >= minDelta) {
    return { kind: "spike", ratio, basis, reference: prev, message: `Tăng ${ratioText(ratio)}× so với ${against}` };
  }
  if (ratio <= USAGE_DROP_RATIO && prev - usage >= minDelta) {
    return { kind: "drop", ratio, basis, reference: prev, message: `Chỉ bằng ${Math.round(ratio * 100)}% ${against}` };
  }
  return null;
}

/** The fields of a reading the baseline needs (UtilityReading or a list item). */
export type MeterReadingLike = Pick<UtilityReading, "room_id" | "utility_type" | "period" | "previous_value" | "current_value" | "meter_reset">;

export const meterKey = (roomId: string, type: UtilityType) => `${roomId}:${type}`;

export function median(xs: readonly number[]): number {
  if (!xs.length) return Number.NaN;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function billedUsage(r: MeterReadingLike): number | null {
  try {
    return calcConsumption(r);
  } catch {
    return null; // a broken legacy row (new < old without reset) never feeds a baseline
  }
}

/** Usual usage per meter (meterKey → median) for `period`, from readings of the BASELINE_MONTHS periods before it. */
export function usageBaselines(history: readonly MeterReadingLike[], period: string): Map<string, number> {
  const from = addMonthsToPeriod(period, -BASELINE_MONTHS);
  const samples = new Map<string, number[]>();
  for (const r of history) {
    if (r.period >= period || r.period < from || r.meter_reset) continue;
    const u = billedUsage(r);
    if (u === null || !(u > 0)) continue;
    const k = meterKey(r.room_id, r.utility_type);
    (samples.get(k) ?? samples.set(k, []).get(k)!).push(u);
  }
  const out = new Map<string, number>();
  for (const [k, xs] of samples) if (xs.length >= BASELINE_MIN_SAMPLES) out.set(k, median(xs));
  return out;
}

/**
 * Every flagged reading of `period` (meterKey → anomaly). `history` = readings of the periods before it (at least
 * the previous one — it is the fallback reference); `occupiedRoomIds` makes zero use suspicious.
 */
export function periodAnomalies(i: {
  readings: readonly MeterReadingLike[];
  history: readonly MeterReadingLike[];
  period: string;
  occupiedRoomIds: ReadonlySet<string>;
}): Map<string, UsageAnomaly> {
  const usual = usageBaselines(i.history, i.period);
  const last = addMonthsToPeriod(i.period, -1);
  const lastUsage = new Map<string, number>();
  for (const r of i.history) {
    if (r.period !== last) continue;
    const u = billedUsage(r);
    if (u !== null) lastUsage.set(meterKey(r.room_id, r.utility_type), u);
  }
  const out = new Map<string, UsageAnomaly>();
  for (const r of i.readings) {
    if (r.period !== i.period) continue;
    const k = meterKey(r.room_id, r.utility_type);
    const a = detectUsageAnomaly({
      utilityType: r.utility_type,
      previousValue: r.previous_value,
      currentValue: r.current_value,
      meterReset: r.meter_reset,
      previousUsage: lastUsage.get(k),
      baselineUsage: usual.get(k),
      occupied: i.occupiedRoomIds.has(r.room_id),
    });
    if (a) out.set(k, a);
  }
  return out;
}
