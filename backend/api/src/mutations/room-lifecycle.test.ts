import { describe, expect, it } from "vitest";
import { FakeDb } from "../testing/fake-supabase";
import { createSupabaseDataSource } from "../supabase/supabase-data-source";
import { archiveRoom, deleteRoom, restoreRoom } from "./room-lifecycle";

const R = "44444444-4444-4444-8444-444444444444";

describe("room lifecycle mutations", () => {
  it("call the matching function once with only the room id", async () => {
    for (const [fn, run] of [
      ["delete_room", deleteRoom],
      ["archive_room", archiveRoom],
      ["restore_room", restoreRoom],
    ] as const) {
      const db = new FakeDb();
      db.rows("rooms").push({ id: R, owner_id: "owner-a" });
      db.rpcHandlers[fn] = () => ({ data: null });
      const r = await run(db.client(), "owner-a", { roomId: R, ...({ ownerId: "attacker" } as object) });
      expect(r).toEqual({ ok: true, data: { id: R } });
      expect(db.rpcCalls).toEqual([{ fn, args: { p_room_id: R } }]);
    }
  });

  it("never touches a room of another owner or an invalid id", async () => {
    const db = new FakeDb();
    db.rows("rooms").push({ id: R, owner_id: "owner-b" });
    db.rpcHandlers.delete_room = () => ({ data: null });
    const other = await deleteRoom(db.client(), "owner-a", { roomId: R });
    expect(!other.ok && other.error.code).toBe("NOT_FOUND");
    const bad = await archiveRoom(db.client(), "owner-a", { roomId: "not-a-uuid" });
    expect(!bad.ok && bad.error.code).toBe("VALIDATION_ERROR");
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("maps the DB business codes and a missing migration", async () => {
    const db = new FakeDb();
    db.rows("rooms").push({ id: R, owner_id: "owner-a" });
    db.rpcHandlers.delete_room = () => ({ error: { code: "P0001", message: "ROOM_HAS_HISTORY" } });
    const history = await deleteRoom(db.client(), "owner-a", { roomId: R });
    expect(!history.ok && history.error).toMatchObject({ code: "CONFLICT", message: expect.stringContaining("Ngừng sử dụng") });
    db.rpcHandlers.archive_room = () => ({ error: { code: "P0001", message: "ROOM_IN_USE" } });
    const inUse = await archiveRoom(db.client(), "owner-a", { roomId: R });
    expect(!inUse.ok && inUse.error.message).toContain("kết thúc hợp đồng");
    db.rpcHandlers.restore_room = () => ({ error: { code: "P0001", message: "PLAN_LIMIT_REACHED" } });
    const limit = await restoreRoom(db.client(), "owner-a", { roomId: R });
    expect(!limit.ok && limit.error.code).toBe("PLAN_LIMIT_REACHED");
    db.rpcHandlers.archive_room = () => ({ error: { code: "PGRST202", message: "Could not find the function public.archive_room" } });
    const missing = await archiveRoom(db.client(), "owner-a", { roomId: R });
    expect(!missing.ok && missing.error.code).toBe("NOT_CONFIGURED");
  });
});

describe("archived rooms in the data source", () => {
  it("are hidden from listRooms and listed alone with { archived: true }; a DB without the column keeps every room", async () => {
    const db = new FakeDb();
    const base = { owner_id: "owner-a", property_id: "p1", building_id: "b1", floor_id: null, status: "vacant", base_rent_amount: 0 };
    db.rows("properties").push({ id: "p1", owner_id: "owner-a", name: "Khu A" });
    db.rows("buildings").push({ id: "b1", owner_id: "owner-a", property_id: "p1", name: "Tòa A", code: "A" });
    db.rows("rooms").push(
      { ...base, id: "r1", code: "101", archived_at: null },
      { ...base, id: "r2", code: "102", archived_at: "2026-12-20T00:00:00Z" },
      { ...base, id: "r3", code: "103" }, // pre-migration row: no column at all
    );
    const ds = createSupabaseDataSource(db.client());
    expect((await ds.listRooms("owner-a")).map((r) => r.code)).toEqual(["101", "103"]);
    expect((await ds.listRooms("owner-a", { archived: true })).map((r) => r.code)).toEqual(["102"]);
    const [b] = await ds.listBuildings("owner-a");
    expect(b?.roomCount).toBe(2);
  });
});
