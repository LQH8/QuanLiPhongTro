import type { UtilityRate, UtilityType } from "@smarthost/types";
import type { SetupRate } from "@/components/public/setup-forms";

/** The owner-wide rate in force on `today` (rates set for one property only are not part of the form). */
export function currentOwnerRate(rates: UtilityRate[], type: UtilityType, today: string): SetupRate | null {
  const r = rates.find((x) => x.property_id === null && x.utility_type === type && x.effective_from <= today && (x.effective_to === null || x.effective_to > today));
  return r ? { pricingModel: r.pricing_model, unitPriceAmount: r.unit_price_amount, tiers: r.tiers } : null;
}
