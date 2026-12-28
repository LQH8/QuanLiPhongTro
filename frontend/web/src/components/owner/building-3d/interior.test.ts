import { describe, expect, it } from "vitest";
import { ASSET_PRESETS } from "@smarthost/shared";
import type { Room3DAsset } from "./equipment";
import { emptyInterior, furnishRoom, MAX_FIGURES, type FloorPiece, type Interior } from "./interior";
import type { RoomSlot } from "./layout";

type Kind = Parameters<typeof furnishRoom>[2]["kind"];
const slot = (facing: [number, number]): RoomSlot & { f: number } => ({
  roomId: "r1", code: "101", facing, f: 0, x: 10, y: 1.7, z: -5, w: facing[0] ? 4.4 : 3.4, h: 2.8, d: facing[0] ? 3.4 : 4.4,
});
const open = (kind: Kind, occupants = 0, assets: Room3DAsset[] = [], facing: [number, number] = [0, 1]): Interior => {
  const out = emptyInterior();
  furnishRoom(out, slot(facing), { kind, occupants, assets });
  return out;
};
const item = (name: string, over: Partial<Room3DAsset> = {}): Room3DAsset => ({ name, category: "other", quantity: 1, condition: "good", ...over });
const inside = (o: Interior) => Object.entries(o).flatMap(([part, list]) => (part === "walls" ? [] : list));
const EVERYTHING = [...ASSET_PRESETS.map((p) => item(p.name)), ...["Tivi", "Kệ sách", "Quạt đứng", "Bồn cầu", "Lavabo"].map((n) => item(n))];
const FACINGS = [[[0, 1]], [[0, -1]], [[1, 0]], [[-1, 0]]] as Array<[[number, number]]>;

describe("inside of an opened room", () => {
  it("shows exactly the people who live there, up to the limit, and nobody in a room that is not rented", () => {
    expect(open("rented", 2).body).toHaveLength(2);
    expect(open("debt", 1).head).toHaveLength(1);
    expect(open("rented", 9).body).toHaveLength(MAX_FIGURES);
    for (const kind of ["vacant", "reserved", "maintenance"] as const) expect(open(kind, 3, EVERYTHING).body).toHaveLength(0);
  });

  it("invents no furniture: a room without a list is empty", () => {
    expect(open("vacant").walls).toHaveLength(5);
    expect(inside(open("vacant"))).toHaveLength(0);
    const rented = open("rented", 1);
    expect(inside(rented)).toHaveLength(rented.body.length + rented.head.length);
    expect(inside(open("vacant", 0, [item("Chìa khóa / thẻ từ"), item("Gương")]))).toHaveLength(0);
  });

  it("draws the listed equipment in every room, also a vacant one", () => {
    for (const p of ASSET_PRESETS.filter((x) => !x.name.startsWith("Chìa"))) expect([p.name, inside(open("vacant", 0, [item(p.name)])).length > 0]).toEqual([p.name, true]);
    expect(open("vacant", 0, [item("Nệm", { quantity: 2 })]).fabric).toHaveLength(2);
  });

  it("a mattress lies on its bed, or on the floor without one", () => {
    const y = (assets: Room3DAsset[]) => open("vacant", 0, assets).fabric[0]!.y;
    expect(y([item("Giường"), item("Nệm")])).toBeGreaterThan(y([item("Nệm")]));
  });

  it("marks broken and due pieces with different shapes, whatever the piece", () => {
    for (const a of EVERYTHING.filter((x) => !x.name.startsWith("Chìa") && x.name !== "Bàn ghế")) {
      const bad = open("vacant", 0, [{ ...a, condition: "broken" }]);
      const due = open("vacant", 0, [{ ...a, condition: "needs_maintenance" }]);
      expect([a.name, bad.broken.length, bad.care.length, due.broken.length, due.care.length]).toEqual([a.name, 2, 0, 0, 1]);
    }
    const stove = open("vacant", 0, [item("Kệ bếp"), item("Bếp điện", { condition: "broken" })]);
    expect(stove.broken).toHaveLength(2);
    expect(open("vacant", 0, EVERYTHING).broken).toHaveLength(0);
  });

  it.each(FACINGS)("keeps everything inside the room, facing %j", (facing) => {
    const r = slot(facing);
    for (const kind of ["rented", "reserved", "maintenance", "vacant"] as const) {
      for (const assets of [EVERYTHING, EVERYTHING.map((a) => ({ ...a, quantity: 3, condition: "broken" as const })), EVERYTHING.filter((a) => !/Giường|Nệm/.test(a.name))]) {
        for (const p of Object.values(open(kind, 4, assets, facing)).flat()) {
          expect(Math.abs(p.x - r.x) + p.w / 2).toBeLessThanOrEqual(r.w / 2 + 0.001);
          expect(Math.abs(p.z - r.z) + p.d / 2).toBeLessThanOrEqual(r.d / 2 + 0.001);
          expect(p.y - p.h / 2).toBeGreaterThanOrEqual(r.y - r.h / 2 - 0.001);
          expect(Math.min(p.w, p.h, p.d)).toBeGreaterThan(0);
        }
      }
    }
  });

  it("people, boxes and tools never stand inside furniture", () => {
    const hit = (a: FloorPiece, b: FloorPiece) =>
      Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.001 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.001 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 0.001;
    const lists = [EVERYTHING, EVERYTHING.map((a) => ({ ...a, quantity: 2 })), EVERYTHING.filter((a) => !/Giường|Nệm/.test(a.name)), [item("Bàn ghế", { quantity: 2 }), item("Ghế", { quantity: 3 })]];
    for (const assets of lists) {
      const furniture = inside(open("vacant", 0, assets));
      const own = (kind: Kind) => {
        const all = open(kind, 4, assets);
        return Object.entries(all).flatMap(([part, list]) => (part === "walls" ? [] : list.slice(open("vacant", 0, assets)[part as "wood"].length)));
      };
      for (const kind of ["rented", "reserved", "maintenance"] as const)
        for (const p of own(kind)) expect([kind, furniture.filter((x) => hit(p, x))]).toEqual([kind, []]);
    }
  });
});
