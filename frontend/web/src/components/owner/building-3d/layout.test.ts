import { describe, expect, it } from "vitest";
import {
  classifyScale,
  computeBuildingLayout,
  DIM,
  fitDistance,
  focusFrame,
  orderFloors,
  planShapeFor,
  type LayoutBuildingInput,
  type LayoutRoomInput,
  type SceneLayout,
} from "./layout";

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────────────
function building(id: string, floorNames: string[], propertyId = "p1", propertyName = "Nhà trọ Cầu Giấy"): LayoutBuildingInput {
  return {
    id,
    name: `Tòa ${id.toUpperCase()}`,
    code: id.toUpperCase(),
    propertyId,
    propertyName,
    floors: floorNames.map((name, i) => ({ id: `${id}-f${i + 1}`, name, level: i + 1 })),
  };
}
const floorsOf = (n: number) => Array.from({ length: n }, (_, i) => `Tầng ${i + 1}`);

/** rooms[f] = number of rooms on floor f (1-based codes 101, 102 … per floor). */
function rooms(b: LayoutBuildingInput, perFloor: number[]): LayoutRoomInput[] {
  return perFloor.flatMap((n, f) =>
    Array.from({ length: n }, (_, k) => ({ id: `${b.id}-r${f + 1}${k + 1}`, code: `${b.code}${f + 1}${String(k + 1).padStart(2, "0")}`, buildingId: b.id, floorId: b.floors[f]!.id })),
  );
}

function allSlots(l: SceneLayout) {
  return l.buildings.flatMap((b) => b.floors.flatMap((f) => f.rooms));
}

/** No two room boxes on the same floor overlap (2D footprint test with a small tolerance). */
function expectNoOverlap(l: SceneLayout) {
  for (const b of l.buildings)
    for (const f of b.floors)
      for (let i = 0; i < f.rooms.length; i++)
        for (let j = i + 1; j < f.rooms.length; j++) {
          const a = f.rooms[i]!;
          const c = f.rooms[j]!;
          const ox = Math.min(a.x + a.w / 2, c.x + c.w / 2) - Math.max(a.x - a.w / 2, c.x - c.w / 2);
          const oz = Math.min(a.z + a.d / 2, c.z + c.d / 2) - Math.max(a.z - a.d / 2, c.z - c.d / 2);
          expect(ox > 0.01 && oz > 0.01, `${a.code} overlaps ${c.code}`).toBe(false);
        }
}

/** Every room lies inside its building's footprint and the scene bounds. */
function expectInsideBounds(l: SceneLayout) {
  for (const b of l.buildings) {
    for (const r of b.floors.flatMap((f) => f.rooms)) {
      expect(r.x - r.w / 2).toBeGreaterThanOrEqual(b.origin[0] - b.size.w / 2 - 1e-6);
      expect(r.x + r.w / 2).toBeLessThanOrEqual(b.origin[0] + b.size.w / 2 + 1e-6);
      expect(r.z - r.d / 2).toBeGreaterThanOrEqual(b.origin[1] - b.size.d / 2 - 1e-6);
      expect(r.z + r.d / 2).toBeLessThanOrEqual(b.origin[1] + b.size.d / 2 + 1e-6);
      expect(r.x).toBeGreaterThanOrEqual(l.bounds.min[0]);
      expect(r.x).toBeLessThanOrEqual(l.bounds.max[0]);
      expect(r.z).toBeGreaterThanOrEqual(l.bounds.min[2]);
      expect(r.z).toBeLessThanOrEqual(l.bounds.max[2]);
    }
  }
}

// ── tests ─────────────────────────────────────────────────────────────────────────────────────────────────
describe("computeBuildingLayout", () => {
  it("0 phòng → empty scene (no canvas), whatever the buildings", () => {
    expect(computeBuildingLayout({ buildings: [], rooms: [] }).scale).toBe("empty");
    const l = computeBuildingLayout({ buildings: [building("a", floorsOf(3))], rooms: [] });
    expect(l.scale).toBe("empty");
    expect(l.buildings).toHaveLength(0);
    expect(l.roomCount).toBe(0);
  });

  it("1 phòng → small house with a gable roof, a yard, gate and plants", () => {
    const b = building("a", ["Tầng 1"]);
    const l = computeBuildingLayout({ buildings: [b], rooms: rooms(b, [1]) });
    expect(l.scale).toBe("small");
    expect(l.buildings).toHaveLength(1);
    const house = l.buildings[0]!;
    expect(house.roof).toBe("gable");
    expect(house.shape).toBe("line");
    expect(house.yard).not.toBeNull();
    expect(house.yard!.plants.length).toBeGreaterThan(0);
    expect(allSlots(l)).toHaveLength(1);
    // the yard sits in front of the building (+z, the corridor side) and is no deeper than needed
    expect(house.yard!.gate.z).toBeGreaterThan(house.origin[1] + house.size.d / 2);
    expect(house.yard!.ground.d).toBeLessThanOrEqual(house.size.d + DIM.yard + 1);
  });

  it("4 phòng (1 tầng) → one straight row facing its corridor, codes in order", () => {
    const b = building("a", ["Tầng 1"]);
    const l = computeBuildingLayout({ buildings: [b], rooms: rooms(b, [4]) });
    const f = l.buildings[0]!.floors[0]!;
    expect(l.buildings[0]!.shape).toBe("line");
    expect(f.rooms.map((r) => r.code)).toEqual(["A101", "A102", "A103", "A104"]);
    // same z, increasing x, all doors towards +z
    expect(new Set(f.rooms.map((r) => r.z)).size).toBe(1);
    expect(f.rooms.map((r) => r.x)).toEqual([...f.rooms.map((r) => r.x)].sort((p, q) => p - q));
    expect(f.rooms.every((r) => r.facing[0] === 0 && r.facing[1] === 1)).toBe(true);
    expect(f.corridors).toHaveLength(1);
    expect(f.corridors[0]!.open).toEqual([0, 1]);
    expectNoOverlap(l);
    expectInsideBounds(l);
  });

  it("2 tầng không đều (3 + 2) → the missing room becomes a railed terrace, every floor keeps a full slab", () => {
    const b = building("a", ["Tầng 1", "Tầng 2"]);
    const l = computeBuildingLayout({ buildings: [b], rooms: rooms(b, [3, 2]) });
    expect(l.scale).toBe("small");
    const [f1, f2] = l.buildings[0]!.floors as [SceneLayout["buildings"][0]["floors"][0], SceneLayout["buildings"][0]["floors"][0]];
    expect(f1.rooms).toHaveLength(3);
    expect(f1.terraces).toHaveLength(0);
    expect(f2.rooms).toHaveLength(2);
    expect(f2.terraces).toHaveLength(1);
    // the terrace is exactly the slot of the missing third room, on floor 2
    expect(f2.terraces[0]!.x).toBeCloseTo(f1.rooms[2]!.x);
    expect(f2.terraces[0]!.y).toBeCloseTo(f2.y + DIM.slab);
    // full slab on both floors, stacked one floor height apart
    expect(f2.slab.w).toBeCloseTo(f1.slab.w);
    expect(f2.slab.d).toBeCloseTo(f1.slab.d);
    expect(f2.y - f1.y).toBeCloseTo(DIM.floorH);
  });

  it("25 phòng (4 tầng) → medium diorama, 2-row plan with one shared corridor", () => {
    const b = building("a", floorsOf(4));
    const l = computeBuildingLayout({ buildings: [b], rooms: rooms(b, [7, 6, 6, 6]) });
    expect(l.scale).toBe("medium");
    expect(l.roomCount).toBe(25);
    const t = l.buildings[0]!;
    expect(t.roof).toBe("flat");
    expect(t.yard).toBeNull();
    expect(t.shape).toBe("double");
    expect(t.floors).toHaveLength(4);
    const f1 = t.floors[0]!;
    // two rows facing each other across the corridor; the shared corridor has no open (railed) edge
    expect(new Set(f1.rooms.map((r) => r.facing[1]))).toEqual(new Set([1, -1]));
    expect(f1.corridors).toHaveLength(1);
    expect(f1.corridors[0]!.open).toBeNull();
    expect(t.floors[1]!.terraces).toHaveLength(1); // 7-slot template, 6 rooms
    expectNoOverlap(l);
    expectInsideBounds(l);
    expect(l.detail.shadowMapSize).toBe(2048);
    expect(l.detail.roomLabelsInOverview).toBe(true);
  });

  it("120 phòng (4 tòa) → large campus: one lot, grid with shared paths, labels hidden in overview, lighter shadows", () => {
    const bs = ["a", "b", "c", "d"].map((id) => building(id, floorsOf(5)));
    const rs = bs.flatMap((b) => rooms(b, [6, 6, 6, 6, 6]));
    const l = computeBuildingLayout({ buildings: bs, rooms: rs });
    expect(l.scale).toBe("large");
    expect(l.roomCount).toBe(120);
    expect(l.buildings).toHaveLength(4);
    expect(l.lots).toHaveLength(1);
    expect(l.lots[0]!.paths.length).toBeGreaterThan(0);
    expect(l.detail.roomLabelsInOverview).toBe(false);
    expect(l.detail.shadowMapSize).toBe(1024);
    // 2 × 2 grid, buildings do not touch: centres at least one footprint + the lot gap apart
    const xs = [...new Set(l.buildings.map((b) => b.origin[0]))];
    const zs = [...new Set(l.buildings.map((b) => b.origin[1]))];
    expect(xs).toHaveLength(2);
    expect(zs).toHaveLength(2);
    const w = l.buildings[0]!.size.w;
    expect(Math.abs(xs[1]! - xs[0]!)).toBeGreaterThanOrEqual(w + DIM.lotGap - 1e-6);
    // scene centred on the origin
    expect((l.bounds.min[0] + l.bounds.max[0]) / 2).toBeCloseTo(0, 1);
    expectNoOverlap(l);
    expectInsideBounds(l);
    // focus framing of one building is tighter than the whole campus
    expect(focusFrame(l.buildings[0]!).radius).toBeLessThan(l.camera.radius);
  });

  it("two khu trọ → two lots side by side", () => {
    const a = building("a", floorsOf(3), "p1", "Nhà trọ Cầu Giấy");
    const b = building("b", floorsOf(3), "p2", "Nhà trọ Thủ Đức");
    const l = computeBuildingLayout({ buildings: [a, b], rooms: [...rooms(a, [4, 4, 4]), ...rooms(b, [4, 4, 4])] });
    expect(l.lots.map((x) => x.propertyName)).toEqual(["Nhà trọ Cầu Giấy", "Nhà trọ Thủ Đức"]);
    const [l1, l2] = l.lots as [SceneLayout["lots"][0], SceneLayout["lots"][0]];
    expect(l1.ground.x + l1.ground.w / 2).toBeLessThan(l2.ground.x - l2.ground.w / 2);
  });

  it("tầng dài: 12 phòng/tầng folds into an L, 20 phòng/tầng into a U — never one thin strip", () => {
    const bl = building("l", floorsOf(3));
    const L = computeBuildingLayout({ buildings: [bl], rooms: rooms(bl, [12, 12, 12]) });
    expect(L.buildings[0]!.shape).toBe("L");
    const fl = L.buildings[0]!.floors[0]!;
    expect(fl.rooms).toHaveLength(12);
    expect(new Set(fl.rooms.map((r) => `${r.facing}`))).toEqual(new Set(["0,1", "1,0"]));
    expect(fl.stairs).toHaveLength(1); // corner stair core
    expectNoOverlap(L);

    const bu = building("u", ["Tầng 1"]);
    const U = computeBuildingLayout({ buildings: [bu], rooms: rooms(bu, [20]) });
    const tu = U.buildings[0]!;
    expect(tu.shape).toBe("U");
    expect(new Set(tu.floors[0]!.rooms.map((r) => `${r.facing}`))).toEqual(new Set(["0,1", "1,0", "-1,0"]));
    expect(tu.floors[0]!.stairs).toHaveLength(2);
    // folded: the footprint is far less elongated than a 20-room strip would be
    expect(tu.size.w / tu.size.d).toBeLessThan((20 * DIM.roomW) / (DIM.roomD + DIM.corridor) / 3);
    expectNoOverlap(U);
    expectInsideBounds(U);
  });

  it("tên tầng Trệt / G / Lửng → ordered bottom-up, floors stacked without gaps", () => {
    const b: LayoutBuildingInput = {
      id: "a",
      name: "Tòa A",
      code: "A",
      propertyId: "p1",
      propertyName: "Nhà trọ",
      // deliberately shuffled names and levels
      floors: [
        { id: "f-l2", name: "Lầu 2", level: 1 },
        { id: "f-tret", name: "Trệt", level: 4 },
        { id: "f-lung", name: "Tầng lửng", level: 2 },
        { id: "f-l1", name: "Lầu 1", level: 3 },
      ],
    };
    const rs: LayoutRoomInput[] = ["f-l2", "f-tret", "f-lung", "f-l1"].map((floorId, i) => ({ id: `r${i}`, code: `${i}`, buildingId: "a", floorId }));
    const l = computeBuildingLayout({ buildings: [b], rooms: rs });
    const fs = l.buildings[0]!.floors;
    expect(fs.map((f) => f.name)).toEqual(["Trệt", "Tầng lửng", "Lầu 1", "Lầu 2"]);
    fs.forEach((f, i) => {
      expect(f.index).toBe(i);
      expect(f.y).toBeCloseTo(i * DIM.floorH);
    });
  });
});

describe("orderFloors", () => {
  it("G counts as ground; Lửng sits just above the lowest floor; plain numbers and T-prefix work", () => {
    const order = (names: string[]) => orderFloors(names.map((name, i) => ({ id: name, name, level: 10 - i }))).map((f) => f.name);
    expect(order(["3", "G", "T2", "1"])).toEqual(["G", "1", "T2", "3"]);
    expect(order(["Tầng 2", "Lửng", "Tầng 1"])).toEqual(["Tầng 1", "Lửng", "Tầng 2"]);
    expect(order(["TẦNG TRỆT", "Tầng 1"])).toEqual(["TẦNG TRỆT", "Tầng 1"]);
  });
  it("falls back to level for free-text names", () => {
    const fs = [
      { id: "b", name: "Khu B", level: 2 },
      { id: "a", name: "Khu A", level: 1 },
    ];
    expect(orderFloors(fs).map((f) => f.id)).toEqual(["a", "b"]);
  });
});

describe("rules", () => {
  it("planShapeFor folds long floors", () => {
    expect([1, 5, 6, 9, 10, 15, 16, 30].map(planShapeFor)).toEqual(["line", "line", "double", "double", "L", "L", "U", "U"]);
  });
  it("classifyScale follows the 3 tiers", () => {
    expect(classifyScale(0, 0, 0)).toBe("empty");
    expect(classifyScale(1, 2, 12)).toBe("small");
    expect(classifyScale(1, 3, 12)).toBe("medium");
    expect(classifyScale(2, 2, 10)).toBe("medium");
    expect(classifyScale(1, 5, 60)).toBe("medium");
    expect(classifyScale(1, 8, 61)).toBe("large");
    expect(classifyScale(3, 2, 9)).toBe("large");
  });
  it("rooms without a floor are drawn on a 'Chưa xếp tầng' level at the bottom", () => {
    const b = building("a", floorsOf(2));
    const rs = [...rooms(b, [2, 2]), { id: "x", code: "X1", buildingId: "a", floorId: null }];
    const l = computeBuildingLayout({ buildings: [b], rooms: rs });
    expect(l.buildings[0]!.floors[0]!.name).toBe("Chưa xếp tầng");
    expect(l.buildings[0]!.floors).toHaveLength(3);
  });
  it("fitDistance fits the sphere on wide and tall screens", () => {
    const wide = fitDistance(10, 35, 1440 / 900);
    const tall = fitDistance(10, 35, 390 / 844);
    expect(wide).toBeCloseTo(10 / Math.sin((35 * Math.PI) / 360), 5);
    expect(tall).toBeGreaterThan(wide); // narrow phones need the camera further back
  });
});
