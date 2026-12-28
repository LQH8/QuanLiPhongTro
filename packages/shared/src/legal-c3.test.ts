import { describe, expect, it } from "vitest";
import { CONSENT_PURPOSE_TEXT, electricityCapPerKwh, electricityRateAboveCap, residenceTasks } from "./legal";

describe("electricity price cap (giá bán lẻ điện sinh hoạt bậc 3 × (1 + VAT))", () => {
  it("cap is tier 3 of the retail table including VAT, as whole đồng", () => {
    expect(electricityCapPerKwh()).toBe(2618); // 2380 × 1.1
  });

  it("a flat price above the cap, or any tier above it, is flagged; at the cap it is fine", () => {
    expect(electricityRateAboveCap({ pricing_model: "flat", unit_price_amount: 3500, tiers: null })).toBe(true);
    expect(electricityRateAboveCap({ pricing_model: "flat", unit_price_amount: 2618, tiers: null })).toBe(false);
    expect(
      electricityRateAboveCap({ pricing_model: "tiered", unit_price_amount: null, tiers: [{ from: 0, to: 50, unit_price_amount: 2000 }, { from: 50, to: null, unit_price_amount: 3000 }] }),
    ).toBe(true);
    expect(electricityRateAboveCap({ pricing_model: "tiered", unit_price_amount: null, tiers: [{ from: 0, to: null, unit_price_amount: 2500 }] })).toBe(false);
  });

  it("the consent purpose is the fixed text", () => {
    expect(CONSENT_PURPOSE_TEXT).toContain("đối chiếu danh tính và lập hợp đồng thuê");
  });
});

describe("residenceTasks (Luật Cư trú Đ.27–28)", () => {
  const today = "2027-03-01";
  const contract = (tenantIds: string[], start: string) => ({ start_date: start, status: "active" as const, tenantIds });
  it("counts renters living 30+ days without a registration, and registrations expiring within 15 days", () => {
    const tenants = [
      { id: "a", residence_registered_on: null, residence_expires_on: null }, // 40 days, not registered → task
      { id: "b", residence_registered_on: null, residence_expires_on: null }, // 10 days → not yet
      { id: "c", residence_registered_on: "2026-03-10", residence_expires_on: "2027-03-10" }, // expires in 9 days
      { id: "d", residence_registered_on: "2026-03-10", residence_expires_on: "2027-06-10" }, // fine
      { id: "e", residence_registered_on: null, residence_expires_on: null }, // not on an active contract
    ];
    const r = residenceTasks({ tenants, contracts: [contract(["a", "c", "d"], "2027-01-20"), contract(["b"], "2027-02-19")], today });
    expect(r).toEqual({ unregistered: ["a"], expiring: ["c"] });
  });
});
