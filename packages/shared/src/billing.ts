/**
 * Invoice calculation — the ONLY place billing formulas live (web server actions, mobile previews and
 * DB function inputs all call this). Results are integer VND.
 */
import type { InvoiceItemType, ServicePricingType, UtilityTier } from "@smarthost/types";
import { daysBetween, daysInMonth } from "./dates";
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
  const total = daysInMonth(period);
  const days = daysBetween(occupiedFrom, occupiedTo) + 1;
  if (days >= total) return rentAmount;
  if (days <= 0) return 0;
  return roundVND((rentAmount * days) / total);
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
