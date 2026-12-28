import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { createRoom } from "./index";
import { addRoomAsset, createRoomsBatch, listRoomAssets, setRoomAssetCondition, updateRoomAsset } from "./room-batch";

const B = "11111111-1111-4111-8111-111111111111";
const F = "22222222-2222-4222-8222-222222222222";
const S = "33333333-3333-4333-8333-333333333333";
const R = "44444444-4444-4444-8444-444444444444";
const A = "55555555-5555-4555-8555-555555555555";
const room = (code: string) => ({ code, floorId: F, baseRentAmount: 3_000_000, depositAmount: 3_000_000, maxOccupants: 2 });
const asset = { name: "Máy lạnh", category: "cooling" as const, quantity: 1, condition: "good" as const, compensationAmount: 6_000_000 };

describe("createRoomsBatch", () => {
  it("calls create_rooms_bulk once with the session owner and a snake_case payload", async () => {
    const db = new FakeDb();
    db.rpcHandlers.create_rooms_bulk = () => ({ data: ["id-1", "id-2"] });
    const r = await createRoomsBatch(db.client(), "owner-a", {
      buildingId: B,
      rooms: [{ ...room("101"), assets: [asset] }, room("102")],
      services: [{ serviceId: S, unitPriceAmount: 80_000 }],
      // a forged owner in the payload is ignored (not part of the schema)
      ...({ ownerId: "attacker" } as object),
    });
    expect(r).toEqual({ ok: true, data: { ids: ["id-1", "id-2"] } });
    expect(db.rpcCalls).toHaveLength(1);
    const args = db.rpcCalls[0]!.args;
    expect(args.p_owner_id).toBe("owner-a");
    expect(args.p_building_id).toBe(B);
    expect(args.p_services).toEqual([{ service_id: S, unit_price_amount: 80_000 }]);
    const rooms = args.p_rooms as Array<Record<string, unknown>>;
    expect(rooms[0]).toMatchObject({ code: "101", floor_id: F, base_rent_amount: 3_000_000, deposit_amount: 3_000_000, max_occupants: 2 });
    expect(rooms[0]!.assets).toEqual([{ name: "Máy lạnh", category: "cooling", quantity: 1, condition: "good", compensation_amount: 6_000_000, note: null }]);
    expect(rooms[1]!.assets).toEqual([]);
  });

  it("never calls the database when the batch is invalid", async () => {
    const db = new FakeDb();
    const r = await createRoomsBatch(db.client(), "owner-a", { buildingId: B, rooms: [room("A1"), room("a1")] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.fieldErrors?.["rooms.1.code"]?.[0]).toBe("Mã phòng bị trùng trong danh sách");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("maps DB business codes and a missing migration to safe results", async () => {
    const db = new FakeDb();
    db.rpcHandlers.create_rooms_bulk = () => ({ error: { code: "P0001", message: "ROOM_CODE_TAKEN" } });
    const taken = await createRoomsBatch(db.client(), "owner-a", { buildingId: B, rooms: [room("101")] });
    expect(!taken.ok && taken.error.code).toBe("CONFLICT");
    db.rpcHandlers.create_rooms_bulk = () => ({ error: { code: "PGRST202", message: "Could not find the function public.create_rooms_bulk" } });
    const missing = await createRoomsBatch(db.client(), "owner-a", { buildingId: B, rooms: [room("101")] });
    expect(!missing.ok && missing.error.code).toBe("NOT_CONFIGURED");
    expect(!missing.ok && missing.error.message).not.toContain("create_rooms_bulk");
  });
});

describe("createRoom", () => {
  it("uses the atomic function when services or assets are attached", async () => {
    const db = new FakeDb();
    db.rpcHandlers.create_rooms_bulk = () => ({ data: ["new-room"] });
    const r = await createRoom(db.client(), "owner-a", { buildingId: B, ...room("101"), assets: [asset] });
    expect(r).toEqual({ ok: true, data: { id: "new-room" } });
    expect(db.rpcCalls[0]!.fn).toBe("create_rooms_bulk");
  });
  it("keeps the plain insert for a bare room (works before the migration is applied)", async () => {
    const db = new FakeDb();
    db.rows("buildings").push({ id: B, owner_id: "owner-a", property_id: "p1" });
    const r = await createRoom(db.client(), "owner-a", { buildingId: B, ...room("101") });
    expect(r.ok).toBe(true);
    expect(db.rpcCalls).toHaveLength(0);
    expect(db.rows("rooms")[0]).toMatchObject({ owner_id: "owner-a", property_id: "p1", code: "101" });
  });
});

describe("room assets", () => {
  it("adds an asset for the session owner after the last one", async () => {
    const db = new FakeDb();
    db.rows("room_assets").push({ id: "old", owner_id: "owner-a", room_id: R, sort_order: 4 });
    const r = await addRoomAsset(db.client(), "owner-a", { roomId: R, data: asset });
    expect(r.ok).toBe(true);
    const row = db.rows("room_assets")[1]!;
    expect(row).toMatchObject({ owner_id: "owner-a", room_id: R, name: "Máy lạnh", compensation_amount: 6_000_000, sort_order: 5, note: null });
  });
  it("updates only the owner's own row", async () => {
    const db = new FakeDb();
    db.rows("room_assets").push({ id: A, owner_id: "owner-b", room_id: R, name: "Quạt" });
    const r = await updateRoomAsset(db.client(), "owner-a", { assetId: A, data: asset });
    expect(!r.ok && r.error.code).toBe("NOT_FOUND");
    expect(db.rows("room_assets")[0]!.name).toBe("Quạt");
  });
  it("condition change touches condition + note only", async () => {
    const db = new FakeDb();
    db.rows("room_assets").push({ id: A, owner_id: "owner-a", room_id: R, name: "Quạt", compensation_amount: 1, condition: "good" });
    const r = await setRoomAssetCondition(db.client(), "owner-a", { assetId: A, condition: "broken", note: "Gãy cánh" });
    expect(r.ok).toBe(true);
    expect(db.rows("room_assets")[0]).toMatchObject({ condition: "broken", note: "Gãy cánh", compensation_amount: 1, name: "Quạt" });
  });
  it("list reports 'not available' instead of throwing when the table is missing", async () => {
    const db = new FakeDb();
    db.failNext = { table: "room_assets", error: { code: "PGRST205", message: "Could not find the table" } };
    const r = await listRoomAssets(db.client(), "owner-a", R);
    expect(r).toEqual({ ok: true, data: { assets: [], available: false } });
  });
});
