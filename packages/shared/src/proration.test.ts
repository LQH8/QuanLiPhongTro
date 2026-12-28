import { describe, expect, it } from "vitest";
import { calcProratedAmount, calcRentSegments, currentRent, occupiedDays } from "./billing";

describe("calcProratedAmount / occupiedDays (mid-month changeover)", () => {
  it("charges a full month in full and nothing outside the month", () => {
    expect(calcProratedAmount(100_000, "2026-12-01", "2026-12-01", "2026-12-31")).toBe(100_000);
    expect(calcProratedAmount(100_000, "2026-12-01", "2026-12-05", "2026-12-04")).toBe(0);
  });

  it("splits one month between the leaving and the arriving contract without charging it twice", () => {
    const leaving = calcProratedAmount(100_000, "2026-12-01", "2026-12-01", "2026-12-15");
    const arriving = calcProratedAmount(100_000, "2026-12-01", "2026-12-16", "2026-12-31");
    expect(leaving).toBeLessThan(arriving);
    expect(Math.abs(leaving + arriving - 100_000)).toBeLessThanOrEqual(1_000);
  });

  it("labels the days lived, clamped to the month", () => {
    expect(occupiedDays("2026-12-01", "2026-12-01", "2026-12-15")).toEqual({ days: 15, total: 31 });
    expect(occupiedDays("2027-02-01", "2027-02-01", "2027-03-10")).toEqual({ days: 28, total: 28 });
    expect(occupiedDays("2026-12-01", "2026-12-10", "2026-12-09")).toEqual({ days: 0, total: 31 });
  });
});

describe("calcRentSegments (giá thuê mới theo phụ lục, từ ngày rent_from)", () => {
  it("no scheduled change → one segment at the current rent", () => {
    expect(calcRentSegments({ rentAmount: 3_000_000, period: "2027-01-01", from: "2027-01-01", to: "2027-01-31" })).toEqual([
      { amount: 3_000_000, rent: 3_000_000, from: "2027-01-01", to: "2027-01-31", days: 31, total: 31 },
    ]);
  });

  it("change from the 1st of the month → the whole month at the new rent", () => {
    const s = calcRentSegments({ rentAmount: 3_000_000, period: "2027-01-01", from: "2027-01-01", to: "2027-01-31", next: { amount: 3_300_000, from: "2027-01-01" } });
    expect(s).toEqual([{ amount: 3_300_000, rent: 3_300_000, from: "2027-01-01", to: "2027-01-31", days: 31, total: 31 }]);
  });

  it("change mid-month → old rent for the days before, new rent from the day itself", () => {
    const s = calcRentSegments({ rentAmount: 3_100_000, period: "2027-01-01", from: "2027-01-01", to: "2027-01-31", next: { amount: 3_410_000, from: "2027-01-11" } });
    expect(s.map((x) => [x.rent, x.from, x.to, x.days, x.amount])).toEqual([
      [3_100_000, "2027-01-01", "2027-01-10", 10, 1_000_000],
      [3_410_000, "2027-01-11", "2027-01-31", 21, 2_310_000],
    ]);
  });

  it("change later than the billed days → current rent only; change already past → new rent only", () => {
    expect(calcRentSegments({ rentAmount: 3_000_000, period: "2027-01-01", from: "2027-01-01", to: "2027-01-31", next: { amount: 1, from: "2027-02-01" } })).toHaveLength(1);
    const past = calcRentSegments({ rentAmount: 3_000_000, period: "2027-03-01", from: "2027-03-01", to: "2027-03-31", next: { amount: 3_500_000, from: "2027-01-01" } });
    expect(past.map((x) => x.amount)).toEqual([3_500_000]);
  });

  it("two changes → each day is billed at the rent in force that day, also for an earlier month", () => {
    const c = {
      rentAmount: 3_300_000,
      previous: [{ amount: 3_000_000, until: "2027-01-11" }],
      next: { amount: 3_600_000, from: "2027-01-21" },
    };
    const jan = calcRentSegments({ ...c, period: "2027-01-01", from: "2027-01-01", to: "2027-01-31" });
    expect(jan.map((x) => [x.rent, x.from, x.to, x.days])).toEqual([
      [3_000_000, "2027-01-01", "2027-01-10", 10],
      [3_300_000, "2027-01-11", "2027-01-20", 10],
      [3_600_000, "2027-01-21", "2027-01-31", 11],
    ]);
    const dec = calcRentSegments({ ...c, period: "2026-12-01", from: "2026-12-01", to: "2026-12-31" });
    expect(dec.map((x) => x.amount)).toEqual([3_000_000]);
  });
});

describe("currentRent", () => {
  const c = { rent_amount: 3_000_000, next_rent_amount: 3_300_000, next_rent_from: "2027-01-11" };
  it("switches on the agreed day itself", () => {
    expect(currentRent(c, "2027-01-10")).toBe(3_000_000);
    expect(currentRent(c, "2027-01-11")).toBe(3_300_000);
    expect(currentRent({ rent_amount: 2_500_000 }, "2027-01-11")).toBe(2_500_000);
  });
});
