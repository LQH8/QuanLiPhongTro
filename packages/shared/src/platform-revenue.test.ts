import { describe, expect, it } from "vitest";
import type { Subscription, SubscriptionPlan } from "@smarthost/types";
import { computePlatformRevenue, estimateAiCostAmount, subscriptionMonthlyAmount } from "./index";

const plan = (id: string, code: string, monthly: number, yearly: number, sort = 1): SubscriptionPlan => ({
  id, code, name: code.toUpperCase(), description: null, price_monthly_amount: monthly, price_yearly_amount: yearly,
  max_properties: null, max_rooms: null, max_employees: null, ai_monthly_quota: null, features: [], is_active: true,
  sort_order: sort, created_at: "", updated_at: "",
});
const PLANS = [plan("p-free", "free", 0, 0, 1), plan("p-pro", "pro", 299_000, 2_990_000, 2), plan("p-biz", "business", 799_000, 7_990_000, 3)];
const sub = (plan_id: string, status: Subscription["status"], yearly = false) => ({
  plan_id, status, current_period_start: "2026-12-01T00:00:00+07:00",
  current_period_end: yearly ? "2027-12-01T00:00:00+07:00" : "2027-01-01T00:00:00+07:00",
});

describe("platform revenue (Homi's subscription income, not rent)", () => {
  it("monthly vs yearly billing", () => {
    expect(subscriptionMonthlyAmount(sub("p-pro", "active"), PLANS[1]!)).toBe(299_000);
    expect(subscriptionMonthlyAmount(sub("p-pro", "active", true), PLANS[1]!)).toBe(249_167); // 2 990 000 / 12, rounded
  });

  it("MRR counts active only; trialing is free; past_due is at risk; free plan is not a paying owner", () => {
    const r = computePlatformRevenue(
      [sub("p-pro", "active"), sub("p-pro", "active", true), sub("p-biz", "active"), sub("p-free", "active"), sub("p-biz", "trialing"), sub("p-pro", "past_due"), sub("p-biz", "cancelled")],
      PLANS,
    );
    expect(r.mrrAmount).toBe(299_000 + 249_167 + 799_000);
    expect(r.arrAmount).toBe(r.mrrAmount * 12);
    expect(r.payingOwners).toBe(3);
    expect(r.trialingOwners).toBe(1);
    expect(r.pastDueOwners).toBe(1);
    expect(r.atRiskAmount).toBe(299_000);
    expect(r.byPlan.map((p) => p.code)).toEqual(["business", "pro", "free"]);
    expect(r.byPlan.find((p) => p.code === "pro")).toMatchObject({ owners: 2, mrrAmount: 548_167 });
    expect(Number.isInteger(r.mrrAmount)).toBe(true);
  });

  it("ignores subscriptions whose plan is unknown", () => {
    expect(computePlatformRevenue([sub("missing", "active")], PLANS).mrrAmount).toBe(0);
  });
});

describe("estimateAiCostAmount", () => {
  it("integer VND from token counts with the assumed unit prices", () => {
    expect(estimateAiCostAmount(1_000_000, 1_000_000)).toBe(50_000);
    expect(estimateAiCostAmount(0, 0)).toBe(0);
    expect(estimateAiCostAmount(-5, Number.NaN)).toBe(0);
    expect(estimateAiCostAmount(123_456, 7_890, { inputPerMillionAmount: 1000, outputPerMillionAmount: 1000 })).toBe(131);
  });
});
