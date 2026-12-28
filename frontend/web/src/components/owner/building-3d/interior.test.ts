import { describe, expect, it } from "vitest";
import { emptyInterior, furnishRoom, MAX_FIGURES, type Interior } from "./interior";
import type { RoomSlot } from "./layout";

const slot = (facing: [number, number]): RoomSlot & { f: number } => ({
  roomId: "r1", code: "101", facing, f: 0, x: 10, y: 1.7, z: -5, w: facing[0] ? 4.4 : 3.4, h: 2.8, d: facing[0] ? 3.4 : 4.4,
});
const open = (kind: Parameters<typeof furnishRoom>[2]["kind"], occupants = 0, facing: [number, number] = [0, 1]): Interior => {
  const out = emptyInterior();
  furnishRoom(out, slot(facing), { kind, occupants });
  return out;
};

describe("inside of an opened room", () => {
  it("shows exactly the people who live there, up to the limit", () => {
    expect(open("rented", 2).body).toHaveLength(2);
    expect(open("debt", 1).head).toHaveLength(1);
    expect(open("rented", 9).body).toHaveLength(MAX_FIGURES);
    expect(open("rented", 0).body).toHaveLength(0);
  });

  it("never puts people or a bed in a room nobody rents", () => {
    for (const kind of ["vacant", "reserved", "maintenance"] as const) {
      const o = open(kind, 3);
      expect([kind, o.body.length, o.fabric.length]).toEqual([kind, 0, 0]);
    }
    const { walls, ...inside } = open("vacant");
    expect(walls).toHaveLength(5);
    expect(Object.values(inside).flat()).toHaveLength(0);
  });

  it.each([[[0, 1]], [[0, -1]], [[1, 0]], [[-1, 0]]] as Array<[[number, number]]>)("keeps everything inside the room, facing %j", (facing) => {
    const r = slot(facing);
    for (const kind of ["rented", "reserved", "maintenance", "vacant"] as const) {
      for (const p of Object.values(open(kind, 4, facing)).flat()) {
        expect(Math.abs(p.x - r.x) + p.w / 2).toBeLessThanOrEqual(r.w / 2 + 0.001);
        expect(Math.abs(p.z - r.z) + p.d / 2).toBeLessThanOrEqual(r.d / 2 + 0.001);
        expect(p.y - p.h / 2).toBeGreaterThanOrEqual(r.y - r.h / 2 - 0.001);
        expect(Math.min(p.w, p.h, p.d)).toBeGreaterThan(0);
      }
    }
  });
});
