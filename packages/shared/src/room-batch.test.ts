import { describe, expect, it } from "vitest";
import {
  ASSET_PRESETS,
  assetTotalAmount,
  buildRoomBatch,
  findDuplicateCodes,
  normalizeRoomCode,
  planRoomQuota,
  ROOM_ASSET_CONDITION,
  roomCodeFromPattern,
} from "./room-batch";

describe("roomCodeFromPattern", () => {
  it("fills {tầng}{số} with a padded index", () => {
    expect(roomCodeFromPattern("{tầng}{số}", { floor: 1, index: 1, pad: 2 })).toBe("101");
    expect(roomCodeFromPattern("{tầng}{số}", { floor: 12, index: 3, pad: 2 })).toBe("1203");
  });
  it("keeps a prefix and supports the ascii tokens", () => {
    expect(roomCodeFromPattern("A{tầng}{số}", { floor: 3, index: 12, pad: 2 })).toBe("A312");
    expect(roomCodeFromPattern("P{floor}-{n}", { floor: 2, index: 5, pad: 1 })).toBe("P2-5");
  });
  it("pad 1 does not pad; pad 3 pads to three digits", () => {
    expect(roomCodeFromPattern("{tầng}{số}", { floor: 1, index: 11, pad: 1 })).toBe("111");
    expect(roomCodeFromPattern("{tầng}{số}", { floor: 1, index: 7, pad: 3 })).toBe("1007");
  });
  it("trims the result", () => {
    expect(roomCodeFromPattern("  B{số} ", { floor: 1, index: 2, pad: 2 })).toBe("B02");
  });
});

describe("buildRoomBatch", () => {
  const floors = [
    { id: "f1", level: 1, name: "Tầng 1" },
    { id: "f2", level: 2, name: "Tầng 2" },
  ];
  it("generates perFloor rooms on every floor in floor order", () => {
    const rows = buildRoomBatch({ floors, perFloor: 3, pattern: "{tầng}{số}", pad: 2 });
    expect(rows.map((r) => r.code)).toEqual(["101", "102", "103", "201", "202", "203"]);
    expect(rows[3]).toMatchObject({ floorId: "f2", floorName: "Tầng 2" });
    expect(new Set(rows.map((r) => r.key)).size).toBe(6);
  });
  it("respects a start number and sorts floors by level", () => {
    const rows = buildRoomBatch({ floors: [floors[1]!, floors[0]!], perFloor: 2, pattern: "A{tầng}{số}", pad: 2, start: 5 });
    expect(rows.map((r) => r.code)).toEqual(["A105", "A106", "A205", "A206"]);
  });
  it("returns nothing for 0 rooms or no floors", () => {
    expect(buildRoomBatch({ floors, perFloor: 0, pattern: "{tầng}{số}", pad: 2 })).toEqual([]);
    expect(buildRoomBatch({ floors: [], perFloor: 3, pattern: "{tầng}{số}", pad: 2 })).toEqual([]);
  });
});

describe("findDuplicateCodes", () => {
  it("flags codes repeated in the batch or already in the building, ignoring case and spaces", () => {
    expect(normalizeRoomCode(" a102 ")).toBe("A102");
    const dup = findDuplicateCodes(["101", "a102", " A102", "103"], ["101"]);
    expect([...dup].sort()).toEqual(["101", "A102"]);
  });
  it("ignores empty codes", () => {
    expect(findDuplicateCodes(["", " "], []).size).toBe(0);
  });
});

describe("planRoomQuota", () => {
  it("allows up to the plan limit exactly", () => {
    expect(planRoomQuota({ maxRooms: 10, currentRooms: 8, requested: 2 })).toEqual({ allowed: true, remaining: 2, over: 0 });
  });
  it("reports how many rooms are over the limit", () => {
    expect(planRoomQuota({ maxRooms: 10, currentRooms: 8, requested: 3 })).toEqual({ allowed: false, remaining: 2, over: 1 });
    expect(planRoomQuota({ maxRooms: 10, currentRooms: 12, requested: 1 })).toEqual({ allowed: false, remaining: 0, over: 3 });
  });
  it("null = unlimited", () => {
    expect(planRoomQuota({ maxRooms: null, currentRooms: 500, requested: 200 })).toEqual({ allowed: true, remaining: null, over: 0 });
  });
});

describe("assets", () => {
  it("total = Σ quantity × compensation per unit", () => {
    expect(assetTotalAmount([{ quantity: 2, compensation_amount: 500_000 }, { quantity: 1, compensation_amount: 0 }])).toBe(1_000_000);
    expect(assetTotalAmount([])).toBe(0);
  });
  it("conditions carry a label and a tone", () => {
    expect(ROOM_ASSET_CONDITION.good).toEqual({ label: "Tốt", tone: "success" });
    expect(ROOM_ASSET_CONDITION.needs_maintenance.tone).toBe("warning");
    expect(ROOM_ASSET_CONDITION.broken).toEqual({ label: "Hỏng", tone: "danger" });
  });
  it("presets have unique names and integer non-negative values", () => {
    expect(new Set(ASSET_PRESETS.map((p) => p.name)).size).toBe(ASSET_PRESETS.length);
    for (const p of ASSET_PRESETS) expect(Number.isInteger(p.compensation_amount) && p.compensation_amount >= 0).toBe(true);
  });
});
