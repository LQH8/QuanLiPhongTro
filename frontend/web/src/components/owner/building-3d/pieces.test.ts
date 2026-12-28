import { describe, expect, it } from "vitest";
import { computeBuildingLayout } from "./layout";
import { piecesOf } from "./scene";

const build = (perFloor: number) =>
  computeBuildingLayout({
    buildings: [{ id: "b", name: "Tòa", code: "T", propertyId: "p", propertyName: "Khu", floors: [1, 2, 3].map((n) => ({ id: `f${n}`, name: `Tầng ${n}`, level: n })) }],
    rooms: [1, 2, 3].flatMap((n) => Array.from({ length: perFloor }, (_, i) => ({ id: `${n}-${i}`, code: `${n}${String(i + 1).padStart(2, "0")}`, buildingId: "b", floorId: `f${n}` }))),
  }).buildings[0]!;

describe("roof of a flat-topped tòa", () => {
  it.each([3, 8, 12, 18])("the low wall runs along the outer edge only (%i rooms per floor)", (n) => {
    const { roof, parapets, tanks } = piecesOf(build(n), false);
    expect(parapets.length).toBeGreaterThan(3);
    const covered = (x: number, z: number) => roof.some((r) => Math.abs(x - r.x) < r.w / 2 - 0.07 && Math.abs(z - r.z) < r.d / 2 - 0.07);
    for (const w of parapets) {
      const alongX = w.w > w.d;
      const step = 0.4;
      const sides = [-step, step].map((s) => (alongX ? covered(w.x + 0.2, w.z + s) : covered(w.x + s, w.z + 0.2)));
      expect(sides.filter(Boolean)).toHaveLength(1); // roof on one side, air on the other
    }
    expect(tanks.length).toBeGreaterThan(0);
  });
});
