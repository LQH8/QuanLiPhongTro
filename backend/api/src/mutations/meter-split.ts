import type { MeterHandover, RentalContract, UtilityReading, UtilityType } from "@smarthost/types";

/** The part of a room's meter one contract pays for in one billing month. */
export interface MeterSegment {
  utility_type: UtilityType;
  start: number;
  end: number;
  meter_reset: boolean;
  /** the month-end reading this segment ends on (locked by reading_guard once billed); null = ends on a move-out value */
  reading_id: string | null;
  /** true when the segment ends on the value read on this contract's move-out day */
  ends_at_move_out: boolean;
}

type ContractSpan = Pick<RentalContract, "id" | "start_date" | "end_date">;

const TYPES: UtilityType[] = ["electricity", "water"];

/**
 * Splits a room's single monthly reading between the contracts billed for that month, so a mid-month changeover never
 * bills the same kWh / m³ twice:
 *   - a contract with a move-out value (meter_handovers) ends there;
 *   - a contract with its own starting value (signed move-in report, or a room change) begins there; otherwise one that
 *     starts after another contract's move-out begins at that value;
 *   - the month-end reading's end value goes to ONE contract only — the latest-starting one without a move-out value.
 *     A leaving contract without a move-out value therefore gets no utility line (the dialog asks for the value).
 * Baseline when the month has no reading yet (final invoice made on the move-out day): last month's end value.
 */
export function meterSegmentsFor(args: {
  contract: ContractSpan;
  /** every contract of this room billed for the period, including `contract` */
  roomContracts: ContractSpan[];
  /** this room's readings for the period */
  readings: UtilityReading[];
  /** this room's readings for the month before */
  previousReadings: UtilityReading[];
  /** this room's move-out and move-in values read during the period */
  handovers: MeterHandover[];
}): MeterSegment[] {
  const { contract, roomContracts, readings, previousReadings, handovers } = args;
  const segments: MeterSegment[] = [];
  for (const type of TYPES) {
    const reading = readings.find((r) => r.utility_type === type);
    const prev = previousReadings.find((r) => r.utility_type === type);
    const ofType = handovers.filter((h) => h.utility_type === type);
    const outs = ofType.filter((h) => h.kind !== "move_in");
    const own = outs.find((h) => h.contract_id === contract.id);
    const ownStart = ofType.find((h) => h.kind === "move_in" && h.contract_id === contract.id);
    const inbound = ownStart ?? outs
      .filter((h) => h.contract_id !== contract.id && h.read_on <= contract.start_date)
      .sort((a, b) => b.read_on.localeCompare(a.read_on))[0];

    let end: number | null = null;
    let readingId: string | null = null;
    if (own) {
      end = Number(own.reading_value);
    } else if (reading) {
      const holder = roomContracts
        .filter((ct) => !outs.some((h) => h.contract_id === ct.id))
        .sort((a, b) => b.start_date.localeCompare(a.start_date) || b.id.localeCompare(a.id))[0];
      if (holder?.id === contract.id) {
        end = Number(reading.current_value);
        readingId = reading.id;
      }
    }
    if (end === null) continue;

    const start = inbound
      ? Number(inbound.reading_value)
      : reading
        ? Number(reading.previous_value)
        : prev
          ? Number(prev.current_value)
          : null;
    if (start === null) continue;

    // the month's reading was taken (and billed) before this renter's starting value: this contract has used nothing
    // up to it. A reading taken AFTER it that is lower stays an error (typo) — calcConsumption reports it.
    if (inbound && reading && !own && end < start && reading.created_at <= inbound.created_at) {
      end = start;
      readingId = null;
    }

    segments.push({
      utility_type: type,
      start,
      end,
      // a meter swap is only known for the whole-month reading
      meter_reset: !own && !inbound && Boolean(reading?.meter_reset),
      reading_id: readingId,
      ends_at_move_out: Boolean(own),
    });
  }
  return segments;
}

/** The whole month's readings as segments (one contract per room, the common case and the unit-test shape). */
export function segmentsFromReadings(readings: UtilityReading[]): MeterSegment[] {
  return readings.map((r) => ({
    utility_type: r.utility_type,
    start: Number(r.previous_value),
    end: Number(r.current_value),
    meter_reset: r.meter_reset,
    reading_id: r.id,
    ends_at_move_out: false,
  }));
}

/**
 * Where the next month's reading starts: the last reading, or the move-out / move-in value read after it when that is
 * higher (those units were charged to the renter who left, or used while the room was empty). After a meter swap the old meter's move-out value means nothing.
 */
export function baselineAfterMoveOut(
  last: Pick<UtilityReading, "room_id" | "utility_type" | "period" | "current_value" | "meter_reset">,
  handovers: MeterHandover[],
): number {
  if (last.meter_reset) return Number(last.current_value);
  const later = handovers.filter((h) => h.room_id === last.room_id && h.utility_type === last.utility_type && h.read_on >= last.period);
  return Math.max(Number(last.current_value), ...later.map((h) => Number(h.reading_value)));
}

/**
 * The value a renter moving into this room should find on the meter: the last reading, or the move-out value after it.
 * Same rule as private.check_move_in_meters (a lower value is refused there).
 */
export function vacantRoomMeter(type: UtilityType, readings: UtilityReading[], handovers: MeterHandover[]): number | null {
  const last = readings.filter((r) => r.utility_type === type).sort((a, b) => b.period.localeCompare(a.period))[0];
  const outs = handovers.filter((h) => h.utility_type === type && h.kind !== "move_in").sort((a, b) => b.read_on.localeCompare(a.read_on));
  if (last) return baselineAfterMoveOut(last, outs);
  return outs[0] ? Number(outs[0].reading_value) : null;
}
