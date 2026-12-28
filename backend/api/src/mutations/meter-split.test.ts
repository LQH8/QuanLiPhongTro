import { describe, expect, it } from "vitest";
import type { MeterHandover, UtilityReading } from "@smarthost/types";
import { baselineAfterMoveOut, meterSegmentsFor, vacantRoomMeter } from "./meter-split";

const reading = (period: string, previous: number, current: number, over: Partial<UtilityReading> = {}) =>
  ({ id: `r-${period}`, room_id: "room", utility_type: "electricity", period, previous_value: previous, current_value: current, meter_reset: false, created_at: `${period}T00:00:00Z`, ...over }) as UtilityReading;
const handover = (kind: "move_in" | "move_out", contract: string, value: number, on: string) =>
  ({ id: `${kind}-${contract}`, contract_id: contract, room_id: "room", utility_type: "electricity", kind, reading_value: value, read_on: on, created_at: `${on}T00:00:00Z` }) as MeterHandover;

const old = { id: "old", start_date: "2026-01-01", end_date: "2026-12-14" };
const next = { id: "new", start_date: "2026-12-20", end_date: "2027-12-19" };

describe("starting meter values", () => {
  it("a renter pays from their own starting value, not from last month's reading", () => {
    const [s] = meterSegmentsFor({
      contract: next, roomContracts: [next], previousReadings: [],
      readings: [reading("2026-12-01", 100, 180, { created_at: "2026-12-31T00:00:00Z" })],
      handovers: [handover("move_in", "new", 130, "2026-12-20")],
    });
    expect(s).toMatchObject({ start: 130, end: 180, ends_at_move_out: false });
  });

  it("the units used between two renters are charged to neither", () => {
    const shared = {
      roomContracts: [old, next], previousReadings: [],
      readings: [reading("2026-12-01", 100, 180, { created_at: "2026-12-31T00:00:00Z" })],
      handovers: [handover("move_out", "old", 120, "2026-12-14"), handover("move_in", "new", 130, "2026-12-20")],
    };
    expect(meterSegmentsFor({ contract: old, ...shared })[0]).toMatchObject({ start: 100, end: 120 });
    expect(meterSegmentsFor({ contract: next, ...shared })[0]).toMatchObject({ start: 130, end: 180 });
  });

  it("a starting value alone does not end anyone's bill", () => {
    expect(meterSegmentsFor({ contract: next, roomContracts: [next], previousReadings: [], readings: [], handovers: [handover("move_in", "new", 130, "2026-12-20")] })).toEqual([]);
  });

  it("the next reading starts from the higher later value, unless the meter was swapped", () => {
    const hs = [handover("move_out", "old", 150, "2026-11-20")];
    expect(baselineAfterMoveOut(reading("2026-11-01", 90, 100), hs)).toBe(150);
    expect(baselineAfterMoveOut(reading("2026-11-01", 90, 5, { meter_reset: true }), hs)).toBe(5);
  });

  it("a vacant room shows its last known value; nothing recorded = unknown", () => {
    const hs = [handover("move_in", "old", 10, "2026-01-01"), handover("move_out", "old", 150, "2026-12-14")];
    expect(vacantRoomMeter("electricity", [reading("2026-11-01", 90, 140), reading("2026-10-01", 80, 90)], hs)).toBe(150);
    expect(vacantRoomMeter("electricity", [], hs)).toBe(150);
    expect(vacantRoomMeter("water", [], hs)).toBeNull();
  });
});
