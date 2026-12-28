/**
 * What an opened room shows ("nhà búp bê"): low walls with a door gap, then the inside according to the room's real data.
 *   every room         → the equipment on its own list (room_assets); nothing is drawn that was not entered
 *   Đang thuê / Còn nợ → plus one figure per person living there (occupantCount, at most MAX_FIGURES)
 *   Đã cọc             → plus moving boxes            Bảo trì → plus ladder, paint, tool box
 * What stands in the room is data; where it stands is not (the list has no positions), so each kind has its usual places.
 *
 * Pure (no React, no three.js) so the rules are unit-tested. Boxes are world space, like layout.ts.
 */
import type { RoomAssetCondition } from "@smarthost/types";
import type { RoomKind } from "../room-kind";
import { equipmentItems, type EquipmentKind, type Room3DAsset } from "./equipment";
import type { Box, RoomSlot } from "./layout";

export const OPEN_WALL = 1.2;
/** the corridor side stays low so the camera sees the floor label and the people */
const FRONT_WALL = 0.35;
export const MAX_FIGURES = 4;
const T = 0.1; // wall thickness

/** `broken` and `care` are the marks over pieces that need attention, `glow` is a lit lamp. */
export type InteriorPart = "wood" | "fabric" | "white" | "steel" | "carton" | "metal" | "glow" | "body" | "head" | "broken" | "care";
export interface FloorPiece extends Box {
  f: number;
}
export type Interior = Record<InteriorPart, FloorPiece[]> & { walls: Array<FloorPiece & { roomId: string }> };

export function emptyInterior(): Interior {
  return { walls: [], wood: [], fabric: [], white: [], steel: [], carton: [], metal: [], glow: [], body: [], head: [], broken: [], care: [] };
}

/** Where people stand (metres from the middle of the room): clear of every furniture place below. */
const SPOTS: ReadonlyArray<[number, number]> = [
  [-0.03, 0.26],
  [-0.72, 1.0],
  [0.33, 0.8],
  [-0.01, -0.8],
];

type At = (u: number, v: number, bottom: number, w: number, h: number, d: number) => FloorPiece;

/** Adds one opened room to `out`. `u` runs along the corridor wall, `v` from the back wall (−) to the corridor (+). */
export function furnishRoom(out: Interior, room: RoomSlot & { f: number }, state: { kind: RoomKind; occupants: number; assets?: readonly Room3DAsset[] }) {
  const [fx, fz] = room.facing;
  const facesX = fx !== 0;
  const hu = (facesX ? room.d : room.w) / 2;
  const hv = (facesX ? room.w : room.d) / 2;
  const floor = room.y - room.h / 2 + 0.1; // on top of the coloured floor pad
  const { f } = room;
  const at: At = (u, v, bottom, w, h, d) => ({
    x: room.x + (facesX ? fx * v : u),
    y: floor + bottom + h / 2,
    z: room.z + (facesX ? u : fz * v),
    w: facesX ? d : w,
    h,
    d: facesX ? w : d,
    f,
  });
  const wall = (u: number, v: number, w: number, d: number, h = OPEN_WALL) => out.walls.push({ ...at(u, v, -0.1, w, h, d), roomId: room.roomId });

  // shell: back, two sides, and the corridor side left and right of the door (same place as the door of the closed room)
  wall(0, -hv + T / 2, hu * 2, T);
  wall(-hu + T / 2, 0, T, hv * 2 - T * 2);
  wall(hu - T / 2, 0, T, hv * 2 - T * 2);
  const door = -hu * 0.46;
  const gap = 0.5;
  wall((-hu + door - gap) / 2, hv - T / 2, door - gap + hu, T, FRONT_WALL);
  wall((door + gap + hu) / 2, hv - T / 2, hu - door - gap, T, FRONT_WALL);

  furnish(out, at, hu, hv, equipmentItems(state.assets ?? []));

  if (state.kind === "vacant") return;
  if (state.kind === "reserved") {
    out.carton.push(at(0.2, 1.3, 0, 0.7, 0.55, 0.6), at(0.23, 1.3, 0.55, 0.5, 0.4, 0.45), at(-0.1, 0.5, 0, 0.55, 0.45, 0.55));
    return;
  }
  if (state.kind === "maintenance") {
    for (const s of [-1, 1]) out.metal.push(at(s * 0.28, 0.4, 0, 0.07, 1.9, 0.09));
    for (let i = 0; i < 5; i++) out.metal.push(at(0, 0.4, 0.3 + i * 0.36, 0.5, 0.06, 0.1));
    out.carton.push(at(-0.45, 1.1, 0, 0.6, 0.35, 0.4));
    out.white.push(at(0.3, 1.35, 0, 0.35, 0.4, 0.35), at(0.3, 0.85, 0, 0.35, 0.4, 0.35));
    return;
  }

  const people = Math.min(MAX_FIGURES, Math.max(0, Math.floor(state.occupants)));
  for (let i = 0; i < people; i++) {
    const [u, v] = SPOTS[i]!;
    out.body.push(at(u, v, 0, 0.42, 1.0, 0.42));
    out.head.push(at(u, v, 0.98, 0.38, 0.38, 0.38));
  }
}

// ───────────────────────── equipment ─────────────────────────
/**
 * Places for free-standing pieces against a wall (`along` = metres from the wall's middle, each 0.9 m wide).
 * `low`: something may hang above it (air conditioner, water heater), so tall pieces go elsewhere.
 * The first bed takes both bedRight places, a second one the back left corner.
 */
const PLACES = {
  left: { wall: "left", along: 0.5, low: false },
  right: { wall: "right", along: 0.5, low: false },
  leftBack: { wall: "left", along: -0.85, low: false },
  back: { wall: "back", along: -0.17, low: false },
  cornerLeft: { wall: "back", along: -1.12, low: true },
  bedRight: { wall: "right", along: -1.55, low: true },
  bedRightFront: { wall: "right", along: -0.55, low: true },
  rightFront: { wall: "right", along: 1.5, low: false }, // last: it stands next to the room number
} as const;
type PlaceId = keyof typeof PLACES;
const ANYWHERE = Object.keys(PLACES) as PlaceId[];
const TALL: ReadonlySet<EquipmentKind> = new Set(["wardrobe", "fridge", "shelf", "fan"]);
/** usual places per kind, then any free one */
const PREFER: Partial<Record<EquipmentKind, PlaceId[]>> = {
  wardrobe: ["left", "leftBack"],
  fridge: ["back", "leftBack"],
  washer: ["leftBack", "cornerLeft"],
  kitchen: ["cornerLeft", "leftBack", "back"],
  table: ["right"],
  toilet: ["cornerLeft"],
  sink: ["leftBack", "back"],
  tv: ["left"],
  fan: ["back", "leftBack"],
};

/** `a` along the wall, `o` from the wall into the room, then bottom, width, height, depth. */
type Put = (a: number, o: number, bottom: number, w: number, h: number, d: number) => FloorPiece;

const chairAt = (out: Interior, put: Put, o: number) => {
  out.wood.push(put(0, o, 0.4, 0.34, 0.06, 0.34), put(0, o + 0.15, 0.46, 0.34, 0.4, 0.04));
  for (const a of [-0.13, 0.13]) out.metal.push(put(a, o, 0, 0.04, 0.4, 0.3));
};

/** Free-standing pieces: at most 0.9 m wide and 0.6 m deep. Each returns its height (where a mark goes). */
const STANDING: Partial<Record<EquipmentKind, (out: Interior, put: Put, withStove: boolean) => number>> = {
  wardrobe(out, put) {
    out.wood.push(put(0, 0.27, 0, 0.88, 1.3, 0.5));
    out.metal.push(put(0, 0.525, 0.06, 0.02, 1.18, 0.02), put(-0.07, 0.535, 0.55, 0.03, 0.22, 0.04), put(0.07, 0.535, 0.55, 0.03, 0.22, 0.04));
    return 1.3;
  },
  fridge(out, put) {
    out.steel.push(put(0, 0.29, 0, 0.6, 1.4, 0.54));
    out.metal.push(put(0, 0.565, 0.9, 0.6, 0.025, 0.02), put(-0.23, 0.575, 0.5, 0.03, 0.3, 0.04), put(-0.23, 0.575, 1.0, 0.03, 0.22, 0.04));
    return 1.4;
  },
  washer(out, put) {
    out.white.push(put(0, 0.29, 0, 0.6, 0.82, 0.54));
    out.metal.push(put(0, 0.57, 0.2, 0.34, 0.34, 0.03), put(0, 0.57, 0.7, 0.5, 0.05, 0.03));
    return 0.82;
  },
  kitchen(out, put, withStove) {
    out.white.push(put(0, 0.28, 0, 0.88, 0.76, 0.5));
    out.wood.push(put(0, 0.29, 0.76, 0.9, 0.05, 0.56));
    if (withStove) out.metal.push(put(0, 0.29, 0.81, 0.5, 0.05, 0.36));
    return withStove ? 0.86 : 0.81;
  },
  stove(out, put) {
    out.metal.push(put(0, 0.27, 0.6, 0.55, 0.08, 0.4));
    for (const a of [-0.24, 0.24]) out.steel.push(put(a, 0.27, 0, 0.04, 0.6, 0.36));
    return 0.68;
  },
  table(out, put) {
    out.wood.push(put(0, 0.29, 0.66, 0.9, 0.06, 0.56), put(-0.41, 0.29, 0, 0.06, 0.66, 0.5), put(0.41, 0.29, 0, 0.06, 0.66, 0.5));
    return 0.72;
  },
  chair(out, put) {
    chairAt(out, put, 0.3);
    return 0.86;
  },
  shelf(out, put) {
    for (const a of [-0.38, 0.38]) out.wood.push(put(a, 0.18, 0, 0.05, 1.25, 0.32));
    for (const y of [0.08, 0.45, 0.82, 1.2]) out.wood.push(put(0, 0.18, y, 0.72, 0.04, 0.32));
    return 1.25;
  },
  tv(out, put) {
    out.wood.push(put(0, 0.22, 0, 0.88, 0.36, 0.38));
    out.metal.push(put(0, 0.16, 0.42, 0.84, 0.5, 0.05), put(0, 0.18, 0.36, 0.3, 0.06, 0.16));
    return 0.92;
  },
  fan(out, put) {
    out.metal.push(put(0, 0.3, 0, 0.36, 0.05, 0.36), put(0, 0.3, 0.05, 0.05, 0.85, 0.05));
    out.steel.push(put(0, 0.34, 0.86, 0.42, 0.42, 0.08));
    return 1.28;
  },
  toilet(out, put) {
    out.white.push(put(0, 0.12, 0, 0.42, 0.72, 0.2), put(0, 0.38, 0, 0.36, 0.38, 0.4));
    return 0.72;
  },
  sink(out, put) {
    out.white.push(put(0, 0.23, 0.62, 0.5, 0.16, 0.42), put(0, 0.2, 0, 0.16, 0.62, 0.16));
    out.steel.push(put(0, 0.07, 0.78, 0.04, 0.16, 0.04));
    return 0.94;
  },
};

function furnish(out: Interior, at: At, hu: number, hv: number, items: ReturnType<typeof equipmentItems>) {
  const count = (kind: EquipmentKind) => items.filter((i) => i.kind === kind).length;
  const taken = new Set<PlaceId>();
  const sleeping = Math.max(count("bed"), count("mattress"));
  if (sleeping > 0) taken.add("bedRight").add("bedRightFront");
  if (sleeping > 1) taken.add("cornerLeft").add("leftBack").add("back");
  const chairs = items.filter((i) => i.kind === "chair");
  const tableChairs = Math.min(count("table"), chairs.length); // the first ones stand at a table, the others on their own
  const seen = new Map<EquipmentKind, number>();

  /** "!" over a broken piece, a ball over one due for maintenance: told apart by shape, not only by colour. */
  const mark = (condition: RoomAssetCondition, u: number, v: number, top: number) => {
    if (condition === "broken") out.broken.push(at(u, v, top + 0.4, 0.16, 0.42, 0.16), at(u, v, top + 0.1, 0.16, 0.16, 0.16));
    else if (condition === "needs_maintenance") out.care.push(at(u, v, top + 0.1, 0.28, 0.28, 0.28));
  };

  for (const { kind, condition } of items) {
    const n = seen.get(kind) ?? 0;
    seen.set(kind, n + 1);
    switch (kind) {
      case "bed":
      case "mattress": {
        const u = (n === 0 ? 1 : -1) * (hu - T - 0.66);
        const v = -hv + T + 1.03;
        if (kind === "bed") {
          out.wood.push(at(u, v, 0, 1.3, 0.28, 2.0), at(u, -hv + T + 0.07, 0.28, 1.3, 0.42, 0.08));
          mark(condition, u - 0.35, v + 0.7, 0.46);
        } else {
          const base = n < count("bed") ? 0.28 : 0; // on its bed, or straight on the floor
          out.fabric.push(at(u, v + 0.05, base, 1.2, 0.18, 1.86));
          out.white.push(at(u, v - 0.62, base + 0.18, 0.8, 0.1, 0.34));
          mark(condition, u + 0.35, v + 0.7, base + 0.18);
        }
        continue;
      }
      case "aircon": {
        // over the bed corner; a second one on the right wall
        const back = n === 0;
        const [u, v] = back ? [hu - T - 0.68, -hv + T + 0.12] : [hu - T - 0.12, -hv + T + 1.55];
        out.white.push(back ? at(u, v, 0.92, 0.9, 0.28, 0.22) : at(u, v, 0.92, 0.22, 0.28, 0.9));
        out.metal.push(back ? at(u, v + 0.115, 0.95, 0.78, 0.04, 0.02) : at(u - 0.115, v, 0.95, 0.02, 0.04, 0.78));
        mark(condition, u, v, 1.2);
        continue;
      }
      case "heater":
        out.white.push(at(-hu + T + 0.5, -hv + T + 0.15, 0.96, 0.6, 0.32, 0.26));
        out.metal.push(at(-hu + T + 0.5, -hv + T + 0.285, 1.0, 0.1, 0.08, 0.02));
        mark(condition, -hu + T + 0.5, -hv + T + 0.15, 1.28);
        continue;
      case "curtain":
        out.metal.push(at(-0.17, -hv + T + 0.05, 1.16, 1.0, 0.04, 0.04));
        for (const s of [-1, 1]) out.fabric.push(at(-0.17 + s * 0.4, -hv + T + 0.05, 0.12, 0.22, 1.04, 0.06));
        mark(condition, -0.17, -hv + T + 0.1, 1.2);
        continue;
      case "ceilingFan":
        out.metal.push(at(0, 0, 1.62, 0.2, 0.14, 0.2), at(0, 0, 1.76, 0.05, 0.3, 0.05));
        out.wood.push(at(0, 0, 1.67, 1.3, 0.03, 0.16), at(0, 0, 1.675, 0.16, 0.03, 1.3));
        mark(condition, 0, 0, 2.06);
        continue;
      case "lamp": {
        const u = (n === 0 ? -1 : 1) * (hu - T - 0.06);
        out.glow.push(at(u, 0.5, 1.12, 0.09, 0.09, 0.9));
        mark(condition, u, 0.5, 1.21);
        continue;
      }
      case "chair":
        if (n < tableChairs) continue; // drawn with its table, below
        break;
    }

    if (kind === "stove" && count("kitchen")) continue; // drawn on the kitchen shelf
    const place = [...(PREFER[kind] ?? []), ...ANYWHERE].find((id) => !taken.has(id) && !(PLACES[id].low && TALL.has(kind)));
    if (!place) continue; // no room left: it is still on the list in the room's card
    taken.add(place);
    const { wall: side, along } = PLACES[place];
    const inward = (a: number, o: number): [number, number] => (side === "back" ? [along + a, -hv + T + o] : [(side === "left" ? -1 : 1) * (hu - T - o), along + a]);
    const put: Put = (a, o, bottom, w, h, d) => at(...inward(a, o), bottom, side === "back" ? w : d, h, side === "back" ? d : w);
    const top = STANDING[kind]!(out, put, count("stove") > 0);
    mark(condition, ...inward(0, 0.28), top);
    if (kind === "kitchen") {
      const stove = items.find((i) => i.kind === "stove");
      if (stove) mark(stove.condition, ...inward(0.3, 0.28), top);
    }
    if (kind === "table" && n < tableChairs) {
      chairAt(out, put, 0.82);
      mark(chairs[n]!.condition, ...inward(0, 0.82), 0.86);
    }
  }
}
