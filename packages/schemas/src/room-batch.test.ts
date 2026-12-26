import { describe, expect, it } from "vitest";
import { roomAssetInputSchema, roomBatchInputSchema, roomCreateSchema } from "./property";

const B = "11111111-1111-4111-8111-111111111111";
const F = "22222222-2222-4222-8222-222222222222";
const S = "33333333-3333-4333-8333-333333333333";
const room = (code: string) => ({ code, floorId: F, baseRentAmount: 3_000_000, depositAmount: 3_000_000, maxOccupants: 2 });

describe("roomBatchInputSchema", () => {
  it("parses a valid batch and fills defaults", () => {
    const r = roomBatchInputSchema.safeParse({ buildingId: B, rooms: [room("101"), room("102")] });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.services).toEqual([]);
      expect(r.data.rooms[0]!.assets).toEqual([]);
    }
  });
  it("rejects duplicate codes inside the batch (case/space-insensitive) at rooms.<i>.code", () => {
    const r = roomBatchInputSchema.safeParse({ buildingId: B, rooms: [room("A101"), room("a101 ")] });
    expect(r.success).toBe(false);
    if (!r.success) {
      const issue = r.error.issues.find((i) => i.path.join(".") === "rooms.1.code");
      expect(issue?.message).toBe("Mã phòng bị trùng trong danh sách");
    }
  });
  it("accepts 1–200 rooms only", () => {
    expect(roomBatchInputSchema.safeParse({ buildingId: B, rooms: [] }).success).toBe(false);
    const many = Array.from({ length: 201 }, (_, i) => room(`P${i}`));
    expect(roomBatchInputSchema.safeParse({ buildingId: B, rooms: many }).success).toBe(false);
  });
  it("rejects a service listed twice", () => {
    const r = roomBatchInputSchema.safeParse({
      buildingId: B,
      rooms: [room("101")],
      services: [{ serviceId: S, unitPriceAmount: null }, { serviceId: S, unitPriceAmount: 10_000 }],
    });
    expect(r.success).toBe(false);
  });
});

describe("roomAssetInputSchema", () => {
  const ok = { name: "Máy lạnh", category: "cooling", quantity: 1, condition: "good", compensationAmount: 6_000_000 };
  it("accepts a valid asset; note defaults to null", () => {
    const r = roomAssetInputSchema.parse(ok);
    expect(r.note).toBeNull();
  });
  it("rejects negative / fractional compensation, quantity 0 and unknown condition", () => {
    expect(roomAssetInputSchema.safeParse({ ...ok, compensationAmount: -1 }).success).toBe(false);
    expect(roomAssetInputSchema.safeParse({ ...ok, compensationAmount: 1.5 }).success).toBe(false);
    expect(roomAssetInputSchema.safeParse({ ...ok, quantity: 0 }).success).toBe(false);
    expect(roomAssetInputSchema.safeParse({ ...ok, condition: "ok" }).success).toBe(false);
  });
});

describe("roomCreateSchema", () => {
  it("is the single-room input plus optional services and assets", () => {
    const r = roomCreateSchema.parse({ buildingId: B, ...room("101") });
    expect(r.services).toEqual([]);
    expect(r.assets).toEqual([]);
  });
});
