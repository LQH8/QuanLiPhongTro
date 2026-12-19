/**
 * Homi platform money + renter-request labels (pure, shared by web, mobile and both data sources).
 *
 * PLATFORM REVENUE is what landlords pay Homi for a plan. It is never the rent that renters pay landlords through Homi
 * (that is GMV: invoices/payments of each owner, see PlatformOverview.monthGmvAmount).
 *
 *   monthlyEquivalent(sub) = billing period ≥ 300 days ? round(plan.price_yearly_amount / 12) : plan.price_monthly_amount
 *   MRR        = Σ monthlyEquivalent over subscriptions with status = 'active'
 *   ARR        = MRR × 12
 *   at risk    = Σ monthlyEquivalent over status = 'past_due' (billed, not paid yet — not counted in MRR)
 *   trialing   = free trial → 0 revenue; cancelled / expired → 0
 *
 * There is no "subscription payments" table yet, so this is contracted recurring revenue, not cash received.
 */
import type {
  PlatformRevenue,
  Subscription,
  SubscriptionPlan,
} from "@smarthost/types";

const YEARLY_MIN_DAYS = 300;
const DAY_MS = 86_400_000;

export function isYearlyPeriod(sub: Pick<Subscription, "current_period_start" | "current_period_end">): boolean {
  const days = (new Date(sub.current_period_end).getTime() - new Date(sub.current_period_start).getTime()) / DAY_MS;
  return Number.isFinite(days) && days >= YEARLY_MIN_DAYS;
}

/** Integer VND a subscription is worth per month. */
export function subscriptionMonthlyAmount(
  sub: Pick<Subscription, "current_period_start" | "current_period_end">,
  plan: Pick<SubscriptionPlan, "price_monthly_amount" | "price_yearly_amount">,
): number {
  return isYearlyPeriod(sub) ? Math.round(plan.price_yearly_amount / 12) : plan.price_monthly_amount;
}

export function computePlatformRevenue(
  subscriptions: ReadonlyArray<Pick<Subscription, "plan_id" | "status" | "current_period_start" | "current_period_end">>,
  plans: ReadonlyArray<SubscriptionPlan>,
): PlatformRevenue {
  const planById = new Map(plans.map((p) => [p.id, p]));
  const byPlan = new Map<string, { code: string; name: string; owners: number; mrrAmount: number; sort: number }>();
  let mrr = 0;
  let atRisk = 0;
  let paying = 0;
  let trialing = 0;
  let pastDue = 0;
  for (const s of subscriptions) {
    const plan = planById.get(s.plan_id);
    if (!plan) continue;
    const amount = subscriptionMonthlyAmount(s, plan);
    if (s.status === "trialing") trialing++;
    if (s.status === "past_due") {
      pastDue++;
      atRisk += amount;
    }
    if (s.status !== "active") continue;
    if (amount > 0) paying++;
    mrr += amount;
    const row = byPlan.get(plan.code) ?? { code: plan.code, name: plan.name, owners: 0, mrrAmount: 0, sort: plan.sort_order };
    row.owners++;
    row.mrrAmount += amount;
    byPlan.set(plan.code, row);
  }
  return {
    mrrAmount: mrr,
    arrAmount: mrr * 12,
    payingOwners: paying,
    trialingOwners: trialing,
    atRiskAmount: atRisk,
    pastDueOwners: pastDue,
    byPlan: [...byPlan.values()].sort((a, b) => b.mrrAmount - a.mrrAmount || a.sort - b.sort).map(({ sort: _sort, ...r }) => r),
  };
}

/**
 * AI cost ESTIMATE in VND from token counts. The unit prices are ASSUMPTIONS for a budget view, not the provider's
 * price list — check the provider's current pricing page and adjust here (one place) before relying on the figure.
 */
export const AI_COST_ASSUMPTION = { inputPerMillionAmount: 10_000, outputPerMillionAmount: 40_000 } as const;

export function estimateAiCostAmount(
  tokensIn: number,
  tokensOut: number,
  rates: { inputPerMillionAmount: number; outputPerMillionAmount: number } = AI_COST_ASSUMPTION,
): number {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  return Math.round((safe(tokensIn) * rates.inputPerMillionAmount + safe(tokensOut) * rates.outputPerMillionAmount) / 1_000_000);
}

// Renter-request + rating labels live with the other status maps in ./status (re-exported from the package index).
