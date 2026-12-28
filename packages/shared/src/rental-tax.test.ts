import { describe, expect, it } from "vitest";
import { rentalTaxEstimate } from "./legal";

describe("rentalTaxEstimate (NĐ 68/2026, NĐ 141/2026)", () => {
  it("owes nothing up to and including 1 tỷ a year", () => {
    expect(rentalTaxEstimate(1_000_000_000)).toEqual({ taxable: false, vat: 0, pit: 0, total: 0, remaining: 0 });
    expect(rentalTaxEstimate(400_000_000)).toMatchObject({ taxable: false, total: 0, remaining: 600_000_000 });
  });
  it("above it: VAT 5% on all revenue, PIT 5% only on the part over the threshold", () => {
    expect(rentalTaxEstimate(1_200_000_000)).toEqual({ taxable: true, vat: 60_000_000, pit: 10_000_000, total: 70_000_000, remaining: 0 });
  });
  it("gives whole đồng and treats negative revenue as zero", () => {
    expect(Number.isInteger(rentalTaxEstimate(1_000_000_333).total)).toBe(true);
    expect(rentalTaxEstimate(-5).total).toBe(0);
  });
});
