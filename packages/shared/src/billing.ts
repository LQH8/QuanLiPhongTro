/**
 * Invoice calculation — the ONLY place billing formulas live (web server actions, mobile previews and
 * DB function inputs all call this). Results are integer VND.
 */
import type { InvoiceItemType, ServicePricingType, UtilityTier } from "@smarthost/types";
import { addDays, daysBetween, daysInMonth, todayVN } from "./dates";
import { roundVND } from "./money";

export interface DraftInvoiceItem {
  item_type: InvoiceItemType;
  description: string;
  quantity: number;
  unit_price_amount: number;
  amount: number;
  service_id?: string | null;
  utility_reading_id?: string | null;
}

/** Tiered or flat utility cost for a consumption (units). */
export function calcUtilityCost(
  consumption: number,
  rate: { pricing_model: "flat" | "tiered"; unit_price_amount: number | null; tiers: UtilityTier[] | null },
): number {
  if (consumption <= 0) return 0;
  if (rate.pricing_model === "flat") {
    return roundVND(consumption * (rate.unit_price_amount ?? 0));
  }
  const tiers = [...(rate.tiers ?? [])].sort((a, b) => a.from - b.from);
  let total = 0;
  for (const tier of tiers) {
    if (consumption <= tier.from) break;
    const upper = tier.to === null ? consumption : Math.min(consumption, tier.to);
    total += (upper - tier.from) * tier.unit_price_amount;
  }
  return roundVND(total);
}

/** Consumption between readings; a meter reset means the new meter started at 0. */
export function calcConsumption(reading: {
  previous_value: number;
  current_value: number;
  meter_reset: boolean;
}): number {
  const raw = reading.meter_reset ? reading.current_value : reading.current_value - reading.previous_value;
  if (raw < 0) throw new RangeError("Chỉ số mới nhỏ hơn chỉ số cũ — kiểm tra lại hoặc đánh dấu thay đồng hồ");
  return Math.round(raw * 100) / 100;
}

/**
 * Prorated rent for a partial month. `occupiedFrom`/`occupiedTo` are inclusive "YYYY-MM-DD"
 * dates inside `period`. Full month → full rent.
 */
export function calcProratedRent(
  rentAmount: number,
  period: string,
  occupiedFrom: string,
  occupiedTo: string,
): number {
  return calcProratedAmount(rentAmount, period, occupiedFrom, occupiedTo);
}

/**
 * Any monthly amount (rent, fixed services) for the days actually lived in `period` — inclusive dates. A room handed
 * over mid-month is then charged once in total across the leaving and the arriving contract.
 */
export function calcProratedAmount(amount: number, period: string, occupiedFrom: string, occupiedTo: string): number {
  const total = daysInMonth(period);
  const days = daysBetween(occupiedFrom, occupiedTo) + 1;
  if (days >= total) return amount;
  if (days <= 0) return 0;
  return roundVND((amount * days) / total);
}

export interface RentSegment {
  /** prorated amount for this part of the month */
  amount: number;
  /** the monthly rent this part is charged at */
  rent: number;
  from: string;
  to: string;
  days: number;
  total: number;
}

/**
 * Rent for the days lived in `period` [from, to] when an annex schedules a new rent from `next.from` (inclusive):
 * the days before are charged at the current rent, the days from it on at the new one. Each part is prorated over the
 * month length, so a change on the 1st bills the whole month at the new rent.
 */
export function calcRentSegments(args: {
  rentAmount: number;
  period: string;
  from: string;
  to: string;
  next?: { amount: number; from: string } | null;
  /** earlier rents, oldest first; `until` = first day of the rent that replaced it (rental_contracts.prev_rents) */
  previous?: Array<{ amount: number; until: string }>;
}): RentSegment[] {
  const { rentAmount, period, from, to, next, previous = [] } = args;
  const part = (rent: number, a: string, b: string): RentSegment => {
    const { days, total } = occupiedDays(period, a, b);
    return { amount: calcProratedAmount(rent, period, a, b), rent, from: a, to: b, days, total };
  };
  const steps: Array<{ amount: number; until: string | null }> = [...previous, { amount: rentAmount, until: next?.from ?? null }];
  if (next) steps.push({ amount: next.amount, until: null });
  const out: RentSegment[] = [];
  let start = from;
  for (const s of steps) {
    const last = s.until && s.until <= to ? addDays(s.until, -1) : to;
    if (last < start) continue;
    out.push(part(s.amount, start, last));
    start = addDays(last, 1);
  }
  return out.length ? out : [part(rentAmount, from, to)];
}

/** The monthly rent in force on `today`: an accepted annex replaces rent_amount from next_rent_from on. */
export function currentRent(
  c: { rent_amount: number; next_rent_amount?: number | null; next_rent_from?: string | null },
  today: string = todayVN(),
): number {
  return Number(c.next_rent_amount != null && c.next_rent_from && c.next_rent_from <= today ? c.next_rent_amount : c.rent_amount);
}

/** Days lived in `period` (inclusive) and the month length — for "x/N ngày" labels. */
export function occupiedDays(period: string, occupiedFrom: string, occupiedTo: string): { days: number; total: number } {
  const total = daysInMonth(period);
  return { days: Math.max(0, Math.min(total, daysBetween(occupiedFrom, occupiedTo) + 1)), total };
}

export function calcServiceAmount(
  pricingType: ServicePricingType,
  unitPrice: number,
  quantity: number,
  occupants: number,
): { quantity: number; amount: number } {
  const q = pricingType === "per_person" ? occupants : quantity;
  return { quantity: q, amount: roundVND(unitPrice * q) };
}

export function summarizeInvoice(items: DraftInvoiceItem[]): {
  subtotal_amount: number;
  discount_amount: number;
  total_amount: number;
} {
  let subtotal = 0;
  let discount = 0;
  for (const item of items) {
    if (item.item_type === "discount") discount += Math.abs(item.amount);
    else subtotal += item.amount;
  }
  const total = Math.max(0, subtotal - discount);
  return { subtotal_amount: subtotal, discount_amount: discount, total_amount: total };
}

/** Remaining amount for QR / reminders: always what is still owed, never the original total. */
export function outstandingOf(invoice: { total_amount: number; paid_amount: number; status: string }): number {
  if (invoice.status === "void" || invoice.status === "draft") return 0;
  return Math.max(0, invoice.total_amount - invoice.paid_amount);
}
