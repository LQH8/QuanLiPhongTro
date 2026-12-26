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

// ── usual level (baseline) of the meter itself ─────────────────────────────────────────────────────────
import { median, meterKey, periodAnomalies, usageBaselines } from "./index";

const R = (room: string, period: string, prev: number, cur: number, extra: { type?: "electricity" | "water"; reset?: boolean } = {}) => ({
  room_id: room,
  utility_type: extra.type ?? ("electricity" as const),
  period,
  previous_value: prev,
  current_value: cur,
  meter_reset: extra.reset ?? false,
});

describe("median", () => {
  it("takes the middle value, or the mean of the two middle values", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
});

describe("usageBaselines", () => {
  const period = "2026-12-01";
  it("is the median of up to 6 previous periods, skipping a replaced meter, a vacant (0) month and anything outside the window", () => {
    const history = [
      R("a", "2026-11-01", 1000, 1100), // 100
      R("a", "2026-10-01", 900, 1000), // 100
      R("a", "2026-09-01", 780, 900), // 120
      R("a", "2026-08-01", 780, 780), // 0 — vacant, skipped
      R("a", "2026-07-01", 700, 40, { reset: true }), // replaced, skipped
      R("a", "2026-06-01", 610, 700), // 90
      R("a", "2026-05-01", 0, 5000), // 7 months back — outside the window
      R("a", "2026-12-01", 1100, 1400), // the period itself — never its own baseline
    ];
    expect(usageBaselines(history, period).get(meterKey("a", "electricity"))).toBe(100);
  });

  it("needs at least 3 usable periods; otherwise no baseline", () => {
    const history = [R("b", "2026-11-01", 0, 100), R("b", "2026-10-01", 0, 100)];
    expect(usageBaselines(history, period).has(meterKey("b", "electricity"))).toBe(false);
  });

  it("skips a broken legacy row (new < old without reset) instead of throwing", () => {
    const history = [R("c", "2026-11-01", 500, 400), R("c", "2026-10-01", 0, 10), R("c", "2026-09-01", 0, 10), R("c", "2026-08-01", 0, 10)];
    expect(usageBaselines(history, period).get(meterKey("c", "electricity"))).toBe(10);
  });
});

describe("detectUsageAnomaly against the usual level", () => {
  it("prefers the baseline and says so", () => {
    const a = detectUsageAnomaly({ ...base, currentValue: 1240, previousUsage: 230, baselineUsage: 100 });
    expect(a?.kind).toBe("spike");
    expect(a?.basis).toBe("baseline");
    expect(a?.reference).toBe(100);
    expect(a?.message).toBe("Tăng 2,4× so với mức thường");
    expect(detectUsageAnomaly({ ...base, currentValue: 1025, baselineUsage: 100 })?.message).toBe("Chỉ bằng 25% mức thường");
  });

  it("falls back to last month when there is no baseline", () => {
    const a = detectUsageAnomaly({ ...base, currentValue: 1240, previousUsage: 100, baselineUsage: null });
    expect(a?.basis).toBe("previous");
    expect(a?.message).toBe("Tăng 2,4× so với tháng trước");
  });
});

describe("periodAnomalies", () => {
  it("flags this period's readings using the baseline, last month as fallback, and occupancy for zero use", () => {
    const history = [
      R("a", "2026-11-01", 1000, 1100),
      R("a", "2026-10-01", 900, 1000),
      R("a", "2026-09-01", 800, 900),
      R("b", "2026-11-01", 0, 100), // only last month known
      R("w", "2026-11-01", 10, 14, { type: "water" }),
    ];
    const readings = [
      R("a", "2026-12-01", 1100, 1350), // 250 vs usual 100 → spike
      R("b", "2026-12-01", 100, 320), // 220 vs last month 100 → spike (fallback)
      R("w", "2026-12-01", 14, 14, { type: "water" }), // 0 used, occupied → zero
      R("v", "2026-12-01", 50, 50), // 0 used, vacant → nothing
    ];
    const out = periodAnomalies({ readings, history, period: "2026-12-01", occupiedRoomIds: new Set(["a", "b", "w"]) });
    expect(out.get(meterKey("a", "electricity"))?.basis).toBe("baseline");
    expect(out.get(meterKey("b", "electricity"))?.basis).toBe("previous");
    expect(out.get(meterKey("w", "water"))?.kind).toBe("zero");
    expect(out.has(meterKey("v", "electricity"))).toBe(false);
    expect(out.size).toBe(3);
  });
});
