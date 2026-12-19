import { describe, expect, it } from "vitest";
import { detectUsageAnomaly, ROOM_STATUS } from "./index";

const base = { utilityType: "electricity" as const, previousValue: 1000 };

describe("detectUsageAnomaly", () => {
  it("returns null for normal usage", () => {
    expect(detectUsageAnomaly({ ...base, currentValue: 1120, previousUsage: 110, occupied: true })).toBeNull();
  });

  it("flags a reading below the old one unless the meter was replaced", () => {
    expect(detectUsageAnomaly({ ...base, currentValue: 990 })?.kind).toBe("below_previous");
    expect(detectUsageAnomaly({ ...base, currentValue: 5, meterReset: true })).toBeNull();
  });

  it("flags zero usage only for occupied rooms", () => {
    expect(detectUsageAnomaly({ ...base, currentValue: 1000, occupied: true })?.kind).toBe("zero");
    expect(detectUsageAnomaly({ ...base, currentValue: 1000, occupied: false })).toBeNull();
  });

  it("flags a spike of at least 2× with a Vietnamese ratio", () => {
    const a = detectUsageAnomaly({ ...base, currentValue: 1240, previousUsage: 100 });
    expect(a?.kind).toBe("spike");
    expect(a?.message).toBe("Tăng 2,4× so với tháng trước");
  });

  it("flags a drop to 30% or less", () => {
    const a = detectUsageAnomaly({ ...base, currentValue: 1025, previousUsage: 100 });
    expect(a?.kind).toBe("drop");
    expect(a?.message).toBe("Chỉ bằng 25% tháng trước");
  });

  it("ignores ratios on tiny absolute changes (min delta per meter type)", () => {
    // water 2 → 5 m³ is 2.5× but only +3 m³: flagged at the threshold; 1 → 2.5 is not
    expect(detectUsageAnomaly({ utilityType: "water", previousValue: 100, currentValue: 105, previousUsage: 2 })?.kind).toBe("spike");
    expect(detectUsageAnomaly({ utilityType: "water", previousValue: 100, currentValue: 102, previousUsage: 1 })).toBeNull();
    expect(detectUsageAnomaly({ ...base, currentValue: 1020, previousUsage: 8 })).toBeNull();
  });

  it("needs a positive previous usage for ratio checks", () => {
    expect(detectUsageAnomaly({ ...base, currentValue: 1500, previousUsage: 0 })).toBeNull();
    expect(detectUsageAnomaly({ ...base, currentValue: 1500 })).toBeNull();
  });
});

describe("ROOM_STATUS labels", () => {
  it("uses one name per room status", () => {
    expect(Object.values(ROOM_STATUS).map((s) => s.label)).toEqual(["Trống", "Đang thuê", "Đã cọc", "Bảo trì"]);
    expect(ROOM_STATUS.vacant.tone).toBe("neutral");
    expect(ROOM_STATUS.occupied.tone).toBe("success");
    expect(ROOM_STATUS.reserved.tone).toBe("info"); // sky, distinct from the coral "Còn nợ" (V-rooms)
    expect(ROOM_STATUS.maintenance.tone).toBe("danger");
  });
});
